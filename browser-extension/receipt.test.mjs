import assert from 'node:assert/strict';
import test from 'node:test';
import {arrangedDraft,findTransaction,idCharacterChecks,receiptIdReadings,validatedOrder} from './receipt.mjs';
const w=(text,x,y,width=80,confidence=88)=>({text,confidence,bbox:{x0:x,x1:x+width,y0:y,y1:y+15}});
test('Bangla label associates with code in a two-column row, not phone/amount',()=>{
  const found=findTransaction([[w('ট্রানজেকশন',10,20),w('আইডি',96,20,27),w('76A543LV',220,20)],
    [w('01712345678',220,70),w('1,705.00',220,90)]]);
  assert.equal(found.candidate.value,'76A543LV');
});
test('Bangla label associates with ID below it in the same card',()=>{
  const found=findTransaction([[w('ট্রানজেকশন',205,20),w('আইডি',290,20,27)],
    [w('01:11pm',1,43),w('MNF9UR9DU5',205,43)]]);
  assert.equal(found.candidate.value,'MNF9UR9DU5');
});
test('English reference is correctly labeled; a number alone is not an ID',()=>{
  const found=findTransaction([[w('Reference',10,20),w('Number',96,20),w('S98142237',220,20)]]);
  assert.equal(found.candidate.kind,'reference');
  assert.equal(found.candidate.value,'S98142237');
  assert.equal(findTransaction([[w('01712345678',220,20),w('S98142237',200,100)]]).candidate,null);
});
test('declines ambiguous or low-confidence IDs and Bangladeshi phone numbers',()=>{
  const label=[w('Transaction',10,20),w('ID',92,20,22)];
  assert.equal(findTransaction([[...label,w('01712345678',120,20)]]).candidate,null);
  const weak=findTransaction([[...label,w('A8BC2D93J',120,20,60,42)]]);
  assert.equal(weak.candidate,null);
  assert.equal(weak.review.value,'A8BC2D93J');
  const ambiguous=findTransaction([[...label,w('A8BC2D93J',120,20,45),w('A8BC7D99C',165,20,45)]]);
  assert.equal(ambiguous.ambiguous,true);
  assert.equal(ambiguous.candidate,null);
});
test('arrangement accepts only a complete line index permutation',()=>{
  const input=['BDT 120.00','Reference Number S98222111'];
  assert.equal(validatedOrder('[1,1]',2),null);
  assert.equal(validatedOrder('["S98222110",0]',2),null);
  assert.deepEqual(validatedOrder('[1,0]',2),[1,0]);
  const draft=arrangedDraft(input,'S98222111',[1,0]);
  assert.match(draft,/S98222111/);
  assert.ok(draft.indexOf(input[1])<draft.indexOf(input[0]));
});

test('keeps literal case, 0/O and 1/I/l differences from actual readings only',()=>{
  const main='A0l2gT9x', close='AOI2gT9x', insert='A0l2gT9xx';
  const readings=receiptIdReadings(main,close,main,insert,'A0l2gT9x!');
  assert.deepEqual(readings,[main,close,insert]);
  assert.deepEqual(receiptIdReadings('A0l2gT9x','A0L2gT9x'),['A0l2gT9x','A0L2gT9x']);
  const checks=idCharacterChecks(readings);
  assert.deepEqual(checks[0],{position:2,possibilities:['0','O'],names:['zero','uppercase O']});
  assert.deepEqual(checks[1],{position:3,possibilities:['l','I'],names:['lowercase l','uppercase I']});
  assert.ok(!checks.some(check=>check.position===8 || check.position===9));
});
test('flags measured confusables without inventing a new OCR reading',()=>{
  const readings=receiptIdReadings('XQ1SgVW7');
  assert.deepEqual(readings,['XQ1SgVW7']);
  assert.deepEqual(idCharacterChecks(readings).map(({position,possibilities})=>[position,possibilities]),[
    [2,['0','O','Q']], [3,['1','I','l','L']], [4,['5','S','8','B']], [5,['9','g','q']],
    [6,['V','W']], [7,['V','W']], [8,['7','T']],
  ]);
});
