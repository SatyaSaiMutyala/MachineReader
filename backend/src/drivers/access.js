// Beckman Coulter UniCel DxI (600, 800) and Access 2, from "LIS Vendor Information" C03112-AF.
// The document describes no calibration report, only warnings sent with results.
import { AstmReceiver, fieldReader } from './astm.js';
import { isRealTime } from './time.js';

export const label = 'Beckman DxI / Access 2';
export const panel = false; // each sample has its own choice of tests
export const serial = { baudRate: 9600, dataBits: 8, stopBits: 1, parity: 'none', rtscts: false };

// Suggestions only; the machine may send others.
export const tests = ['AFP', 'AMH2', 'B12II', 'BNP2', 'BR15-3Ag', 'CEA2', 'CK-MB', 'Cortisol', 'CPep', 'DHE-S', 'E2',
  'Ferritin', 'FOLW', 'freePSA', 'FRT4', 'FT3', 'FT4II', 'GI19-9Ag', 'HAV-IgM', 'HBsAgV3', 'HCG5', 'HCV-V3', 'hFSH',
  'HIVc2', 'hLH', 'hsTnI', 'IL-6', 'Insulin', 'NTBNP', 'OV125Ag', 'PCT', 'PRL', 'PROG2', 'PSA-Hyb', 'PTH', 'Rub-IgG',
  'SNSE2', 'Testo', 'TotT3', 'TotT4', 'TPOAb', 'TSH3', 'TT4II', 'VitB12', 'VitdA', 'VitdD'];

const WARNINGS = {
  CEX: 'calibration has expired',
  CLX: 'calibrator lot has expired',
  CRH: 'above the critical limit',
  CRL: 'below the critical limit',
  EXS: 'substrate has expired',
  GRY: 'in the gray zone',
  LEX: 'reagent or diluent lot has expired',
  LOW: 'below the lowest value the machine can report',
  LRH: 'above the LIS range set on the machine',
  LRL: 'below the LIS range set on the machine',
  OVR: 'outside the calibration range',
  PEX: 'reagent or diluent pack was open too long',
  QCF: 'control is outside its limits',
  QEX: 'control lot has expired',
  TRA: 'sample wheel temperature is out of range',
  TRR: 'reagent storage temperature is out of range',
};
// Already shown by the High or Low mark, or not a problem.
const QUIET = ['ORH', 'ORL', 'RFX'];
const ABNORMAL = {
  N: {}, H: { flag: 'HIGH' }, L: { flag: 'LOW' },
  HH: { flag: 'HIGH', warning: WARNINGS.CRH },
  LL: { flag: 'LOW', warning: WARNINGS.CRL },
  '>': { flag: 'HIGH', warning: WARNINGS.OVR },
  '<': { warning: 'outside the measuring range (<)' }, // means high for some tests, so no mark
};
const NO_VALUE = ['', 'cancelled', 'n/a', 'no value'];

function readTime(text) {
  const match = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/.exec(text);
  if (!match) return null;
  const [, year, month, day, h, m, s] = match;
  const clock = `${h}:${m}:${s}`;
  return isRealTime(Number(year), Number(month), Number(day), clock) ? `${year}-${month}-${day} ${clock}` : null;
}

// One message can hold several patients and samples. Returns one result per sample.
export function readMessage(records) {
  if (records[0]?.[0] !== 'H' || records[0].length < 5) return [];
  const { get, getRepeats } = fieldReader(records[0]);
  const samples = new Map();
  let patientId = null;
  let patientLine = null;
  let patientNumber = 0;
  let sample = null;
  let test = null; // the result a comment belongs to

  for (const record of records) {
    const type = record[0];
    if (type === 'P') {
      patientId = get(record, 2) || null;
      patientLine = record;
      patientNumber++;
      sample = null;
      test = null;
    } else if (type === 'O') {
      const sampleId = get(record, 2) || null;
      const key = `${patientNumber}/${sampleId}`;
      if (!samples.has(key)) {
        samples.set(key, {
          sampleId, patientId, ordered: [], received: [], readings: [], times: [], notes: new Set(),
          lines: [records[0], ...(patientLine ? [patientLine] : [])],
        });
      }
      sample = samples.get(key);
      sample.ordered.push(...getRepeats(record, 4, 3));
      sample.lines.push(record);
      test = null;
    } else if (type === 'R' && sample) {
      sample.lines.push(record);
      test = readResult(sample, record, get);
    } else if (type === 'C' && sample) {
      sample.lines.push(record);
      readComment(sample, test, get(record, 3), get(record, 4));
    } else if (type !== 'H' && type !== 'L' && sample) {
      sample.lines.push(record);
    }
  }
  return [...samples.values()].map(finish);
}

function readResult({ readings, received, times, notes }, record, get) {
  const code = get(record, 2, 3);
  const replicate = get(record, 2, 4);
  const name = replicate && replicate !== '1' ? `${code} (${replicate})` : code;
  const value = get(record, 3);
  const interpretation = get(record, 3, 1);
  const unit = get(record, 4);
  const reference = get(record, 5);
  const abnormal = get(record, 6);
  const status = get(record, 8);
  const time = readTime(get(record, 12));
  received.push(code);
  const warn = (text) => notes.add(`${name || 'Unknown test'}: ${text}`);

  if (!code || name.length > 20 || value.length > 20 || interpretation.length > 20 || unit.length > 20
    || reference.length > 40) {
    notes.add(`Could not read line: ${record}`);
    return name;
  }
  if (time) times.push(time);
  else warn('the date is missing or not valid');

  if (status === 'X' || (NO_VALUE.includes(value.toLowerCase()) && !interpretation)) {
    warn(`no result${value ? ` (${value})` : ''}`);
    return name;
  }
  if (status !== 'F') warn('not marked as final');
  const { flag = null, warning } = ABNORMAL[abnormal] ?? { warning: `machine mark "${abnormal}"` };
  if (warning) warn(warning);
  if (readings.some((r) => r.param.toLowerCase() === name.toLowerCase())) {
    warn(`sent twice, also ${value || interpretation}`);
  } else {
    // Some tests give only a word such as Reactive.
    readings.push({
      param: name, value: value || interpretation, unit, flag,
      interpretation: value ? interpretation || null : null, reference: reference || null,
    });
  }
  return name;
}

function readComment({ notes }, test, text, type) {
  const prefix = test ? `${test}: ` : '';
  if (type === 'G') {
    if (text) notes.add(`${prefix}${text}`);
    return;
  }
  for (const code of text.split(';').map((part) => part.trim()).filter(Boolean)) {
    if (!QUIET.includes(code)) notes.add(`${prefix}${WARNINGS[code] ?? `machine flag ${code}`}`);
  }
}

function finish({ sampleId, patientId, ordered, received, readings, times, notes, lines }) {
  const first = [];
  const valid = (id, name) => {
    if (id && id.length <= 50) return id;
    if (id) first.push(`${name} is too long: ${id}`);
    return null;
  };
  const sample = valid(sampleId, 'Sample ID');
  const patient = { id: valid(patientId, 'Patient ID') };
  if (!sampleId) first.push('No sample ID was sent');
  // The machine leaves out a test it could not calculate, so say which one is missing.
  const has = new Set(received.map((code) => code.toLowerCase()));
  for (const code of new Set(ordered)) {
    if (!has.has(code.toLowerCase())) notes.add(`${code}: requested, but no result was sent`);
  }
  return {
    sampleId: sample, patient, measuredAt: times.sort().at(-1) ?? null, readings,
    notes: [...first, ...notes], raw: lines.join('\n'),
  };
}

export class Parser {
  constructor({ onResult, onLine = () => {}, write = () => {} }) {
    this.receiver = new AstmReceiver({
      write, onLine,
      onMessage: (records) => readMessage(records).forEach((result) => onResult(result)),
    });
  }

  get busy() {
    return this.receiver.busy;
  }

  push(chunk) {
    this.receiver.push(chunk);
  }

  flush() {
    this.receiver.flush();
  }
}
