import { getApp, getApps, initializeApp } from 'firebase/app'
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'

const useEmulators =
  import.meta.env.VITE_USE_EMULATORS === 'true' ||
  (import.meta.env.MODE === 'test' && import.meta.env.VITE_USE_EMULATORS !== 'false')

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
export const db = getFirestore(app)
export const isUsingEmulators = useEmulators

if (typeof window !== 'undefined' && !useEmulators && import.meta.env.VITE_APP_CHECK_SITE_KEY) {
  initializeAppCheck(app, {
    provider: new ReCaptchaV3Provider(import.meta.env.VITE_APP_CHECK_SITE_KEY),
    isTokenAutoRefreshEnabled: true,
  })
}

if (useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
}
