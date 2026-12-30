import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { SerialPortMock } from 'serialport';
import { Connection } from '../src/connection.js';
import * as sensacore from '../src/drivers/sensacore.js';

// Bytes from the vendor's "Host Protocol.pdf" capture.
const CAPTURE = Buffer.from(`
1b 21 00 53 45 4e 53 41 43 4f 52 45 0a
1b 21 20 50 41 54 49 45 4e 54 20 49 44 3a 35 39 0a
1b 21 00 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 0a 1b 21 00 41 4e 41
4c 59 5a 45 20 53 41 4d 50 4c 45 0a 1b 21 00 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d
2d 2d 2d 2d 2d 0a 1b 21 00 4e 61 20 3d 1b 21 20 31 35 32 2e 34 1b 21 00 20 6d 6d 6f 6c 2f 4c 1b
21 00 20 20 20 48 49 47 48 0a 1b 21 00 4b 20 20 3d 1b 21 20 34 2e 33 36 1b 21 00 20 20 20 6d 6d
6f 6c 2f 4c 1b 21 00 20 20 0a
1b 21 00 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 2d 0a 1b 21 00 4d 61 72 2d 30 33 2d
32 33 20 20 20 31 35 3a 34 32 3a 30 39 0a 1b 21 00 20 5f 20 5f 20 5f 20 5f 20 5f 20 5f 20 5f 20
5f 20 5f 20 5f 20 5f 20 5f 20 5f 20 5f 20 0a 1b 21 00 20 0a 1b 21 00 20 0a`.replace(/\s/g, ''), 'hex');

const EXPECTED = {
  sampleId: '59',
  patient: { name: null, age: null, gender: null },
  measuredAt: '2023-03-03 15:42:09',
  readings: [
    { param: 'Na', value: '152.4', unit: 'mmol/L', flag: 'HIGH' },
    { param: 'K', value: '4.36', unit: 'mmol/L', flag: null },
  ],
  notes: [],
};

function parse(...chunks) {
  const results = [];
  const parser = new sensacore.Parser({ onResult: ({ raw, ...result }) => results.push(result) });
  for (const chunk of chunks) parser.push(Buffer.from(chunk));
  return { results, parser };
}

test('reads the vendor capture', () => {
  assert.deepEqual(parse(CAPTURE).results, [EXPECTED]);
});

test('reads the capture however it is split', () => {
  for (let i = 1; i < CAPTURE.length; i++) {
    assert.deepEqual(parse(CAPTURE.subarray(0, i), CAPTURE.subarray(i)).results, [EXPECTED]);
  }
  assert.deepEqual(parse(...[...CAPTURE].map((b) => [b])).results, [EXPECTED]);
});

test('manual format: keeps calibration out of results, reads five parameters, flags missing ID', () => {
  const { results } = parse(`CALIBRATION REPORT\r\nNa = 37.658 mV\r\nCALIBRATION SLOPE\r\nNa =52.108 mv/decade
Oct-31-13 12:18:29\r\n_ _ _\r\nANALYZE REPORT\r\nNa = 59.437 mV\r\nK = 72.141 mV\r\nANALYZE SAMPLE\r\n
Na =159.951 mmol/L HIGH\r\nK =4.389 mmol/L HIGH\r\niCa=1.164 mmol/L HIGH\r\nCl =109.206 mmol/L HIGH
pH =7.487 mmol/L HIGH\r\nOct-31-13 12:27:32\r\n`);
  assert.equal(results.length, 1);
  assert.deepEqual(results[0].readings.map((r) => [r.param, r.value]),
    [['Na', '159.951'], ['K', '4.389'], ['iCa', '1.164'], ['Cl', '109.206'], ['pH', '7.487']]);
  assert.deepEqual(results[0].notes, ['No patient ID was sent']);
});

// Layout received from a real machine, with made-up patient details.
const stored = (id, name, na = '139.84') => `Patient ID:${id}\nPatient Name:${name}\nAge:\nGender:F
Na = ${na}  mmol/L\nK  = 5.19    mmol/L\niCa= 1.25    mmol/L\nCl = 105.78  mmol/L\nLi = 0.00  mmol/L\npH = 0.00
Date: Dec-29-26   11:54:24\n_ _ _ _ _\n\xf0\xf0\xf0\n`;
const bytes = (text) => Buffer.from(text, 'latin1');

test('stored results: reads patient details, pH without a unit and the labelled date', () => {
  for (const header of ['STORED SAMPLE RESULTS\n', '']) { // the heading may be sent long before, or missed
    const { results, parser } = parse(bytes(header + stored('101', 'TEST A') + stored('102', 'TEST B')));
    assert.equal(parser.busy, false);
    assert.deepEqual(results.map((r) => [r.sampleId, r.patient, r.measuredAt, r.notes]), [
      ['101', { name: 'TEST A', age: null, gender: 'F' }, '2026-12-29 11:54:24', []],
      ['102', { name: 'TEST B', age: null, gender: 'F' }, '2026-12-29 11:54:24', []],
    ]);
    assert.deepEqual(results[0].readings.map((r) => [r.param, r.value, r.unit]), [['Na', '139.84', 'mmol/L'],
      ['K', '5.19', 'mmol/L'], ['iCa', '1.25', 'mmol/L'], ['Cl', '105.78', 'mmol/L'], ['Li', '0.00', 'mmol/L'], ['pH', '0.00', '']]);
  }
});

test('stored results: damage is flagged and never mixes two patients', () => {
  const [damaged] = parse(bytes(stored('101', 'TEST A', '13\xf09.8'))).results;
  assert.deepEqual(damaged.notes.map((n) => n.slice(0, 19)), ['Could not read line']);
  // First result loses its date and the second loses its ID.
  const { results } = parse(bytes(stored('101', 'TEST A').split('Date:')[0] + stored('102', 'TEST B').replace(/^.*\n/, '')));
  assert.deepEqual(results.map((r) => [r.sampleId, r.patient.name, r.notes]), [
    ['101', 'TEST A', ['The result was cut off before the date']],
    [null, 'TEST B', ['No patient ID was sent']],
  ]);
});

test('a value that lost its unit is not read', () => {
  const [result] = parse(sample(`K = 4 mmol/L\nNa = 152 HIGH\nCl = 100\n${DATE}`)).results;
  assert.deepEqual(result.readings.map((r) => r.param), ['K']);
  assert.equal(result.notes.length, 2);
});

const sample = (body, id = 'PATIENT ID:A1\n') => `${id}ANALYZE SAMPLE\n${body}`;
const DATE = 'Mar-03-23 15:42:09\n';

test('never carries a patient ID to the next result', () => {
  const { results } = parse(sample(`K = 4 mmol/L\n${DATE}`) + sample(`K = 5 mmol/L\n${DATE}`, ''));
  assert.deepEqual(results.map((r) => r.sampleId), ['A1', null]);
});

test('keeps the ID through ANALYZE REPORT but not through calibration', () => {
  assert.equal(parse(`PATIENT ID:A1\nANALYZE REPORT\nK = 9 mV\n${sample(`K = 4 mmol/L\n${DATE}`, '')}`)
    .results[0].sampleId, 'A1');
  assert.equal(parse(`PATIENT ID:A1\nCALIBRATION REPORT\n${sample(`K = 4 mmol/L\n${DATE}`, '')}`)
    .results[0].sampleId, null);
});

test('flags damaged, repeated and unreadable values instead of guessing', () => {
  for (const bad of ['Na = 15\x012.4 mmol/L', 'Na = ---- mmol/L', 'Na = 1.2.3 mmol/L', 'K = 5 mmol/L']) {
    const [result] = parse(sample(`K = 4 mmol/L\n${bad}\n${DATE}`)).results;
    assert.deepEqual(result.readings.map((r) => r.value), ['4'], bad);
    assert.equal(result.notes.length, 1, bad);
  }
});

test('an impossible date is flagged, and the values are kept', () => {
  for (const bad of ['Mar-45-23 15:42:09', 'Feb-29-23 15:42:09', 'Mar-00-23 15:42:09', 'Mar-03-23 25:42:09', 'Mar-03-23 15:60:09']) {
    const { results } = parse(sample(`K = 4 mmol/L\n${bad}\n`));
    assert.equal(results.length, 1, bad);
    assert.equal(results[0].measuredAt, null, bad);
    assert.equal(results[0].sampleId, 'A1', bad);
    assert.equal(results[0].readings[0].value, '4', bad);
    assert.deepEqual(results[0].notes, [`The date is not valid: ${bad}`]);
  }
  assert.equal(parse(sample('K = 4 mmol/L\nFeb-29-24 23:59:59\n')).results[0].measuredAt, '2024-02-29 23:59:59');
});

test('a cut-off result is kept and separated from the next patient', () => {
  const { results } = parse(sample('K = 4 mmol/L\n') + sample(`K = 5 mmol/L\n${DATE}`, 'PATIENT ID:B2\n'));
  assert.deepEqual(results.map((r) => [r.sampleId, r.readings[0].value, r.notes.length]),
    [['A1', '4', 1], ['B2', '5', 0]]);
});

test('connection: waits for the port, reads, flushes when idle, reconnects', async (t) => {
  const { binding } = SerialPortMock;
  let port;
  class Port extends SerialPortMock {
    constructor(...args) {
      super(...args);
      port = this;
    }
  }
  const results = [];
  const connection = new Connection({
    path: 'COM9', driver: sensacore, Port, retryMs: 20, idleMs: 60,
    onResult: ({ raw, ...result }) => results.push(result),
  });
  t.after(() => binding.reset());
  await sleep(50);
  assert.equal(connection.status, 'disconnected');

  binding.createPort('COM9');
  await sleep(100);
  assert.equal(connection.status, 'connected');
  assert.equal(port.baudRate, 9600);
  port.port.emitData(CAPTURE);
  await sleep(50);
  assert.deepEqual(results, [EXPECTED]);

  port.port.emitData(Buffer.from('PATIENT ID:7\nANALYZE SAMPLE\nK = 4 mmol/L\n'));
  await sleep(150);
  assert.equal(results.length, 2);
  assert.deepEqual(results[1].notes, ['The result was cut off before the date']);

  const first = port;
  first.close();
  await sleep(100);
  assert.notEqual(port, first);
  assert.equal(connection.status, 'connected');
  await connection.stop();
  assert.equal(port.isOpen, false);
});

const CALIBRATION = `CALIBRATION REPORT
Na = 37.658 mV\nK = 51.875 mV\niCa= 89.785 mV\nCl = 75.670 mV\npH = 39.877 mV
Na =56.412 mV\nK = 69.519 mV\niCa= 78.291 mV\nCl = 58.429 mV\npH = 9.024 mV
CALIBRATION SLOPE
Na =52.108 mv/decade\nK =52.823 mv/decade\niCa=36.343 mv/decade\nCl =48.709 mv/decade\npH =53.103 mv/decade
Oct-31-13 12:18:29\n___________\n`;

function parseBoth(text) {
  const results = [];
  const calibrations = [];
  const parser = new sensacore.Parser({
    onResult: (result) => results.push(result), onCalibration: (calibration) => calibrations.push(calibration),
  });
  parser.push(bytes(text));
  return { results, calibrations, parser };
}

// Layout received from a real machine.
const qc = (level) => `ANALYZE TYPE: QUALITY CONTROL\nDec-30-26   09:54:11\n_ _ _ _\nSENSACORE\n${level}----------------------
ANALYZE QC\n----------------------\nNa =123.2 mmol/L\nK  =2.17   mmol/L\niCa=1.68   mmol/L\nCl =96.5   mmol/L
----------------------\nDec-30-26   09:55:16\n----------------------\nReagent:67% Samples:114\n_ _ _ _\n`;

test('controls run from the QC menu are saved under their level', () => {
  const { results } = parse(qc('LEVEL 1\n') + qc('LEVEL 3\n'));
  assert.deepEqual(results.map((r) => [r.sampleId, r.measuredAt, r.notes]),
    [['QC1', '2026-12-30 09:55:16', []], ['QC3', '2026-12-30 09:55:16', []]]);
  assert.deepEqual(results[0].readings.map((r) => [r.param, r.value]), [['Na', '123.2'], ['K', '2.17'], ['iCa', '1.68'], ['Cl', '96.5']]);
  assert.deepEqual(parse(qc('LEVEL 1\n').replace('ANALYZE QC', 'ANAL\x01ZE QC')).results[0].sampleId, 'QC1');
});

test('a control without a level is flagged, and is never given a patient ID', () => {
  for (const level of ['', 'LEV\x01L 1\n', 'PATIENT ID:59\n']) {
    const [result] = parse(qc(level)).results;
    assert.deepEqual([result.sampleId, result.notes], ['QC', ['The control level was not sent']]);
  }
});

test('a control level never reaches a patient', () => {
  const patient = `K = 4 mmol/L\n${DATE}`;
  for (const [before, id, expected] of [[qc('LEVEL 1\n'), 'PATIENT ID:59\n', '59'], [qc('LEVEL 1\n'), '', null],
    ['LEVEL 1\n', 'PATIENT ID:59\n', '59'], ['LEVEL 1\n', '', null], ['LEVEL 1\nSENSACORE\n', 'PATIENT ID:59\n', '59']]) {
    assert.equal(parse(before + sample(patient, id)).results.at(-1).sampleId, expected);
  }
  assert.equal(parse(bytes(`LEVEL 1\n${stored('101', 'TEST A')}`)).results[0].sampleId, '101');
});

test('calibration: reads the slopes in the manual', () => {
  for (const text of [CALIBRATION, CALIBRATION.slice(CALIBRATION.indexOf('CALIBRATION SLOPE'))]) {
    const { results, calibrations: [calibration, ...rest], parser } = parseBoth(text);
    assert.deepEqual([results.length, rest.length, parser.busy], [0, 0, false]);
    assert.equal(calibration.measuredAt, '2013-10-31 12:18:29');
    assert.deepEqual(calibration.notes, []);
    assert.deepEqual(calibration.slopes.map((s) => [s.param, s.value, s.unit]), [['Na', '52.108', 'mv/decade'],
      ['K', '52.823', 'mv/decade'], ['iCa', '36.343', 'mv/decade'], ['Cl', '48.709', 'mv/decade'], ['pH', '53.103', 'mv/decade']]);
  }
});

test('calibration: reads slopes sent without a unit, as a real machine does', () => {
  const text = `------------------\nCALIBRATION SLOPE\n------------------\nNa  =55.53\nK   =56.64\niCa =40.01\nCl  =63.88
----------------------\nDec-30-26   09:33:23\n----------------------\nReagent:67% Samples:113\n_ _ _\n`;
  const { results, calibrations } = parseBoth(text);
  assert.equal(results.length, 0);
  assert.equal(calibrations.length, 1);
  assert.equal(calibrations[0].measuredAt, '2026-12-30 09:33:23');
  assert.deepEqual(calibrations[0].notes, []);
  assert.deepEqual(calibrations[0].slopes.map((s) => [s.param, s.value, s.unit]),
    [['Na', '55.53', ''], ['K', '56.64', ''], ['iCa', '40.01', ''], ['Cl', '63.88', '']]);
  assert.equal(parseBoth(text.replace('K   =56.64', 'K   =5\xf0.64')).calibrations[0].notes.length, 1);
  // A number outside the slope section, or one that lost its unit, is not trusted.
  assert.equal(parseBoth(`CALIBRATION REPORT\nNa = 37.658\n${text}`).calibrations[0].slopes.length, 4);
  assert.equal(parseBoth(CALIBRATION.replace('52.108 mv/decade', '52.1')).calibrations[0].notes.length, 1);
});

test('calibration: damage and cut-offs are flagged, and never swallow a patient', () => {
  assert.deepEqual(parseBoth(CALIBRATION.replace('52.108', '5\xf0.108')).calibrations[0].notes.length, 1);
  const cut = CALIBRATION.split('Oct-')[0];
  for (const next of [sample(`K = 4 mmol/L\n${DATE}`), stored('A1', 'TEST A')]) {
    const { results, calibrations } = parseBoth(cut + next);
    assert.deepEqual(calibrations.map((c) => c.notes), [['The calibration was cut off before the date']]);
    assert.deepEqual(results.map((r) => [r.sampleId, r.notes]), [['A1', []]]);
  }
  // A value with nothing before it still ends the calibration.
  assert.equal(parseBoth(`${cut}K = 4 mmol/L\n${DATE}`).results[0].readings[0].value, '4');
});

test('connection: a pause during calibration does not cut it off', async (t) => {
  const { binding } = SerialPortMock;
  binding.createPort('COM8');
  t.after(() => binding.reset());
  let port;
  class Port extends SerialPortMock {
    constructor(...args) {
      super(...args);
      port = this;
    }
  }
  const calibrations = [];
  const connection = new Connection({
    path: 'COM8', driver: sensacore, Port, idleMs: 20, calibrationIdleMs: 1000,
    onResult: () => {}, onCalibration: (calibration) => calibrations.push(calibration),
  });
  await sleep(50);
  const middle = CALIBRATION.indexOf('Na =56');
  port.port.emitData(Buffer.from(CALIBRATION.slice(0, middle)));
  await sleep(100);
  assert.equal(calibrations.length, 0);
  port.port.emitData(Buffer.from(CALIBRATION.slice(middle)));
  await sleep(50);
  assert.deepEqual(calibrations.map((c) => c.notes), [[]]);
  await connection.stop();
});
