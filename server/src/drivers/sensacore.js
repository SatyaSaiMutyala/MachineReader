// Sensacore electrolyte analyzers (ST-200 family). The machine only transmits:
// it streams its printer output as text, with no checksum and no resend.
const ESC = 0x1b;
const LF = 0x0a;
const CR = 0x0d;
const MAX_LINE = 200;
const MAX_BLOCK_LINES = 60;

const READING =
  /^([A-Za-z][A-Za-z0-9+]{0,9})\s*=\s*(-?\d{1,6}(?:\.\d{1,6})?)\s+(\S{1,15})(?:\s+(HIGH|LOW))?$/;
const TIMESTAMP = /^([A-Z][a-z]{2})-(\d{2})-(\d{2})\s+(\d{2}:\d{2}:\d{2})$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const label = 'Sensacore';

export const serial = {
  baudRate: 9600,
  dataBits: 8,
  stopBits: 1,
  parity: 'none',
  rtscts: false,
};

export class Parser {
  #escape = 0; // 1 after ESC, 2 after "ESC !" (print mode, one argument byte follows)
  #line = '';
  #sampleId = null;
  #idLine = null;
  #block = null;

  constructor({ onResult, onLine = () => {} }) {
    this.onResult = onResult;
    this.onLine = onLine;
  }

  get busy() {
    return this.#block !== null;
  }

  push(chunk) {
    for (const byte of chunk) {
      if (this.#escape === 1) this.#escape = byte === 0x21 ? 2 : 0;
      else if (this.#escape === 2) this.#escape = 0;
      else if (byte === ESC) this.#escape = 1;
      else if (byte === LF) this.#endLine();
      else if (byte !== CR) {
        // Keep noise visible so a damaged number fails to parse instead of changing value.
        this.#line += byte >= 0x20 && byte < 0x7f ? String.fromCharCode(byte) : '\uFFFD';
        if (this.#line.length >= MAX_LINE) this.#endLine();
      }
    }
  }

  // Called when the machine goes quiet or disconnects part-way through.
  flush() {
    if (this.#line) this.#endLine();
    if (this.#block) this.#finish(null);
    this.#escape = 0;
    this.#forgetSample();
  }

  #forgetSample() {
    this.#sampleId = null;
    this.#idLine = null;
  }

  #endLine() {
    const line = this.#line.trim();
    this.#line = '';
    if (!line) return;
    this.onLine(line);

    if (/^SENSACORE$/i.test(line) || /^(CALIBRATION|ANALYZE) REPORT$/i.test(line)) {
      if (this.#block) this.#finish(null);
      // An ID stays valid through ANALYZE REPORT, which precedes that sample's results.
      if (!/^ANALYZE/i.test(line)) this.#forgetSample();
      return;
    }

    const id = /^PATIENT ID\s*:(.*)$/i.exec(line);
    if (id) {
      if (this.#block) this.#finish(null);
      this.#sampleId = id[1].trim() || null;
      this.#idLine = line;
      return;
    }

    if (/^ANALYZE SAMPLE$/i.test(line)) {
      if (this.#block) this.#finish(null);
      this.#block = { readings: [], notes: [], lines: this.#idLine ? [this.#idLine] : [] };
      this.#block.lines.push(line);
      return;
    }

    if (this.#block) this.#blockLine(line);
  }

  #blockLine(line) {
    const { readings, notes, lines } = this.#block;
    lines.push(line);
    if (/^[-_\s]+$/.test(line)) return;

    const time = TIMESTAMP.exec(line);
    const month = time ? MONTHS.indexOf(time[1]) + 1 : 0;
    if (month) {
      this.#finish(`20${time[3]}-${String(month).padStart(2, '0')}-${time[2]} ${time[4]}`);
      return;
    }

    const reading = READING.exec(line);
    if (!reading) {
      notes.push(`Could not read line: ${line}`);
    } else if (readings.some((r) => r.param === reading[1])) {
      notes.push(`${reading[1]} was sent twice`);
    } else {
      const [, param, value, unit, flag = null] = reading;
      readings.push({ param, value, unit, flag });
    }
    if (lines.length >= MAX_BLOCK_LINES) this.#finish(null);
  }

  #finish(measuredAt) {
    const { readings, notes, lines } = this.#block;
    let sampleId = this.#sampleId;
    if (!sampleId) {
      notes.unshift('No patient ID was sent');
    } else if (sampleId.length > 50 || sampleId.includes('\uFFFD')) {
      notes.unshift(`Patient ID is not valid: ${sampleId}`);
      sampleId = null;
    }
    if (!readings.length) notes.push('No readings were received');
    if (!measuredAt) notes.push('The result was cut off before the date');

    this.#block = null;
    this.#forgetSample(); // never carry one patient's ID to the next result
    this.onResult({ sampleId, measuredAt, readings, notes, raw: lines.join('\n') });
  }
}
