import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPort, normalizePort } from '../src/ports.js';

test('accepts Windows, Mac and Linux port names', () => {
  for (const [typed, saved] of [
    ['com5', 'COM5'],
    ['/dev/cu.SLAB_USBtoUART', '/dev/cu.SLAB_USBtoUART'],
    ['/dev/tty.usbserial-0001', '/dev/cu.usbserial-0001'],
    ['/dev/ttyUSB0', '/dev/ttyUSB0'],
  ]) {
    assert.equal(normalizePort(typed), saved);
    assert.ok(isPort(saved), saved);
  }
});

test('rejects anything that is not a serial port name', () => {
  for (const bad of ['5', 'COM', 'COM1234', 'usbserial', '/dev/disk0', '/dev/cu.', '/dev/cu.a/../disk0']) {
    assert.ok(!isPort(normalizePort(bad)), bad);
  }
});
