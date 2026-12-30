// Sensacore electrolyte analyzers (ST-200 family). The machine only transmits:
// it streams its printer output as text, with no checksum and no resend.
const ESC = 0x1b;
const LF = 0x0a;
const CR = 0x0d;
const MAX_LINE = 200;
const MAX_BLOCK_LINES = 60;

const READING =
  /^([A-Za-z][A-Za-z0-9+]{0,9})\s*=\s*(-?\d{1,6}(?:\.\d{1,6})?)\s+(?!(?:HIGH|LOW)$)(\S{1,15})(?:\s+(HIGH|LOW))?$/;
// pH has no unit, so some models send only the number.
const PH = /^(pH)\s*=\s*(-?\d{1,6}(?:\.\d{1,6})?)()(?:\s+(HIGH|LOW))?$/;
const DETAIL = /^(?:PATIENT )?(NAME|AGE|GENDER)\s*:(.*)$/i;
const LEVEL = /^LEVEL\s*(\d)$/i;
const TIMESTAMP = /^(?:Date\s*:\s*)?([A-Z][a-z]{2})-(\d{2})-(\d{2})\s+(\d{2}:\d{2}:\d{2})$/;
// Some models send slopes without a unit.
const SLOPE = /^([A-Za-z][A-Za-z0-9+]{0,9})\s*=\s*(-?\d{1,6}(?:\.\d{1,6})?)\s*(mV\/dec\S{0,8})?$/i;
const ELECTRODE = /^[A-Za-z][A-Za-z0-9+]{0,9}\s*=\s*-?\d{1,6}(?:\.\d{1,6})?\s*mV$/i;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// MySQL refuses dates such as 45 March, which would stop the result being saved.
function isRealTime(year, month, day, time) {
  const [h, m, s] = time.split(':').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  return day >= 1 && day <= daysInMonth && h < 24 && m < 60 && s < 60;
}

// Returns null when the line is not a date.
function readTime(line) {
  const match = TIMESTAMP.exec(line);
  const month = match ? MONTHS.indexOf(match[1]) + 1 : 0;
  if (!month) return null;
  const [, , day, year, clock] = match;
  return isRealTime(2000 + Number(year), month, Number(day), clock)
    ? { measuredAt: `20${year}-${String(month).padStart(2, '0')}-${day} ${clock}` }
    : { measuredAt: null, note: `The date is not valid: ${line}` };
}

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
  #level = null; // control level chosen in the machine's QC menu: LEVEL 1 is saved as QC1
  #patient = {}; // name, age and gender, on models that send them
  #intro = []; // ID and patient lines, kept for the original text
  #block = null;
  #calibration = null;

  constructor({ onResult, onCalibration = () => {}, onLine = () => {} }) {
    this.onResult = onResult;
    this.onCalibration = onCalibration;
    this.onLine = onLine;
  }

  get busy() {
    return this.#block !== null || this.#calibration !== null;
  }

  // The machine pauses between solutions, so a calibration may be quiet for minutes.
  get calibrating() {
    return this.#calibration !== null;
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
    this.#finishCalibration(null);
    this.#escape = 0;
    this.#forgetSample();
  }

  #forgetSample() {
    this.#sampleId = null;
    this.#level = null;
    this.#patient = {};
    this.#intro = [];
  }

  #endLine() {
    const line = this.#line.trim();
    this.#line = '';
    if (!line) return;
    this.onLine(line);

    if (this.#calibration && this.#calibrationLine(line)) return;

    if (/^SENSACORE$/i.test(line) || /^(CALIBRATION|ANALYZE) REPORT$/i.test(line)
      || /^\uFFFD*STORED SAMPLE RESULTS$/i.test(line) || /^ANALYZE TYPE\s*:/i.test(line)) {
      if (this.#block) this.#finish(null);
      // An ID stays valid through ANALYZE REPORT, which precedes that sample's results.
      if (!/^ANALYZE REPORT/i.test(line)) this.#forgetSample();
      if (/^CALIBRATION/i.test(line)) this.#startCalibration(line);
      return;
    }

    // The report heading was missed, but the slopes that follow are still useful.
    if (/^CALIBRATION SLOPE$/i.test(line)) {
      if (this.#block) this.#finish(null);
      this.#forgetSample();
      this.#startCalibration(line);
      return;
    }

    const id = /^PATIENT ID\s*:(.*)$/i.exec(line);
    if (id) {
      if (this.#block) this.#finish(null);
      this.#forgetSample();
      this.#sampleId = id[1].trim() || null;
      this.#intro.push(line);
      return;
    }

    const level = LEVEL.exec(line);
    if (level) {
      if (this.#block) this.#finish(null);
      this.#forgetSample();
      this.#level = level[1];
      this.#intro.push(line);
      return;
    }

    const detail = DETAIL.exec(line);
    if (detail) {
      // Details come before the values, so after them they belong to the next patient.
      if (this.#block?.readings.length) this.#finish(null);
      this.#patient[detail[1].toLowerCase()] = detail[2].trim() || null;
      (this.#block?.lines ?? this.#intro).push(line);
      return;
    }

    const heading = /^ANALYZE (SAMPLE|QC)$/i.exec(line);
    if (heading) {
      if (this.#block) this.#finish(null);
      const isControl = heading[1].toUpperCase() === 'QC';
      // A level left over from a control must never hide a patient's result.
      if (!isControl && this.#level) this.#forgetSample();
      this.#startBlock(isControl);
      this.#block.lines.push(line);
      return;
    }

    // Stored results have no ANALYZE SAMPLE line, so the first value starts the result.
    // Calibration and raw electrode values are in mV and are not results.
    const isValue = /mmol\/L/i.test(line)
      || (Object.keys(this.#patient).length > 0 && line.includes('=') && !/mV/i.test(line));
    if (!this.#block && isValue) this.#startBlock();

    if (this.#block) this.#blockLine(line);
  }

  #startCalibration(line) {
    this.#calibration = { slopes: [], notes: [], lines: [line] };
  }

  // Returns false when the line belongs to something else, which ends the calibration.
  #calibrationLine(line) {
    const { slopes, notes, lines } = this.#calibration;
    if (/^(SENSACORE|CALIBRATION REPORT|ANALYZE (REPORT|SAMPLE|QC))$/i.test(line) || /STORED SAMPLE RESULTS$/i.test(line)
      || /^(PATIENT ID|ANALYZE TYPE)\s*:/i.test(line) || LEVEL.test(line) || DETAIL.test(line) || /mmol\/L/i.test(line)) {
      this.#finishCalibration(null);
      return false;
    }
    lines.push(line);
    if (/^[-_\s]+$/.test(line) || /^CALIBRATION SLOPE$/i.test(line) || ELECTRODE.test(line)) return true;

    const time = readTime(line);
    if (time) {
      this.#finishCalibration(time.measuredAt, time.note);
      return true;
    }
    const slope = SLOPE.exec(line);
    // Without a unit, only the heading shows that a number is a slope.
    const underHeading = lines.some((l) => /^CALIBRATION SLOPE$/i.test(l));
    if (!slope || (!slope[3] && !underHeading)) notes.push(`Could not read line: ${line}`);
    else if (slopes.some((s) => s.param === slope[1])) notes.push(`${slope[1]} slope was sent twice`);
    else slopes.push({ param: slope[1], value: slope[2], unit: slope[3] ?? '' });
    if (lines.length >= MAX_BLOCK_LINES) this.#finishCalibration(null);
    return true;
  }

  #finishCalibration(measuredAt, dateNote = 'The calibration was cut off before the date') {
    if (!this.#calibration) return;
    const { slopes, notes, lines } = this.#calibration;
    this.#calibration = null;
    if (lines.length === 1) return; // only a heading
    if (slopes.some((s) => s.unit) && slopes.some((s) => !s.unit)) notes.push('Some slopes were sent without a unit');
    if (!slopes.length) notes.push('No slope values were received');
    if (!measuredAt) notes.push(dateNote);
    this.onCalibration({ measuredAt, slopes, notes, raw: lines.join('\n') });
  }

  #startBlock(isControl = this.#level !== null) {
    this.#block = { readings: [], notes: [], lines: [...this.#intro] };
    if (!isControl) return;
    this.#sampleId = `QC${this.#level ?? ''}`;
    if (!this.#level) this.#block.notes.push('The control level was not sent');
  }

  #blockLine(line) {
    const { readings, notes, lines } = this.#block;
    lines.push(line);
    if (/^[-_\s]+$/.test(line)) return;

    const time = readTime(line);
    if (time) {
      this.#finish(time.measuredAt, time.note);
      return;
    }

    const reading = READING.exec(line) ?? PH.exec(line);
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

  #finish(measuredAt, dateNote = 'The result was cut off before the date') {
    const { readings, notes, lines } = this.#block;
    let sampleId = this.#sampleId;
    if (!sampleId) {
      notes.unshift('No patient ID was sent');
    } else if (sampleId.length > 50 || sampleId.includes('\uFFFD')) {
      notes.unshift(`Patient ID is not valid: ${sampleId}`);
      sampleId = null;
    }
    const patient = {};
    for (const [key, max] of [['name', 100], ['age', 20], ['gender', 20]]) {
      const value = this.#patient[key] ?? null;
      const valid = !value || (value.length <= max && !value.includes('\uFFFD'));
      if (!valid) notes.push(`Patient ${key} is not valid: ${value}`);
      patient[key] = valid ? value : null;
    }
    if (!readings.length) notes.push('No readings were received');
    if (!measuredAt) notes.push(dateNote);

    this.#block = null;
    this.#forgetSample(); // never carry one patient's ID to the next result
    this.onResult({ sampleId, patient, measuredAt, readings, notes, raw: lines.join('\n') });
  }
}
