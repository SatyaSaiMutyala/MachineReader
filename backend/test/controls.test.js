import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isControlId, judge, validateControl } from '../src/controls.js';

const readings = [{ param: 'Na', value: '140.0' }, { param: 'K', value: '5.10' }];
const outcome = (ranges, notes = null) => judge(readings, ranges, notes).outcome;

test('recognises QC IDs only', () => {
  for (const id of ['QC1', 'qc2', 'QC-3', 'QC 1', 'QC']) assert.equal(isControlId(id), true, id);
  for (const id of ['59', 'QCHAN', 'AQC1', 'QC12345', '', null]) assert.equal(isControlId(id), false, id);
});

test('judges a control against its range, limits included', () => {
  assert.equal(outcome({ Na: ['135', '140'], K: ['5.1', '6'] }), 'pass');
  assert.equal(outcome({ Na: ['135', '139.9'], K: ['5.1', '6'] }), 'fail');
  assert.equal(outcome({ Na: ['135', '145'], Cl: ['90', '110'] }), 'review');
  assert.equal(outcome({ Na: ['135', '145'] }, 'Could not read line'), 'review');
  assert.equal(outcome(null), 'no range');
  assert.deepEqual(judge(readings, { Na: ['141', '145'], K: ['3', '5'] }).readings.map((r) => r.range_flag), ['LOW', 'HIGH']);
});

test('refuses ranges that make no sense', () => {
  const control = (ranges) => ({ machine_id: 1, sample_id: 'QC1', ranges });
  assert.deepEqual(validateControl(control({ Na: ['135', '145'], K: ['', ''] })).ranges, { Na: ['135', '145'] });
  for (const bad of [{}, null, { Na: ['145', '135'] }, { Na: ['135', ''] }, { Na: ['a', 'b'] }]) {
    assert.throws(() => validateControl(control(bad)), { status: 400 }, JSON.stringify(bad));
  }
  assert.throws(() => validateControl({ ...control({ Na: ['1', '2'] }), sample_id: ' ' }), { status: 400 });
  assert.throws(() => validateControl(undefined), { status: 400 });
});
