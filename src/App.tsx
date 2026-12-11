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
const PriceMapPage = lazy(() =>
  import('./components/PriceMapPage').then((module) => ({
    default: module.PriceMapPage,
  })),
)
const MarketDataPage = lazy(() =>
  import('./components/MarketDataPage').then((module) => ({
    default: module.MarketDataPage,
  })),
)
const ReviewQueuePage = lazy(() =>
  import('./components/ReviewQueuePage').then((module) => ({
    default: module.ReviewQueuePage,
  })),
)
const PropertyRecordPage = lazy(() =>
  import('./components/PropertyRecordPage').then((module) => ({
    default: module.PropertyRecordPage,
  })),
)
const MethodologyPage = lazy(() =>
  import('./components/MethodologyPage').then((module) => ({
    default: module.MethodologyPage,
  })),
)
const ImportPage = lazy(() =>
  import('./components/ImportPage').then((module) => ({
    default: module.ImportPage,
  })),
)
const AuditCheckPage = lazy(() =>
  import('./components/AuditCheckPage').then((module) => ({
    default: module.AuditCheckPage,
  })),
)
const StateAssetsPage = lazy(() =>
  import('./components/StateAssetsPage').then((module) => ({
    default: module.StateAssetsPage,
  })),
)
const DataGapsPage = lazy(() =>
  import('./components/DataGapsPage').then((module) => ({
    default: module.DataGapsPage,
  })),
)
const EvaluationPage = lazy(() =>
  import('./components/EvaluationPage').then((module) => ({
    default: module.EvaluationPage,
  })),
)
const AdminPage = lazy(() =>
  import('./components/AdminPage').then((module) => ({
    default: module.AdminPage,
  })),
)
const InspectPage = lazy(() =>
  import('./components/InspectPage').then((module) => ({
    default: module.InspectPage,
  })),
)
const AskMarketPage = lazy(() =>
  import('./components/AskMarketPage').then((module) => ({
    default: module.AskMarketPage,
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
    { path: '/inspect', labelKey: 'nav.inspect' },
    { path: '/map', labelKey: 'nav.map' },
    { path: '/market-data', labelKey: 'nav.marketData' },
    { path: '/ask', labelKey: 'nav.ask' },
    { path: '/audit-check', labelKey: 'nav.auditCheck' },
    { path: '/assets', labelKey: 'nav.assets' },
    { path: '/gaps', labelKey: 'nav.gaps' },
    { path: '/import', labelKey: 'nav.import' },
    { path: '/methodology', labelKey: 'nav.methodology' },
  ],
  expert: [
    { path: '/', labelKey: 'nav.dashboard' },
    { path: '/review', labelKey: 'nav.review' },
    { path: '/map', labelKey: 'nav.map' },
    { path: '/market-data', labelKey: 'nav.marketData' },
    { path: '/ask', labelKey: 'nav.ask' },
    { path: '/audit-check', labelKey: 'nav.auditCheck' },
    { path: '/assets', labelKey: 'nav.assets' },
    { path: '/gaps', labelKey: 'nav.gaps' },
    { path: '/evaluation', labelKey: 'nav.evaluation' },
    { path: '/methodology', labelKey: 'nav.methodology' },
  ],
  admin: [
    { path: '/', labelKey: 'nav.dashboard' },
    { path: '/admin', labelKey: 'nav.admin' },
    { path: '/map', labelKey: 'nav.map' },
    { path: '/market-data', labelKey: 'nav.marketData' },
    { path: '/ask', labelKey: 'nav.ask' },
    { path: '/gaps', labelKey: 'nav.gaps' },
    { path: '/evaluation', labelKey: 'nav.evaluation' },
    { path: '/import', labelKey: 'nav.import' },
    { path: '/methodology', labelKey: 'nav.methodology' },
  ],
} satisfies Record<'officer' | 'expert' | 'admin', NavigationItem[]>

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
  const navigation = navigationByRole[session?.role ?? 'officer']
  const primaryPaths = new Set(['/', '/valuation/new', '/review', '/inspect', '/map', '/market-data', '/admin'])
  const primaryNavigation = navigation.filter((item) => primaryPaths.has(item.path))
  const extraNavigation = navigation.filter((item) => !primaryPaths.has(item.path))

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
          {primaryNavigation.slice(0, 4).map((item) => (
            <NavLink
              key={item.path}
              className="nav-link"
              to={item.path}
              end={item.path === '/'}
            >
              {t(item.labelKey)}
            </NavLink>
          ))}
          {extraNavigation.length > 0 && (
            <details className="nav-more">
              <summary>{t('nav.more')}</summary>
              <div className="nav-more-menu">
                {primaryNavigation.slice(4).concat(extraNavigation).map((item) => (
                  <NavLink
                    key={item.path}
                    className={({ isActive }) => `nav-more-link${isActive ? ' is-active' : ''}`}
                    to={item.path}
                    end={item.path === '/'}
                  >
                    {t(item.labelKey)}
                  </NavLink>
                ))}
              </div>
            </details>
          )}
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

import { listValuations, loadVerificationRecord, type ValuationSummaryItem, type VerificationSummary } from './services/committee'

function DashboardPage() {
  const { t, i18n } = useTranslation()
  const { session } = useAuth()
  const [recentValuations, setRecentValuations] = useState<ValuationSummaryItem[]>([])
  const [loadingList, setLoadingList] = useState(true)
  const language = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'
  const locale = language === 'en' ? 'en-EG' : 'ar-EG'

  useEffect(() => {
    if (!session || session.role === 'admin') {
      setLoadingList(false)
      return
    }
    let active = true
    setLoadingList(true)
    void listValuations({
      entity: session.entity,
      role: session.role,
      uid: session.user.uid,
      max: 20,
    })
      .then((items) => {
        if (active) setRecentValuations(items)
      })
      .catch(() => {
        if (active) setRecentValuations([])
      })
      .finally(() => {
        if (active) setLoadingList(false)
      })
    return () => {
      active = false
    }
  }, [session])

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

  const pendingCount = recentValuations.filter((item) => item.status === 'in_review').length
  const approvedCount = recentValuations.filter((item) => item.status === 'approved').length
  const currencyFormatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'EGP',
    maximumFractionDigits: 0,
  })

  return (
    <div className="page-stack">
      {isUsingEmulators && <span className="data-badge">{t('dashboard.dataLabel')}</span>}
      <section className="welcome-panel">
        <div className="welcome-copy">
          <p className="eyebrow">{t('dashboard.welcome')}</p>
          <h1>{t(titleKey)}</h1>
          <p>{session.role === 'admin' ? t('dashboard.adminDescription') : t(emptyKey)}</p>
          <div className="action-row">
            <NavLink className="button button-primary" to={actions.path}>
              {t(actions.label)}
              <span aria-hidden="true">{i18n.resolvedLanguage?.startsWith('en') ? '→' : '←'}</span>
            </NavLink>
            {session.role === 'officer' && (
              <NavLink className="button button-secondary" to="/valuation/new?sample=1">
                {t('dashboard.trySample')}
              </NavLink>
            )}
          </div>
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

      {session.role !== 'admin' && (
        <div className="dashboard-stats-grid">
          <NavLink className="result-stat-card dashboard-stat-link" to="/valuation/new">
            <span>{t('dashboard.statValuations')}</span>
            <strong>{recentValuations.length}</strong>
          </NavLink>
          <NavLink className="result-stat-card dashboard-stat-link" to="/review">
            <span>{t('dashboard.statPending')}</span>
            <strong>{pendingCount}</strong>
          </NavLink>
          <NavLink className="result-stat-card dashboard-stat-link" to="/market-data">
            <span>{t('status.approved')}</span>
            <strong>{approvedCount}</strong>
          </NavLink>
        </div>
      )}

      {loadingList ? (
        <section className="content-card">
          <p className="muted-copy">{t('common.loading')}</p>
        </section>
      ) : recentValuations.length === 0 ? (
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
      ) : (
        <section className="content-card">
          <h2>{t('dashboard.recentValuations')}</h2>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('property.type')}</th>
                  <th scope="col">{t('property.area')}</th>
                  <th scope="col">{t('valuation.marketValue')}</th>
                  <th scope="col">{t('committee.status')}</th>
                  <th scope="col">{t('committee.createdAt')}</th>
                  <th scope="col">{t('committee.action')}</th>
                </tr>
              </thead>
              <tbody>
                {recentValuations.map((item) => (
                  <tr key={item.id}>
                    <td>{t(`propertyType.${item.propertyType}`)}</td>
                    <td>{item.area}</td>
                    <td>
                      {item.marketValueAmount !== null
                        ? currencyFormatter.format(item.marketValueAmount)
                        : t('valuation.insufficient')}
                    </td>
                    <td>
                      <span className={`status-badge status-badge--${item.status}`}>
                        {t(`status.${item.status}`)}
                      </span>
                    </td>
                    <td>
                      {item.createdAt
                        ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
                            item.createdAt,
                          )
                        : '—'}
                    </td>
                    <td>
                      <NavLink className="button button-secondary button-small" to={`/valuation/${item.id}`}>
                        {t('committee.openValuation')}
                      </NavLink>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}

function VerifyPage() {
  const { token } = useParams()
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'
  const locale = language === 'en' ? 'en-EG' : 'ar-EG'

  const [record, setRecord] = useState<VerificationSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  useEffect(() => {
    if (!token) {
      setNotFound(true)
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    setNotFound(false)
    void loadVerificationRecord(token)
      .then((result) => {
        if (!active) return
        if (!result) setNotFound(true)
        else setRecord(result)
      })
      .catch(() => {
        if (active) setNotFound(true)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [token])

  const currencyFormatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'EGP',
    maximumFractionDigits: 0,
  })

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
        {loading ? (
          <p>{t('common.loading')}</p>
        ) : notFound || !record ? (
          <>
            <h1>{t('verify.notFoundTitle')}</h1>
            <p>{t('verify.notFoundBody')}</p>
          </>
        ) : (
          <>
            <h1>{t(`status.${record.status}`, { defaultValue: record.status })}</h1>
            <dl className="result-facts verify-facts">
              <div>
                <dt>{t('committee.status')}</dt>
                <dd>{t(`status.${record.status}`, { defaultValue: record.status })}</dd>
              </div>
              <div>
                <dt>{t('report.approvedDate')}</dt>
                <dd>
                  {record.date
                    ? new Intl.DateTimeFormat(locale, {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      }).format(record.date)
                    : '—'}
                </dd>
              </div>
              <div>
                <dt>{t('verify.approvedValue')}</dt>
                <dd>{currencyFormatter.format(record.value)}</dd>
              </div>
            </dl>
          </>
        )}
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
              element={<Suspense fallback={<LoadingPage />}><ImportPage /></Suspense>}
            />
            <Route
              path="/review"
              element={<Suspense fallback={<LoadingPage />}><ReviewQueuePage /></Suspense>}
            />
            <Route
              path="/map"
              element={<Suspense fallback={<LoadingPage />}><PriceMapPage /></Suspense>}
            />
            <Route
              path="/market-data"
              element={<Suspense fallback={<LoadingPage />}><MarketDataPage /></Suspense>}
            />
            <Route
              path="/properties/:id"
              element={<Suspense fallback={<LoadingPage />}><PropertyRecordPage /></Suspense>}
            />
            <Route
              path="/methodology"
              element={<Suspense fallback={<LoadingPage />}><MethodologyPage /></Suspense>}
            />
            <Route
              path="/audit-check"
              element={<Suspense fallback={<LoadingPage />}><AuditCheckPage /></Suspense>}
            />
            <Route
              path="/assets"
              element={<Suspense fallback={<LoadingPage />}><StateAssetsPage /></Suspense>}
            />
            <Route
              path="/gaps"
              element={<Suspense fallback={<LoadingPage />}><DataGapsPage /></Suspense>}
            />
            <Route
              path="/evaluation"
              element={<Suspense fallback={<LoadingPage />}><EvaluationPage /></Suspense>}
            />
            <Route
              path="/admin"
              element={<Suspense fallback={<LoadingPage />}><AdminPage /></Suspense>}
            />
            <Route
              path="/inspect"
              element={<Suspense fallback={<LoadingPage />}><InspectPage /></Suspense>}
            />
            <Route
              path="/ask"
              element={<Suspense fallback={<LoadingPage />}><AskMarketPage /></Suspense>}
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
