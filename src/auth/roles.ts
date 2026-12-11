export const roles = ['officer', 'expert', 'admin'] as const

export type Role = (typeof roles)[number]

const roleHomePaths: Record<Role, string> = {
  officer: '/',
  expert: '/',
  admin: '/',
}

const rolePaths: Record<Role, readonly string[]> = {
  officer: ['/', '/valuation', '/import', '/properties', '/map', '/market-data', '/methodology', '/audit-check', '/assets', '/gaps', '/inspect', '/ask'],
  expert: ['/', '/review', '/valuation', '/properties', '/map', '/market-data', '/methodology', '/audit-check', '/assets', '/gaps', '/evaluation', '/ask'],
  admin: ['/', '/admin', '/import', '/map', '/market-data', '/methodology', '/gaps', '/evaluation', '/ask'],
}

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && roles.some((role) => role === value)
}

export function getHomePath(role: Role): string {
  return roleHomePaths[role]
}

export function canAccessPath(role: Role, pathname: string): boolean {
  if (role === 'expert' && pathname === '/valuation/new') {
    return false
  }
  return rolePaths[role].some(
    (allowedPath) =>
      allowedPath === pathname ||
      (allowedPath !== '/' && pathname.startsWith(`${allowedPath}/`)),
  )
}
