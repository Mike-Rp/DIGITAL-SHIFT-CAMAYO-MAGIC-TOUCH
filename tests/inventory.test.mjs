import assert from 'node:assert/strict'
import test from 'node:test'
import { filterPreviewMaterials, stockStatus } from '../src/modules/inventory/inventoryUtils.ts'

const materials = [
  { id: 'roll-5', name: 'Tarpaulin Roll', code: 'TARP-5', specification: '5 ft',
    category_name: 'Large Format', category_id: 'large', supplier_name: 'ABC', supplier_id: 'abc',
    on_hand: 20, reserved: 15, available: 5, reorder_threshold: 5, stock_status: 'low',
    active: true, updated_at: '2026-10-23T00:00:00Z' },
  { id: 'mug', name: 'Blank Mug', code: 'MUG-1', specification: 'White',
    category_name: 'Personalized', category_id: 'personal', supplier_name: null, supplier_id: null,
    on_hand: 0, reserved: 0, available: 0, reorder_threshold: 10, stock_status: 'out',
    active: true, updated_at: '2026-10-22T00:00:00Z' },
  { id: 'paper', name: 'Photo Paper', code: 'PHOTO-A4', specification: 'A4',
    category_name: 'Photo', category_id: 'photo', supplier_name: null, supplier_id: null,
    on_hand: 100, reserved: 0, available: 100, reorder_threshold: 20, stock_status: 'available',
    active: true, updated_at: '2026-10-21T00:00:00Z' },
]
test('available stock subtracts reservations before status calculation', () => {
  assert.equal(stockStatus(20, 15, 5), 'low')
  assert.equal(stockStatus(20, 20, 0), 'out')
  assert.equal(stockStatus(21, 15, 5), 'available')
})
test('inventory search includes codes, categories and suppliers', () => {
  for (const search of ['TARP-5', 'Large Format', 'ABC']) {
    const result = filterPreviewMaterials(materials, { search }, 0)
    assert.deepEqual(result.materials.map(x => x.id), ['roll-5'])
  }
})
test('summary counts active filtered stock without inventing quantities', () => {
  const result = filterPreviewMaterials(materials, { status: 'low' }, 0)
  assert.equal(result.total, 1)
  assert.deepEqual(result.summary, { tracked: 3, low: 1, out: 1 })
})
test('stock status filter and sort use current available quantity', () => {
  assert.deepEqual(filterPreviewMaterials(materials, { sort: 'available' }, 0)
    .materials.map(x => x.id), ['mug', 'roll-5', 'paper'])
  assert.deepEqual(filterPreviewMaterials(materials, { status: 'out' }, 0)
    .materials.map(x => x.id), ['mug'])
})

test('over-reserved stock is out rather than available', () => {
  assert.equal(stockStatus(2, 3, 1), 'out')
})

test('positive stock stays available when reorder threshold is zero', () => {
  assert.equal(stockStatus(1, 0, 0), 'available')
})

test('material search ignores letter case', () => {
  assert.deepEqual(filterPreviewMaterials(materials, { search: 'photo paper' }, 0)
    .materials.map(item => item.id), ['paper'])
})

test('inactive materials do not count toward tracked stock', () => {
  const archived = { ...materials[0], id: 'archived', active: false }
  const result = filterPreviewMaterials([...materials, archived], {}, 0)
  assert.equal(result.summary.tracked, 3)
  assert.equal(result.total, 3)
})

test('inactive filter finds archived materials', () => {
  const archived = { ...materials[0], id: 'archived', active: false }
  const result = filterPreviewMaterials([...materials, archived], { active: 'inactive' }, 0)
  assert.deepEqual(result.materials.map(item => item.id), ['archived'])
})

test('supplier filter returns only matching materials', () => {
  const result = filterPreviewMaterials(materials, { supplier_id: 'abc' }, 0)
  assert.deepEqual(result.materials.map(item => item.id), ['roll-5'])
})

test('preview list pages after 25 materials', () => {
  const many = Array.from({ length: 26 }, (_, index) =>
    ({ ...materials[2], id: String(index), name: 'Paper ' + String(index).padStart(2, '0') }))
  const result = filterPreviewMaterials(many, {}, 1)
  assert.equal(result.total, 26)
  assert.equal(result.materials.length, 1)
  assert.equal(result.materials[0].id, '25')
})

test('recent update sort places newest material first', () => {
  const result = filterPreviewMaterials(materials, { sort: 'updated' }, 0)
  assert.deepEqual(result.materials.map(item => item.id), ['roll-5', 'mug', 'paper'])
})
