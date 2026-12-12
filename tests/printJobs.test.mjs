import assert from 'node:assert/strict'
import test from 'node:test'
import { dueRange, formatDue, isOverdue, summarizeSpecifications } from '../src/modules/print-jobs/printJobsUtils.ts'

test('overdue ignores released, completed, and cancelled production', () => {
  const now = new Date('2026-10-23T04:00:00Z')
  const due = '2026-10-22T04:00:00Z'
  for (const status of ['queued', 'awaiting_artwork', 'on_hold', 'in_production', 'ready_for_pickup']) {
    assert.equal(isOverdue(status, due, now), true)
  }
  for (const status of ['released', 'completed', 'cancelled']) assert.equal(isOverdue(status, due, now), false)
  assert.equal(isOverdue('queued', null, now), false)
  assert.equal(isOverdue('queued', '2026-10-24T04:00:00Z', now), false)
})

test('due-date filters use Asia/Manila calendar boundaries', () => {
  const now = new Date('2026-10-22T17:00:00Z') // 01:00 on October 23 in Manila
  assert.deepEqual(dueRange('today', now), {
    from: '2026-10-22T16:00:00.000Z', to: '2026-10-23T16:00:00.000Z',
  })
  assert.deepEqual(dueRange('yesterday', now), {
    from: '2026-10-21T16:00:00.000Z', to: '2026-10-22T16:00:00.000Z',
  })
  assert.deepEqual(dueRange('custom', now, '2026-10-21', '2026-10-23'), {
    from: '2026-10-20T16:00:00.000Z', to: '2026-10-23T16:00:00.000Z',
  })
  assert.equal(dueRange('custom', now, '2026-10-21', ''), null)
  assert.match(formatDue('2026-10-22T17:00:00Z'), /Oct 23/)
})

test('specifications keep variant, dimensions, and customer details', () => {
  assert.equal(summarizeSpecifications({ variant_name: 'Standard', width: 3, height: 5,
    dimension_unit: 'ft', specifications: { details: 'Eyelets on corners' } }),
  'Standard · 3 × 5 ft · Eyelets on corners')
})

test('a job due at the current instant is not overdue', () => {
  const now = new Date('2026-10-23T04:00:00Z')
  assert.equal(isOverdue('queued', now.toISOString(), now), false)
})

test('week range starts Monday in Asia/Manila', () => {
  assert.deepEqual(dueRange('week', new Date('2026-10-22T17:00:00Z')), {
    from: '2026-10-18T16:00:00.000Z', to: '2026-10-25T16:00:00.000Z',
  })
})

test('month range follows Manila midnight boundaries', () => {
  assert.deepEqual(dueRange('month', new Date('2026-10-22T17:00:00Z')), {
    from: '2026-09-30T16:00:00.000Z', to: '2026-10-31T16:00:00.000Z',
  })
})

test('specification summary omits absent dimensions and details', () => {
  assert.equal(summarizeSpecifications({ variant_name: 'A4', width: null, height: null,
    dimension_unit: null, specifications: {} }), 'A4')
})
