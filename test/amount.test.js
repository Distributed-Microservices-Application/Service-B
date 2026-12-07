import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseAmount, serializeTotal } from '../src/amount.js';

test('parseAmount accepts safe integer numbers', () => {
  assert.equal(parseAmount(5), '5');
  assert.equal(parseAmount(0), '0');
  assert.equal(parseAmount(-7), '-7');
  assert.equal(parseAmount(Number.MAX_SAFE_INTEGER), '9007199254740991');
});

test('parseAmount accepts decimal strings as 64-bit integers', () => {
  assert.equal(parseAmount('42'), '42');
  assert.equal(parseAmount('  -13  '), '-13');
  assert.equal(parseAmount('9223372036854775807'), '9223372036854775807');
  assert.equal(parseAmount('-9223372036854775808'), '-9223372036854775808');
});

test('parseAmount rejects invalid or out-of-range values', () => {
  assert.equal(parseAmount(undefined), null);
  assert.equal(parseAmount(null), null);
  assert.equal(parseAmount(true), null);
  assert.equal(parseAmount(1.5), null);
  assert.equal(parseAmount(NaN), null);
  assert.equal(parseAmount(Number.MAX_SAFE_INTEGER + 1), null);
  assert.equal(parseAmount('1.5'), null);
  assert.equal(parseAmount('abc'), null);
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount('9223372036854775808'), null);
  assert.equal(parseAmount('-9223372036854775809'), null);
});

test('serializeTotal returns a number while it is exactly representable', () => {
  assert.equal(serializeTotal('0'), 0);
  assert.equal(serializeTotal('-5'), -5);
  assert.equal(serializeTotal('9007199254740991'), 9007199254740991);
  assert.equal(serializeTotal('9007199254740992'), '9007199254740992');
});
