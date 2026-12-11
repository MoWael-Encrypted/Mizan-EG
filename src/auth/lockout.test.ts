import { beforeEach, describe, expect, it } from 'vitest'
import { clearLoginFailures, getLockoutRemaining, recordFailedLogin } from './lockout'

describe('login lockout', () => {
  const email = 'demo.officer@example.com'
  const now = 1_800_000_000_000

  beforeEach(() => {
    localStorage.clear()
  })

  it('locks for 15 minutes after the fifth failed attempt', () => {
    for (let attempt = 1; attempt < 5; attempt += 1) {
      expect(recordFailedLogin(email, now)).toBe(false)
    }

    expect(recordFailedLogin(email, now)).toBe(true)
    expect(getLockoutRemaining(email, now)).toBe(15 * 60 * 1000)
    expect(getLockoutRemaining(email, now + 15 * 60 * 1000)).toBe(0)
  })

  it('clears the failed-attempt state after a successful login', () => {
    recordFailedLogin(email, now)
    clearLoginFailures(email)
    expect(getLockoutRemaining(email, now)).toBe(0)
    expect(recordFailedLogin(email, now)).toBe(false)
  })
})
