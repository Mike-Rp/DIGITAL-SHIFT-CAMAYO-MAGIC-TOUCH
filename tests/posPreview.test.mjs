import assert from 'node:assert/strict'
import test from 'node:test'
import { areaInSquareFeet, previewQuote } from '../src/modules/pos/posPreview.ts'

test('size units produce the same square-foot area', () => {
  assert.equal(areaInSquareFeet(3, 2, 'ft'), 6)
  assert.equal(areaInSquareFeet(36, 24, 'in'), 6)
  assert.equal(areaInSquareFeet(91.44, 60.96, 'cm'), 6)
  assert.equal(areaInSquareFeet(0.9144, 0.6096, 'm'), 6)
})

test('preview area quote multiplies area, rate, finishing, and quantity', () => {
  const quote = previewQuote([{ variant_id: 'demo-tarpaulin-standard', quantity: 2,
    width: 3, height: 2, dimension_unit: 'ft', finishing_id: 'demo-tarpaulin-eyelets' }])
  assert.equal(quote.items[0].area_sq_ft, 6)
  assert.equal(quote.items[0].line_total, 804)
  assert.equal(quote.total, 804)
})

test('multiple items and quantity changes recompute the cart', () => {
  const items = [{ variant_id: 'demo-xerox-a4', quantity: 2 }, { variant_id: 'demo-photo-4x6', quantity: 1 }]
  assert.equal(previewQuote(items).total, 26)
  assert.equal(previewQuote([{ ...items[0], quantity: 5 }, items[1]]).total, 35)
  assert.equal(previewQuote(items, 1).total, 25)
})

test('invalid dimensions, quantities, and unavailable services cannot be quoted', () => {
  assert.throws(() => previewQuote([{ variant_id: 'demo-tarpaulin-standard', quantity: 1,
    width: 0, height: 2, dimension_unit: 'ft' }]), /positive width/)
  assert.throws(() => previewQuote([{ variant_id: 'demo-xerox-a4', quantity: -1 }]), /valid quantity/)
  assert.throws(() => previewQuote([{ variant_id: 'missing', quantity: 1 }]), /unavailable/)
})

test('fractional feet retain four-decimal area precision', () => {
  assert.equal(areaInSquareFeet(1.5, 2.5, 'ft'), 3.75)
})

test('metric dimensions convert to one square foot', () => {
  assert.equal(areaInSquareFeet(0.3048, 0.3048, 'm'), 1)
})

test('empty preview cart has no lines or charges', () => {
  const quote = previewQuote([])
  assert.deepEqual(quote.items, [])
  assert.equal(quote.subtotal, 0)
  assert.equal(quote.total, 0)
})

test('photocopy quantity multiplies the catalog rate', () => {
  const quote = previewQuote([{ variant_id: 'demo-xerox-a4', quantity: 3 }])
  assert.equal(quote.items[0].unit_amount, 3)
  assert.equal(quote.items[0].line_total, 9)
})

test('photo size uses its own variant rate', () => {
  const quote = previewQuote([{ variant_id: 'demo-photo-5x7', quantity: 2 }])
  assert.equal(quote.total, 70)
  assert.equal(quote.items[0].variant_name, '5 × 7 in')
})

test('finishing is included in the area-based line amount', () => {
  const quote = previewQuote([{ variant_id: 'demo-tarpaulin-standard', quantity: 1,
    width: 1, height: 1, dimension_unit: 'ft', finishing_id: 'demo-tarpaulin-eyelets' }])
  assert.equal(quote.items[0].unit_amount, 77)
})

test('preview total cannot fall below zero after a discount', () => {
  const quote = previewQuote([{ variant_id: 'demo-xerox-a4', quantity: 1 }], 50)
  assert.equal(quote.subtotal, 3)
  assert.equal(quote.total, 0)
})

test('mixed cart distinguishes custom production from quick sale', () => {
  const quote = previewQuote([{ variant_id: 'demo-dtf-standard', quantity: 1 },
    { variant_id: 'demo-xerox-a4', quantity: 1 }])
  assert.equal(quote.total, 253)
  assert.deepEqual(quote.items.map(item => item.requires_print_job), [true, false])
})

test('fractional item quantities are rejected', () => {
  assert.throws(() => previewQuote([{ variant_id: 'demo-xerox-a4', quantity: 1.5 }]), /valid quantity/)
})
