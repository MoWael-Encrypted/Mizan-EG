import { describe, expect, it } from 'vitest'
import { canAccessPath, getHomePath, isRole } from './roles'

describe('role access', () => {
  it('accepts only the roles assigned by custom claims', () => {
    expect(isRole('officer')).toBe(true)
    expect(isRole('expert')).toBe(true)
    expect(isRole('admin')).toBe(true)
    expect(isRole('public')).toBe(false)
    expect(isRole(undefined)).toBe(false)
  })

  it('keeps each workspace limited to its role routes', () => {
    expect(canAccessPath('officer', '/valuation/new')).toBe(true)
    expect(canAccessPath('officer', '/review')).toBe(false)
    expect(canAccessPath('expert', '/review')).toBe(true)
    expect(canAccessPath('expert', '/valuation/sample-id')).toBe(true)
    expect(canAccessPath('expert', '/valuation/new')).toBe(false)
    expect(canAccessPath('expert', '/admin')).toBe(false)
    expect(canAccessPath('admin', '/admin')).toBe(true)
    expect(canAccessPath('admin', '/valuation/new')).toBe(false)
    expect(canAccessPath('officer', '/methodology')).toBe(true)
  })

  it('sends every role to its dashboard after sign-in', () => {
    expect(getHomePath('officer')).toBe('/')
    expect(getHomePath('expert')).toBe('/')
    expect(getHomePath('admin')).toBe('/')
  })
})
