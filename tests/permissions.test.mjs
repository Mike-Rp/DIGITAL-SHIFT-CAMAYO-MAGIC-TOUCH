import test from 'node:test'
import assert from 'node:assert/strict'
import { canAccess, employeeDefaults } from '../src/auth/permissions.ts'

test('unauthenticated users cannot access any area', () => {
  for (const area of ['dashboard', 'pos', 'staff', 'settings']) assert.equal(canAccess(null, area), false)
})

test('employees get operational defaults but not management areas', () => {
  assert.equal(canAccess('employee', 'dashboard'), true)
  assert.equal(canAccess('employee', 'settings'), true)
  for (const area of Object.keys(employeeDefaults)) assert.equal(canAccess('employee', area), true)
  for (const area of ['reports', 'services', 'equipment', 'staff']) assert.equal(canAccess('employee', area), false)
})

test('permission overrides can remove or grant employee operational access', () => {
  assert.equal(canAccess('employee', 'pos', { pos: false }), false)
  assert.equal(canAccess('employee', 'inventory', { inventory: true }), true)
  assert.equal(canAccess('employee', 'staff', { pos: true }), false)
})

test('managers retain all areas despite employee overrides', () => {
  for (const area of ['dashboard', 'pos', 'reports', 'staff', 'settings']) {
    assert.equal(canAccess('manager', area, { pos: false }), true)
  }
})

test('missing role cannot enter operational or management areas', () => {
  for (const area of ['inventory', 'print_jobs', 'transactions', 'reports', 'equipment']) {
    assert.equal(canAccess(null, area), false)
  }
})

test('employee module denials are independent', () => {
  const overrides = { print_jobs: false, inventory: false }
  assert.equal(canAccess('employee', 'print_jobs', overrides), false)
  assert.equal(canAccess('employee', 'inventory', overrides), false)
  assert.equal(canAccess('employee', 'pos', overrides), true)
})
