import test from 'node:test';
import assert from 'node:assert/strict';
import { totals, peso, validate, fileName, nextNumber, longDate } from '../app/js/model.js';

const quote = { date: '2026-11-27', to: 'ZENUTNA', subject: 'S', scope: 'x', email: '', vatMode: 'none', vatRate: 12,
  items: [{ qty: 1, desc: 'a', price: 194700 }, { qty: 1, desc: 'b', price: '44000' }] };

test('totals match the original', () => { assert.equal(totals(quote).total, 238700); assert.equal(peso(238700), '₱238,700.00'); });
test('VAT on top and VAT included', () => {
  assert.deepEqual([totals({ ...quote, vatMode: 'add' }).vat, totals({ ...quote, vatMode: 'add' }).total], [28644, 267344]);
  const t = totals({ ...quote, vatMode: 'incl' });
  assert.equal(t.total, 238700); assert.equal(Math.round((t.net + t.vat) * 100), 23870000);
});
test('validation', () => {
  assert.deepEqual(validate(quote), []);
  assert.ok(validate({ ...quote, to: ' ' }).length);
  assert.ok(validate({ ...quote, items: [{ qty: 0, desc: '', price: '' }] }).length >= 3);
  assert.ok(validate({ ...quote, items: [{ qty: 1, desc: 'a', price: -1 }] }).length);
});
test('file name, date and numbering', () => {
  assert.equal(fileName({ to: 'Osmeña & Co. / Inc.', date: '2026-11-28' }), 'Osmena_Co_Inc_2026-11-28.pdf');
  assert.equal(longDate('2026-11-27'), 'November 27, 2026');
  assert.equal(nextNumber(['Q-2026-001', 'Q-2026-JD-007', ''], '', '2026'), 'Q-2026-002');
  assert.equal(nextNumber(['Q-2026-JD-007'], 'JD', '2026'), 'Q-2026-JD-008');
});
