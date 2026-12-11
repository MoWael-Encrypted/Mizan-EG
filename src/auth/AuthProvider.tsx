import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  getIdTokenResult,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth'
import { doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore'
import { auth, db } from '../lib/firebase'
import { isRole } from './roles'
import { AuthContext, type AuthSession } from './context'

const idleTimeoutMs = 30 * 60 * 1000

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null)
  const [loading, setLoading] = useState(true)
  const [sessionError, setSessionError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    let authChangeId = 0
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const currentChangeId = ++authChangeId
      if (!active) return
      setLoading(true)
      setSessionError(null)
      if (!user) {
        if (active && currentChangeId === authChangeId) {
          setSession(null)
          setLoading(false)
        }
        return
      }

      try {
        let token = await getIdTokenResult(user)
        let roleClaim = token.claims.role
        if (!isRole(roleClaim)) {
          token = await getIdTokenResult(user, true)
          roleClaim = token.claims.role
        }
        if (!isRole(roleClaim)) {
          throw new Error('Authenticated user is missing a valid role claim.')
        }

        const profileSnapshot = await getDoc(doc(db, 'users', user.uid))
        if (!profileSnapshot.exists()) {
          throw new Error('Authenticated user profile was not found.')
        }

        const profile = profileSnapshot.data()
        if (!isNonEmptyString(profile.name) || !isNonEmptyString(profile.entity)) {
          throw new Error('Authenticated user profile is incomplete.')
        }

        if (active && currentChangeId === authChangeId) {
          setSession({
            user,
            role: roleClaim,
            name: profile.name,
            entity: profile.entity,
            disclaimerAccepted: Boolean(profile.disclaimerAcceptedAt),
          })
          setLoading(false)
        }
      } catch (error) {
        console.error('Auth session verification failed:', error)
        if (active && currentChangeId === authChangeId) {
          setSession(null)
          setSessionError('invalidRole')
          setLoading(false)
        }
      }
    })

    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!session) return

    let timeoutId = window.setTimeout(() => {
      void signOut(auth).catch(() => setSessionError('invalidRole'))
    }, idleTimeoutMs)

    const resetIdleTimeout = () => {
      window.clearTimeout(timeoutId)
      timeoutId = window.setTimeout(() => {
        void signOut(auth).catch(() => setSessionError('invalidRole'))
      }, idleTimeoutMs)
    }

    const activityEvents: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'touchstart',
      'scroll',
    ]
    for (const eventName of activityEvents) {
      window.addEventListener(eventName, resetIdleTimeout, { passive: true })
    }

    return () => {
      window.clearTimeout(timeoutId)
      for (const eventName of activityEvents) {
        window.removeEventListener(eventName, resetIdleTimeout)
      }
    }
  }, [session])

  const signIn = useCallback(async (email: string, password: string) => {
    setSessionError(null)
    const credential = await signInWithEmailAndPassword(auth, email, password)
    await getIdTokenResult(credential.user, true)
  }, [])

  const signOutUser = useCallback(async () => {
    setSessionError(null)
    await signOut(auth)
  }, [])

  const acceptDisclaimer = useCallback(async () => {
    if (!session) {
      throw new Error('A signed-in session is required to accept the disclaimer.')
    }
    await updateDoc(doc(db, 'users', session.user.uid), {
      disclaimerAcceptedAt: serverTimestamp(),
    })
    setSession((current) =>
      current ? { ...current, disclaimerAccepted: true } : current,
    )
  }, [session])

  const value = useMemo(
    () => ({
      session,
      loading,
      sessionError,
      signIn,
      signOut: signOutUser,
      acceptDisclaimer,
    }),
    [session, loading, sessionError, signIn, signOutUser, acceptDisclaimer],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
