import { createContext, useContext } from 'react'
import type { User } from 'firebase/auth'
import type { Role } from './roles'

export interface AuthSession {
  user: User
  role: Role
  name: string
  entity: string
  disclaimerAccepted: boolean
}

export interface AuthContextValue {
  session: AuthSession | null
  loading: boolean
  sessionError: string | null
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  acceptDisclaimer: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider.')
  }
  return context
}
