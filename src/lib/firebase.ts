import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app'
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import {
  connectFirestoreEmulator,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore'

declare global {
  var FIREBASE_APPCHECK_DEBUG_TOKEN: string | boolean | undefined
}

const useEmulators =
  import.meta.env.VITE_USE_EMULATOR === 'true' ||
  import.meta.env.MODE === 'emulator' ||
  (import.meta.env.MODE === 'test' && import.meta.env.VITE_USE_EMULATOR !== 'false')

function requiredEnvironmentValue(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`Missing Firebase configuration: ${name}`)
  }
  return value
}

const firebaseConfig = useEmulators
  ? {
      apiKey: 'demo-api-key',
      authDomain: 'demo-mizan.firebaseapp.com',
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'demo-mizan',
      appId: 'demo-app-id',
    }
  : {
      apiKey: requiredEnvironmentValue(
        'VITE_FIREBASE_API_KEY',
        import.meta.env.VITE_FIREBASE_API_KEY,
      ),
      authDomain: requiredEnvironmentValue(
        'VITE_FIREBASE_AUTH_DOMAIN',
        import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
      ),
      projectId: requiredEnvironmentValue(
        'VITE_FIREBASE_PROJECT_ID',
        import.meta.env.VITE_FIREBASE_PROJECT_ID,
      ),
      appId: requiredEnvironmentValue(
        'VITE_FIREBASE_APP_ID',
        import.meta.env.VITE_FIREBASE_APP_ID,
      ),
    }

export const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp()
export const auth = getAuth(app)
export const db =
  typeof window !== 'undefined'
    ? initializeFirestore(app, {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      })
    : getFirestore(app)
export const isUsingEmulators = useEmulators

// Gemini has no emulator. With a local database, AI calls still go to the real
// Firebase project when its web config is provided; otherwise AI features are off.
function createAiAppForEmulators(): FirebaseApp | null {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID
  const appId = import.meta.env.VITE_FIREBASE_APP_ID
  if (import.meta.env.MODE === 'test' || !apiKey || !projectId || !appId) return null
  return initializeApp({ apiKey, projectId, appId }, 'ai')
}

export const aiApp: FirebaseApp | null = useEmulators ? createAiAppForEmulators() : app

if (typeof window !== 'undefined' && aiApp && import.meta.env.VITE_APP_CHECK_SITE_KEY) {
  const isLocalhost = ['localhost', '127.0.0.1'].includes(window.location.hostname)
  if (isLocalhost) {
    globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN =
      import.meta.env.VITE_APP_CHECK_DEBUG_TOKEN || true
  }
  initializeAppCheck(aiApp, {
    provider: new ReCaptchaV3Provider(import.meta.env.VITE_APP_CHECK_SITE_KEY),
    isTokenAutoRefreshEnabled: true,
  })
}

if (useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
}
