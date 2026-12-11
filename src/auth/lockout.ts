const failureLimit = 5
const lockDurationMs = 15 * 60 * 1000

function keyFor(email: string, suffix: string): string {
  return `mizan.login.${email.trim().toLowerCase()}.${suffix}`
}

export function getLockoutRemaining(email: string, now = Date.now()): number {
  const lockedUntil = Number(localStorage.getItem(keyFor(email, 'locked-until')))
  if (!Number.isFinite(lockedUntil) || lockedUntil <= now) {
    localStorage.removeItem(keyFor(email, 'locked-until'))
    return 0
  }
  return lockedUntil - now
}

export function recordFailedLogin(email: string, now = Date.now()): boolean {
  if (getLockoutRemaining(email, now) > 0) return true

  const failureKey = keyFor(email, 'failures')
  const previousFailures = Number(localStorage.getItem(failureKey))
  const failures = (Number.isFinite(previousFailures) ? previousFailures : 0) + 1
  if (failures >= failureLimit) {
    localStorage.removeItem(failureKey)
    localStorage.setItem(keyFor(email, 'locked-until'), String(now + lockDurationMs))
    return true
  }

  localStorage.setItem(failureKey, String(failures))
  return false
}

export function clearLoginFailures(email: string): void {
  localStorage.removeItem(keyFor(email, 'failures'))
  localStorage.removeItem(keyFor(email, 'locked-until'))
}
