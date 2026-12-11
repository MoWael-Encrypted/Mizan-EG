export const roles = ['officer', 'expert', 'admin'] as const

export type Role = (typeof roles)[number]

const roleHomePaths: Record<Role, string> = {
  officer: '/',
  expert: '/',
  admin: '/',
}

const rolePaths: Record<Role, readonly string[]> = {
  officer: ['/', '/valuation', '/import'],
  expert: ['/', '/review', '/map'],
  admin: ['/', '/admin'],
}

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && roles.some((role) => role === value)
}

export function getHomePath(role: Role): string {
  return roleHomePaths[role]
}

export function canAccessPath(role: Role, pathname: string): boolean {
  return rolePaths[role].some(
    (allowedPath) =>
      allowedPath === pathname ||
      (allowedPath !== '/' && pathname.startsWith(`${allowedPath}/`)),
  )
}
