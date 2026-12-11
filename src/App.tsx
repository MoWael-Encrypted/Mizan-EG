import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react'
import {
  BrowserRouter,
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom'
import { sendPasswordResetEmail } from 'firebase/auth'
import { useTranslation } from 'react-i18next'
import { AuthProvider } from './auth/AuthProvider'
import { useAuth } from './auth/context'
import { clearLoginFailures, getLockoutRemaining, recordFailedLogin } from './auth/lockout'
import { canAccessPath } from './auth/roles'
import { isUsingEmulators, auth } from './lib/firebase'
import i18n from './i18n'

const NewValuationPage = lazy(() =>
  import('./components/NewValuationPage').then((module) => ({
    default: module.NewValuationPage,
  })),
)
const ValuationPage = lazy(() =>
  import('./components/ValuationPage').then((module) => ({
    default: module.ValuationPage,
  })),
)

interface NavigationItem {
  path: string
  labelKey: string
}

const navigationByRole = {
  officer: [
    { path: '/', labelKey: 'nav.dashboard' },
    { path: '/valuation/new', labelKey: 'nav.newValuation' },
    { path: '/import', labelKey: 'nav.import' },
  ],
  expert: [
    { path: '/', labelKey: 'nav.dashboard' },
    { path: '/review', labelKey: 'nav.review' },
    { path: '/map', labelKey: 'nav.map' },
  ],
  admin: [
    { path: '/', labelKey: 'nav.dashboard' },
    { path: '/admin', labelKey: 'nav.admin' },
  ],
} satisfies Record<'officer' | 'expert' | 'admin', NavigationItem[]>

const demoAccounts = [
  { role: 'officer', email: 'demo.officer@example.com', labelKey: 'auth.demoOfficer' },
  { role: 'expert', email: 'demo.expert@example.com', labelKey: 'auth.demoExpert' },
  { role: 'admin', email: 'demo.admin@example.com', labelKey: 'auth.demoAdmin' },
] as const

const demoPassword = import.meta.env.VITE_DEMO_PASSWORD || 'MizanDemo!2026'
const showDemoAccounts =
  import.meta.env.DEV &&
  isUsingEmulators &&
  import.meta.env.VITE_DEMO_MODE !== 'false'

function LanguageDirection() {
  const { t, i18n: locale } = useTranslation()

  useEffect(() => {
    const language = locale.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'
    document.documentElement.lang = language
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr'
    document.title = t('brand.documentTitle')
  }, [locale.resolvedLanguage, t])

  return null
}

function LanguageSwitcher() {
  const { t, i18n: locale } = useTranslation()
  const currentLanguage = locale.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'

  return (
    <button
      className="language-switch"
      type="button"
      onClick={() => void locale.changeLanguage(currentLanguage === 'ar' ? 'en' : 'ar')}
      aria-label={t('language.switch')}
    >
      {currentLanguage === 'ar' ? t('language.english') : t('language.arabic')}
    </button>
  )
}

function LoadingPage() {
  const { t } = useTranslation()
  return (
    <main className="centered-page" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <p>{t('auth.loading')}</p>
    </main>
  )
}

const credentialErrorCodes = new Set([
  'auth/invalid-credential',
  'auth/wrong-password',
  'auth/user-not-found',
  'auth/invalid-email',
  'auth/user-disabled',
])

function getFirebaseErrorCode(error: unknown): string | null {
  if (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string') {
    return error.code
  }
  return null
}

function LoginPage() {
  const { t } = useTranslation()
  const { session, sessionError, signIn } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [resetSent, setResetSent] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (session) navigate('/', { replace: true })
  }, [session, navigate])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorKey(null)
    setResetSent(false)

    if (getLockoutRemaining(email) > 0) {
      setErrorKey('auth.locked')
      return
    }

    setSubmitting(true)
    try {
      await signIn(email.trim(), password)
      clearLoginFailures(email)
    } catch (error) {
      const errorCode = getFirebaseErrorCode(error)
      if (errorCode === 'auth/too-many-requests') {
        setErrorKey('auth.locked')
      } else if (errorCode === null || credentialErrorCodes.has(errorCode)) {
        const locked = recordFailedLogin(email)
        setErrorKey(locked ? 'auth.locked' : 'auth.error')
      } else {
        console.error('Firebase sign-in failed:', error)
        setErrorKey('common.error')
      }
    } finally {
      setSubmitting(false)
    }
  }

  async function handlePasswordReset() {
    setErrorKey(null)
    try {
      await sendPasswordResetEmail(auth, email.trim())
      setResetSent(true)
    } catch {
      setErrorKey('auth.error')
    }
  }

  return (
    <main className="login-page">
      <section className="login-aside">
        <div className="brand-lockup brand-lockup-large">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 42 42" role="presentation">
              <path d="M21 4 38 14v14L21 38 4 28V14L21 4Z" />
              <path d="m13 22 5 5 11-12" />
            </svg>
          </span>
          <div>
            <p className="brand-name">{t('brand.name')}</p>
            <p className="brand-tagline">{t('brand.tagline')}</p>
          </div>
        </div>
        <div className="login-aside-copy">
          <p className="eyebrow">{t('brand.tagline')}</p>
          <h1>{t('auth.title')}</h1>
          <p>{t('auth.subtitle')}</p>
          <div className="trust-note">
            <span className="trust-icon" aria-hidden="true">✓</span>
            <span>{t('onboarding.disclaimer')}</span>
          </div>
        </div>
        <span className="aside-orbit aside-orbit-one" aria-hidden="true" />
        <span className="aside-orbit aside-orbit-two" aria-hidden="true" />
      </section>

      <section className="login-panel">
        <div className="login-panel-top">
          <span className="panel-caption">{t('brand.name')}</span>
          <LanguageSwitcher />
        </div>
        <form className="login-form" onSubmit={(event) => void handleSubmit(event)}>
          <div>
            <h2>{t('auth.title')}</h2>
            <p className="muted-copy">{t('auth.subtitle')}</p>
          </div>

          {sessionError && <p className="alert alert-error">{t('auth.invalidSession')}</p>}
          {errorKey && <p className="alert alert-error" role="alert">{t(errorKey)}</p>}
          {resetSent && <p className="alert alert-success" role="status">{t('auth.resetSent')}</p>}

          <label className="field">
            <span>{t('auth.email')}</span>
            <input
              type="email"
              name="email"
              autoComplete="username"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              dir="ltr"
            />
          </label>

          <label className="field">
            <span>{t('auth.password')}</span>
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              dir="ltr"
            />
          </label>

          <button className="text-button forgot-button" type="button" onClick={() => void handlePasswordReset()}>
            {t('auth.forgot')}
          </button>
          <button className="button button-primary login-submit" type="submit" disabled={submitting}>
            {submitting ? t('common.loading') : t('auth.submit')}
            <span aria-hidden="true">{i18n.resolvedLanguage?.startsWith('en') ? '→' : '←'}</span>
          </button>
        </form>

        {showDemoAccounts && (
          <section className="demo-card" aria-label={t('auth.demoTitle')}>
            <div className="demo-card-heading">
              <span className="demo-indicator" aria-hidden="true" />
              <h3>{t('auth.demoTitle')}</h3>
            </div>
            <p>{t('auth.demoHint')}</p>
            <div className="demo-account-list">
              {demoAccounts.map((account) => (
                <button
                  type="button"
                  className="demo-account"
                  key={account.email}
                  onClick={() => {
                    setEmail(account.email)
                    setPassword(demoPassword)
                    setErrorKey(null)
                  }}
                >
                  <span>{t(account.labelKey)}</span>
                  <span className="demo-email" dir="ltr">{account.email}</span>
                </button>
              ))}
            </div>
            <p className="demo-password">
              {t('auth.demoPassword')}: <span dir="ltr">{demoPassword}</span>
            </p>
          </section>
        )}
      </section>
    </main>
  )
}

function DisclaimerGate() {
  const { t } = useTranslation()
  const { acceptDisclaimer } = useAuth()
  const [accepted, setAccepted] = useState(false)
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleContinue() {
    if (!accepted) {
      setErrorKey('onboarding.required')
      return
    }
    setSaving(true)
    setErrorKey(null)
    try {
      await acceptDisclaimer()
    } catch {
      setErrorKey('onboarding.saveError')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="centered-page">
      <section className="disclaimer-card">
        <span className="disclaimer-icon" aria-hidden="true">i</span>
        <p className="eyebrow">{t('brand.name')}</p>
        <h1>{t('onboarding.title')}</h1>
        <p className="disclaimer-copy">{t('onboarding.disclaimer')}</p>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={accepted}
            onChange={(event) => setAccepted(event.target.checked)}
          />
          <span>{t('onboarding.disclaimer')}</span>
        </label>
        {errorKey && <p className="alert alert-error" role="alert">{t(errorKey)}</p>}
        <button className="button button-primary" type="button" onClick={() => void handleContinue()} disabled={saving}>
          {saving ? t('common.loading') : t('onboarding.accept')}
        </button>
      </section>
    </main>
  )
}

function RequireSession() {
  const { session, loading, sessionError, signOut } = useAuth()
  const location = useLocation()
  const { t } = useTranslation()

  if (loading) return <LoadingPage />
  if (sessionError) {
    return (
      <main className="centered-page">
        <p className="alert alert-error">{t('auth.invalidSession')}</p>
        <button className="button button-primary" type="button" onClick={() => void signOut()}>
          {t('nav.logout')}
        </button>
      </main>
    )
  }
  if (!session) return <Navigate to="/login" replace state={{ from: location }} />
  if (!session.disclaimerAccepted) return <DisclaimerGate />
  return <Outlet />
}

function WorkspaceLayout() {
  const { session, signOut } = useAuth()
  const { t } = useTranslation()
  const location = useLocation()
  const navigate = useNavigate()
  const [signOutError, setSignOutError] = useState(false)

  if (!session) return <Navigate to="/login" replace />
  if (!canAccessPath(session.role, location.pathname)) {
    return <Navigate to="/" replace />
  }

  async function handleSignOut() {
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch {
      setSignOutError(true)
    }
  }

  return (
    <div className="workspace">
      <header className="topbar">
        <NavLink className="brand-lockup" to="/" aria-label={t('brand.name')}>
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 42 42" role="presentation">
              <path d="M21 4 38 14v14L21 38 4 28V14L21 4Z" />
              <path d="m13 22 5 5 11-12" />
            </svg>
          </span>
          <span>
            <span className="brand-name">{t('brand.name')}</span>
            <span className="brand-tagline">{t('brand.tagline')}</span>
          </span>
        </NavLink>
        <nav className="primary-nav" aria-label={t('nav.dashboard')}>
          {navigationByRole[session.role].map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}
            >
              {t(item.labelKey)}
            </NavLink>
          ))}
        </nav>
        <div className="account-controls">
          <LanguageSwitcher />
          <div className="account-chip">
            <span className="avatar">{session.name.slice(0, 1)}</span>
            <span className="account-copy">
              <span className="account-name">{session.name}</span>
              <span className="account-role">{t(`role.${session.role}`)}</span>
            </span>
          </div>
          <button className="icon-button signout-button" type="button" onClick={() => void handleSignOut()} aria-label={t('nav.logout')}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M10 17l5-5-5-5M15 12H3m9-7h6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-6" />
            </svg>
          </button>
        </div>
      </header>
      <main className="main-content">
        {signOutError && <p className="alert alert-error" role="alert">{t('common.signOutError')}</p>}
        <Outlet />
        <footer className="site-footer">
          <span>{t('brand.name')}</span>
          <span>{t('onboarding.disclaimer')}</span>
        </footer>
      </main>
    </div>
  )
}

function DashboardPage() {
  const { t } = useTranslation()
  const { session } = useAuth()
  if (!session) return null

  const titleKey = {
    officer: 'dashboard.officerTitle',
    expert: 'dashboard.expertTitle',
    admin: 'dashboard.adminTitle',
  }[session.role]
  const actions = {
    officer: { path: '/valuation/new', label: 'dashboard.newValuation' },
    expert: { path: '/review', label: 'dashboard.openReview' },
    admin: { path: '/admin', label: 'dashboard.openAdmin' },
  }[session.role]
  const emptyKey = {
    officer: 'dashboard.empty',
    expert: 'dashboard.reviewEmpty',
    admin: 'dashboard.adminDescription',
  }[session.role]

  return (
    <div className="page-stack">
      {isUsingEmulators && <span className="data-badge">{t('dashboard.dataLabel')}</span>}
      <section className="welcome-panel">
        <div className="welcome-copy">
          <p className="eyebrow">{t('dashboard.welcome')}</p>
          <h1>{t(titleKey)}</h1>
          <p>{session.role === 'admin' ? t('dashboard.adminDescription') : t(emptyKey)}</p>
          {session.role !== 'admin' && (
            <NavLink className="button button-primary" to={actions.path}>
              {t(actions.label)}
              <span aria-hidden="true">{i18n.resolvedLanguage?.startsWith('en') ? '→' : '←'}</span>
            </NavLink>
          )}
          {session.role === 'admin' && (
            <NavLink className="button button-primary" to={actions.path}>
              {t(actions.label)}
              <span aria-hidden="true">{i18n.resolvedLanguage?.startsWith('en') ? '→' : '←'}</span>
            </NavLink>
          )}
        </div>
        <div className="welcome-illustration" aria-hidden="true">
          <div className="illustration-grid" />
          <div className="illustration-card">
            <span className="illustration-line illustration-line-short" />
            <span className="illustration-value" />
            <span className="illustration-line" />
            <span className="illustration-line illustration-line-medium" />
            <span className="illustration-chart">
              <i /><i /><i /><i /><i /><i /><i />
            </span>
          </div>
          <span className="illustration-pin"><span /></span>
        </div>
      </section>
      <section className="empty-panel">
        <span className="empty-icon" aria-hidden="true">
          <svg viewBox="0 0 48 48">
            <path d="M9 39V19l15-10 15 10v20M17 39V27h14v12M6 39h36" />
            <path d="M19 19h.01M29 19h.01" />
          </svg>
        </span>
        <div>
          <h2>{t(emptyKey)}</h2>
          <p>{t('dashboard.dataLabel')}</p>
        </div>
      </section>
    </div>
  )
}

function PlaceholderPage({ titleKey, descriptionKey }: { titleKey: string; descriptionKey: string }) {
  const { t } = useTranslation()
  return (
    <section className="content-card">
      <p className="eyebrow">{t('brand.name')}</p>
      <h1>{t(titleKey)}</h1>
      <p className="muted-copy">{t(descriptionKey)}</p>
      <div className="phase-note">
        <span className="phase-note-icon" aria-hidden="true">↗</span>
        <p>{t('screen.comingNext')}</p>
      </div>
      <p className="trust-note content-notice">
        <span className="trust-icon" aria-hidden="true">✓</span>
        <span>{t('onboarding.disclaimer')}</span>
      </p>
    </section>
  )
}

function VerifyPage() {
  const { token } = useParams()
  const { t } = useTranslation()

  return (
    <main className="verify-page">
      <header className="verify-header">
        <div className="brand-lockup">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 42 42" role="presentation">
              <path d="M21 4 38 14v14L21 38 4 28V14L21 4Z" />
              <path d="m13 22 5 5 11-12" />
            </svg>
          </span>
          <span className="brand-name">{t('brand.name')}</span>
        </div>
        <LanguageSwitcher />
      </header>
      <section className="verify-card">
        <span className="verify-check" aria-hidden="true">✓</span>
        <p className="eyebrow">{t('screen.verifyTitle')}</p>
        <h1>{t('screen.verifyDescription')}</h1>
        <p>{t('screen.verifyPending')}</p>
        {token && <span className="verification-token" dir="ltr">{token}</span>}
        <p className="trust-note content-notice">{t('onboarding.disclaimer')}</p>
      </section>
    </main>
  )
}

function NotFoundPage() {
  const { t } = useTranslation()
  return (
    <section className="content-card">
      <h1>{t('screen.notFound')}</h1>
      <NavLink className="button button-primary" to="/">{t('screen.backHome')}</NavLink>
    </section>
  )
}

function RoutedApp() {
  return (
    <BrowserRouter>
      <LanguageDirection />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/verify/:token" element={<VerifyPage />} />
        <Route element={<RequireSession />}>
          <Route element={<WorkspaceLayout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route
              path="/valuation/new"
              element={<Suspense fallback={<LoadingPage />}><NewValuationPage /></Suspense>}
            />
            <Route
              path="/valuation/:id"
              element={<Suspense fallback={<LoadingPage />}><ValuationPage /></Suspense>}
            />
            <Route
              path="/import"
              element={<PlaceholderPage titleKey="screen.importTitle" descriptionKey="screen.importDescription" />}
            />
            <Route
              path="/review"
              element={<PlaceholderPage titleKey="screen.reviewTitle" descriptionKey="screen.reviewDescription" />}
            />
            <Route
              path="/map"
              element={<PlaceholderPage titleKey="screen.mapTitle" descriptionKey="screen.mapDescription" />}
            />
            <Route
              path="/admin"
              element={<PlaceholderPage titleKey="screen.adminTitle" descriptionKey="screen.adminDescription" />}
            />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <RoutedApp />
    </AuthProvider>
  )
}
