// IDs such as QC1 are always controls, so they never appear as patients even before a range is set.
export const CONTROL_ID = /^QC[-_ ]?[0-9]{0,3}$/i;
export const isControlId = (id) => CONTROL_ID.test(id ?? '');

// Checks each reading against the allowed range: { Na: ['135', '145'] }.
// Outcome: fail (a value is outside), review (something is missing or unreadable), pass, or no range.
// Without a fixed panel, tests may arrive one at a time, so the ones not in this run are not missing.
export function judge(readings, ranges, notes, panel = true) {
  const byTest = new Map(Object.entries(ranges ?? {}).map(([param, range]) => [param.toLowerCase(), range]));
  const testOf = (param) => param.toLowerCase().replace(/ \(\d+\)$/, ''); // "TSH3 (2)" is a repeat of TSH3
  let unreadable = false;
  const judged = readings.map((reading) => {
    const range = byTest.get(testOf(reading.param)) ?? null;
    const value = Number(reading.value);
    if (range && Number.isNaN(value)) unreadable = true;
    const outside = range && (value > Number(range[1]) ? 'HIGH' : value < Number(range[0]) ? 'LOW' : null);
    return { ...reading, range, range_flag: outside };
  });
  const sent = new Set(readings.map((r) => testOf(r.param)));
  const missing = panel ? Object.keys(ranges ?? {}).filter((param) => !sent.has(param.toLowerCase())) : [];
  let outcome = 'pass';
  if (!ranges || (!panel && readings.length && !judged.some((r) => r.range))) outcome = 'no range';
  else if (judged.some((r) => r.range_flag)) outcome = 'fail';
  else if (missing.length || notes || unreadable) outcome = 'review';
  return { readings: judged, missing, outcome };
}

const fail = (message) => { throw Object.assign(new Error(message), { status: 400 }); };

export function validateControl(body) {
  const text = (key, max) => {
    const value = body?.[key] ?? '';
    if (typeof value !== 'string') fail(`${key} must be text`);
    if (value.trim().length > max) fail(`${key} must be ${max} characters or fewer`);
    return value.trim() || null;
  };
  const machineId = Number(body?.machine_id);
  if (!Number.isInteger(machineId) || machineId < 1) fail('Choose a machine');
  const sampleId = text('sample_id', 50);
  if (!sampleId) fail('Enter the control ID');

  if (!body.ranges || typeof body.ranges !== 'object' || Array.isArray(body.ranges)) fail('Enter at least one range');
  const ranges = {};
  for (const [param, range] of Object.entries(body.ranges)) {
    if (!/^[A-Za-z0-9][A-Za-z0-9+-]{0,19}$/.test(param)) fail('Unknown test name');
    const [low, high] = Array.isArray(range) ? range.map((v) => String(v ?? '').trim()) : [];
    if (!low && !high) continue;
    if (![low, high].every((v) => /^\d{1,6}(\.\d{1,6})?$/.test(v ?? ''))) fail(`${param}: enter a low and a high number`);
    if (Number(low) >= Number(high)) fail(`${param}: low must be less than high`);
    ranges[param] = [low, high];
  }
  if (!Object.keys(ranges).length) fail('Enter at least one range');
  return { machineId, sampleId, name: text('name', 100), lot: text('lot', 50), ranges };
}
