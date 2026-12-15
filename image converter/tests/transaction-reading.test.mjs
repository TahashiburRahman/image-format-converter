import test from 'node:test';
import assert from 'node:assert/strict';
import {locateTransaction,receiptToken} from '../src/utils/transactionReading.ts';

const w = (text, x, y, width = 60, confidence = 87) => ({text, confidence, bbox:{x0:x,x1:x+width,y0:y,y1:y+20}});

test('labeled receipts preserve case and do not convert zero/O or one/l/I', () => {
  assert.equal(receiptToken('AB0O1lI729'), 'AB0O1lI729');
  const located = locateTransaction([[w('ট্রানজেকশন',10,30,100),w('আইডি',115,30,32),w('AB0O1lI729',230,30,110)],
    [w('01712345678',220,90),w('20261103',220,150)]]);
  assert.equal(located.original, 'AB0O1lI729');
  assert.equal(located.kind, 'Transaction ID');
});

test('recovers field geometry for wrong-script/low-confidence ID on the same row', () => {
  const match = locateTransaction([[w('ট্রানজেকশন',10,22,90),w('আইডি',106,21,37),w('৮০৪৬৯১.৮',280,22,86,18)]]);
  assert.equal(match?.original, '৮০৪৬৯১.৮');
  assert.equal(match?.box.x0, 280);
  assert.equal(receiptToken(match.original), null);
  const bracketed = locateTransaction([[w('ট্রানজেকশন',10,22,90),w('আইডি',106,21,37),w('(7গ০]1A8296',280,22,86,23)]]);
  assert.equal(bracketed?.original, '(7গ০]1A8296');
  assert.equal(receiptToken(bracketed.original), null);
});

test('finds a below-label ID while excluding dates and phone numbers', () => {
  const match = locateTransaction([[w('Transaction',100,30,100),w('ID',207,30,20)],
    [w('ABO109J2',100,56,89,10)], [w('01712345678',100,88)]]);
  assert.equal(match?.original, 'ABO109J2');
  assert.equal(locateTransaction([[w('Transaction',0,0,100),w('ID',110,0,22),w('01712345678',172,0)]]),null);
  assert.equal(locateTransaction([[w('Transaction',0,0,100),w('Date',110,0,44),w('ABO109J2',172,0)]]),null);
});

test('declines competing labels rather than choosing arbitrary record', () => {
  const row = value => [w('Transaction',10,30,100),w('ID',115,30,32),w(value,230,30,110)];
  assert.equal(locateTransaction([row('ABO109J2'),row('ZBO109J2')]),null);
});

test('keeps a bank reference label distinct from a transaction ID', () => {
  const match = locateTransaction([[w('Reference',40,100,80),w('Number',124,100,60)],
    [w('$43219671',350,100,90)]]);
  assert.equal(match?.kind,'Reference number');
  assert.equal(match?.original,'$43219671');
});
