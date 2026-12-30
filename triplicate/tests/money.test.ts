import assert from 'node:assert/strict'
import { test } from 'node:test'
import { computeTotals, formatMoney, lineTotal, toMinor } from '../shared/money.js'

const line = (quantity: number, unitPrice: number, optional = false, selected = false) => ({ quantity, unitPrice, optional, selected })
const rules = (discountPercent = 0, taxPercent = 0, depositPercent = 0) => ({ discountPercent, taxPercent, depositPercent })

test('applies discount before tax and deposit to the final total', () => {
  assert.deepEqual(computeTotals([line(5, 12000), line(1, 18000)], rules(10, 18, 50)), {
    subtotal: 78000, discount: 7800, tax: 12636, total: 82836, deposit: 41418,
  })
})

test('counts optional lines only when ticked', () => {
  assert.equal(computeTotals([line(1, 100), line(1, 50, true)], rules()).total, 100)
  assert.equal(computeTotals([line(1, 100), line(1, 50, true, true)], rules()).total, 150)
})

test('does not drift on values that floats cannot hold', () => {
  assert.equal(toMinor(1.005), 101)
  assert.equal(toMinor(19.99), 1999)
  assert.equal(computeTotals([line(3, 0.1), line(1, 0.2)], rules()).total, 0.5)
  assert.equal(lineTotal(line(2.5, 33.33)), 83.33)
})

test('parts always add up to the total', () => {
  for (let i = 1; i < 400; i++) {
    const t = computeTotals([line(i / 100, i * 7.13), line(1, i / 3)], rules(i % 31, 18, 33.33))
    assert.equal(toMinor(t.subtotal) - toMinor(t.discount) + toMinor(t.tax), toMinor(t.total))
  }
})

test('formats rupees with Indian grouping', () => {
  assert.equal(formatMoney(1234567, 'INR').replace(/\s/g, ''), '₹12,34,567')
  assert.equal(formatMoney(1234.5, 'USD'), '$1,234.50')
})
