import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { SerialPortMock } from 'serialport';
import { Connection } from '../src/connection.js';
import { judge } from '../src/controls.js';
import * as access from '../src/drivers/access.js';

const [ENQ, EOT, ACK, NAK] = ['\x05', '\x04', 0x06, 0x15];
const frame = (number, text, end = '\x03') => {
  const body = `${number % 8}${text}${end}`;
  const sum = [...Buffer.from(body, 'latin1')].reduce((a, b) => a + b, 0) % 256;
  return `\x02${body}${sum.toString(16).toUpperCase().padStart(2, '0')}\r\n`;
};
const H = 'H|\\^&|||ACCESS^500001|||||LIS||P|1|20111010131522';
const L = 'L|1|F';
const order = (id, tests, n = 1) => `O|${n}|${id}|^9^1|${tests.map((t) => `^^^${t}`).join('\\')}|||||||||||Serum||||||||||F`;
const session = (...records) => ENQ + records.map((r, i) => frame(i + 1, `${r}\r`)).join('') + EOT;

function run(...chunks) {
  const [results, replies, lines] = [[], [], []];
  const parser = new access.Parser({
    onResult: (r) => results.push(r), onLine: (l) => lines.push(l), write: (b) => replies.push(b),
  });
  for (const chunk of chunks) parser.push(Buffer.from(chunk, 'latin1'));
  return { results, replies, lines, parser };
}
const read = (...records) => run(session(H, ...records, L)).results;

test('checksums match the frames printed in the manual', () => {
  for (const [number, text, sum] of [
    [1, 'H|\\^&|||ACCESS^500001|||||LIS||P|1|20111231235959', '20'],
    [2, 'P|1|098765678', 'A3'],
    [4, 'L|1|F', 'FF'],
    [4, 'C|1|I|CEX;PEX|I', '42'],
  ]) assert.equal(frame(number, `${text}\r`).slice(-4, -2), sum, text);
});

const SINGLE = [H, 'P|1|AbelCindy', order('123456', ['TSH^1']), 'R|1|^^^TSH^1|0.18|uIU/mL||N||F||||20111010113536', L];

test('reads the single result in the manual and replies to every frame', () => {
  const text = session(...SINGLE);
  for (const chunks of [[text], [...text]]) {
    const { results: [{ raw, ...result }, ...rest], replies, parser } = run(...chunks);
    assert.equal(rest.length, 0);
    assert.deepEqual(result, {
      sampleId: '123456', patient: { id: 'AbelCindy' }, measuredAt: '2011-10-10 11:35:36', notes: [],
      readings: [{ param: 'TSH', value: '0.18', unit: 'uIU/mL', flag: null, interpretation: null, reference: null }],
    });
    assert.deepEqual(replies, Array(6).fill(ACK));
    assert.equal(parser.busy, false);
  }
});

test('the result is handed over before the last frame is acknowledged', () => {
  const events = [];
  const parser = new access.Parser({ onResult: () => events.push('saved'), write: () => events.push('reply') });
  parser.push(Buffer.from(session(...SINGLE), 'latin1'));
  assert.deepEqual(events.slice(-2), ['saved', 'reply']);
});

test('repeat tests, and the same sample in two orders, make one result', () => {
  const [result, ...rest] = read('P|1|23445', order('123458', ['TSH^1']), 'R|1|^^^TSH^1|0.03|uIU/mL||N||F||||20110131113612',
    order('123458', ['TSH^1'], 2), 'R|2|^^^TSH^2|0.01|uIU/mL||N||F||||20110131113648');
  assert.equal(rest.length, 0);
  assert.deepEqual(result.readings.map((r) => [r.param, r.value]), [['TSH', '0.03'], ['TSH (2)', '0.01']]);
  assert.deepEqual([result.notes, result.measuredAt], [[], '2011-01-31 11:36:48']);
});

test('never mixes patients or samples in one message', () => {
  const results = read('P|1|A', order('S1', ['TSH^1']), 'R|1|^^^TSH^1|1|u||N||F||||20110131113612',
    'P|2|', order('S2', ['TSH^1']), 'R|1|^^^TSH^1|2|u||N||F||||20110131113612', 'C|1|I|PEX|I');
  assert.deepEqual(results.map((r) => [r.sampleId, r.patient.id, r.readings[0].value, r.notes.length]),
    [['S1', 'A', '1', 0], ['S2', null, '2', 1]]);
  assert.ok(!results[0].raw.includes('S2') && !results[1].raw.includes('S1'));
});

test('warnings, missing tests and cancelled tests need review', () => {
  const [result] = read('P|1|', order('47G', ['EPO^1', 'Ferritin^1', 'TU^1', 'Rub-IgG^1']),
    'R|1|^^^EPO^1|0.13|mIU/mL||N||F||||20110131111100', 'C|1|I|CEX;PEX;ORH;ZZZ|I',
    'R|2|^^^Ferritin^1|400|ng/mL|23.9 to 336.2^Normal|HH|N|F||||20110131112300', 'C|1|I|CRH|I',
    'R|3|^^^TU^1|Cancelled|%Uptake||N||X||||20110131112300');
  assert.deepEqual(result.notes, ['EPO: calibration has expired', 'EPO: reagent or diluent pack was open too long',
    'EPO: machine flag ZZZ', 'Ferritin: above the critical limit', 'TU: no result (Cancelled)',
    'Rub-IgG: requested, but no result was sent']);
  assert.deepEqual(result.readings.map((r) => [r.param, r.flag, r.reference]), [['EPO', null, null], ['Ferritin', 'HIGH', '23.9 to 336.2']]);
});

test('reads interpretations, escaped separators, and marks', () => {
  const [result] = read('P|1|A&|&B&&&C', order('S-1', ['Rub-IgG^1', 'HIVc2^1', 'TSH3^1', 'E2^1']),
    'R|1|^^^Rub-IgG^1|0.24^Non-React.|S/CO||N||F||||20111231235959', 'R|2|^^^HIVc2^1|^Reactive|||N||F||||20111231235959',
    'R|3|^^^TSH3^1|9.1|uIU/mL||H||F||||20111231235959', 'R|4|^^^E2^1|5|pg/mL||<||F||||20111231235959');
  assert.equal(result.patient.id, 'A|B&C');
  assert.deepEqual(result.readings.map((r) => [r.value, r.interpretation, r.flag]),
    [['0.24', 'Non-React.', null], ['Reactive', null, null], ['9.1', null, 'HIGH'], ['5', null, null]]);
  assert.deepEqual(result.notes, ['E2: outside the measuring range (<)']);
});

test('impossible, missing and unfinished details are flagged', () => {
  const notes = (r) => read('P|1|', order('S1', ['TSH^1']), r)[0].notes;
  assert.deepEqual(notes('R|1|^^^TSH^1|1|u||N||F||||20110231113612'), ['TSH: the date is missing or not valid']);
  assert.deepEqual(notes('R|1|^^^TSH^1|1|u||N||P||||20110131113612'), ['TSH: not marked as final']);
  assert.equal(read('P|1|', order('', ['TSH^1']), 'R|1|^^^TSH^1|1|u||N||F||||20110131113612')[0].notes[0], 'No sample ID was sent');
  assert.deepEqual(read('Q|1|^Samp45||ALL||||||||O'), []);
});

test('asks for damaged frames again, and does not count a repeated frame twice', () => {
  const frames = SINGLE.map((r, i) => frame(i + 1, `${r}\r`));
  const damaged = frames[3].replace('0.18', '0.98');
  const { results, replies } = run(ENQ, frames[0], frames[1], frames[1], frames[2], damaged, frames[3], frames[4], frames[4], EOT);
  assert.deepEqual(results.map((r) => r.readings[0].value), ['0.18']);
  assert.deepEqual(replies, [ACK, ACK, ACK, ACK, ACK, NAK, ACK, ACK, ACK]);
  assert.deepEqual(run(ENQ, frames[0], frames[2]).replies, [ACK, ACK, NAK]); // a frame was skipped
});

test('joins a record split over two frames', () => {
  const [a, b] = [SINGLE[3].slice(0, 20), SINGLE[3].slice(20)];
  const { results } = run(ENQ, frame(1, `${H}\r`), frame(2, 'P|1|X\r'), frame(3, `${SINGLE[2]}\r`),
    frame(4, a, '\x17'), frame(5, `${b}\r`), frame(6, `${L}\r`), EOT);
  assert.deepEqual([results[0].readings[0].value, results[0].notes], ['0.18', []]);
});

test('numbers frames past 7, for a long message', () => {
  const codes = Array.from({ length: 12 }, (_, i) => `T${i}`);
  const [result] = read('P|1|', order('S1', codes), ...codes.map((c, i) => `R|${i + 1}|^^^${c}^1|${i}|u||N||F||||20110131113612`));
  assert.deepEqual([result.readings.length, result.notes], [12, []]);
});

test('an unfinished message is not saved, and is saved when repeated', () => {
  const all = session(...SINGLE);
  const { results, lines } = run(all.slice(0, all.indexOf('\x025L')), EOT, all);
  assert.equal(results.length, 1);
  assert.ok(lines.some((l) => l.includes('not finished')));
});

test('live data shows wrong settings and a one-way cable', () => {
  assert.ok(run('garbage\r\n').lines[0].includes('garbage'));
  assert.ok(run(ENQ, EOT).lines[0].includes('Check the cable'));
});

test('controls: repeats use the same range, words need review, other tests are not missing', () => {
  const ranges = { TSH3: ['1', '2'], FT3: ['3', '4'] };
  const outcome = (readings, notes = null) => judge(readings, ranges, notes, false).outcome;
  assert.equal(outcome([{ param: 'tsh3', value: '1.5' }]), 'pass');
  assert.equal(outcome([{ param: 'TSH3 (2)', value: '2.5' }]), 'fail');
  assert.equal(outcome([{ param: 'TSH3', value: '<0.01' }]), 'review');
  assert.equal(outcome([{ param: 'E2', value: '5' }]), 'no range');
});

test('connection: sends replies through the port', async (t) => {
  const { binding } = SerialPortMock;
  binding.createPort('COM7', { record: true });
  t.after(() => binding.reset());
  let port;
  class Port extends SerialPortMock {
    constructor(...args) {
      super(...args);
      port = this;
    }
  }
  const results = [];
  const connection = new Connection({ path: 'COM7', driver: access, Port, idleMs: 50, onResult: (r) => results.push(r) });
  await sleep(50);
  port.port.emitData(Buffer.from(session(...SINGLE), 'latin1'));
  await sleep(50);
  assert.equal(results.length, 1);
  assert.deepEqual([...port.port.recording], Array(6).fill(ACK));
  port.port.emitData(Buffer.from(ENQ + frame(1, `${H}\r`), 'latin1'));
  await sleep(150);
  assert.ok(connection.lines.at(-1).text.includes('not finished')); // gave up waiting
  await connection.stop();
});
