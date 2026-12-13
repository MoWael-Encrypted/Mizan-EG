# Mizan (ميزان)

Mizan is a bilingual real-estate valuation workspace for Egyptian valuation committees. This workspace is being implemented in the phases defined in the product requirements; Phases 0 (setup) and 1 (core valuation) are available.

## Existing foundation

- React, TypeScript, Vite, Tailwind CSS, and React Router.
- Arabic-first/English UI with a persisted language choice and RTL/LTR switching.
- Firebase Authentication and Firestore emulator configuration.
- Custom-claim role checks and role-specific navigation for officer, expert, and admin.
- Firestore rules that deny by default, protect role claims, and restrict verification lookups.
- Emulator-only demo accounts and 600 deterministic synthetic listings across two areas and 12 months.
- Login attempt lockout, idle-session sign-out, first-login disclaimer acceptance, and focused unit/rules tests.
- Property entry with map-based location pinning and type-aware fields.
- The pure valuation engine in `src/engine/`, including comparables, outlier filtering, confidence/reliability scores, weighted ranges, and an explainable waterfall.
- Firestore-backed draft valuations with a comparable list, source dates, and a printable-ready result view.

The login lockout is currently a browser-side demo safeguard; server-enforced throttling, MFA, App Check enforcement, and committee approval workflows are required before production use. Phases 2–5 remain to be implemented.

The login lockout is currently a browser-side demo safeguard. Production use still requires approved accounts, App Check configuration, MFA review, and operational governance.

## Local setup

Requirements: Node.js 22.18+ and Java 11+ (Firebase Emulator Suite).

```powershell
npm install
npm run emulators:seed
```

`emulators:seed` starts the Auth and Firestore emulators, creates the demo users and data, then stops the emulators. Start the emulators and Vite in separate terminals:

```powershell
npm run emulators
```

```powershell
npm run dev
```

Use one of these accounts on the sign-in page:

| Role | Email |
| --- | --- |
| Officer | `demo.officer@example.com` |
| Expert | `demo.expert@example.com` |
| Administrator | `demo.admin@example.com` |

The local-only password is `MizanDemo!2026`. Change it with `VITE_DEMO_PASSWORD` before seeding if needed. Demo credentials are not shown in production builds.

## Validation

```powershell
npm test
npm run test:rules
npm run lint
npm run build
```

## Firebase deployment

The supplied Firebase web-app configuration is stored in the ignored `.env.production.local`; it is public client configuration, not an admin credential. Never add service-account credentials to the client or repository. The Firebase CLI production alias points to `mizan-eg`. After signing in with the Firebase CLI and provisioning production accounts/claims:

```powershell
npm run build
firebase deploy --only hosting --project production
```

The main Firebase project stays on Spark. Do not deploy Functions, Storage, or phone authentication to `mizan-eg`. The API runs locally with the Admin SDK (`npm run api:serve`) unless a separately approved external hosting arrangement is used.

## Environment and emulator switch

Copy `.env.example` to an uncommitted `.env.local`. The application uses the real `mizan-eg` project by default. Set `VITE_USE_EMULATOR=true` for emulator tests and seed experiments. The old plural `VITE_USE_EMULATORS` name is deprecated and is no longer read.

## App Check setup

App Check must remain enforced; do not disable it to make localhost work.

1. In Firebase Console, open **App Check**, select the `mizan-eg` web app, and register the production reCAPTCHA provider/site key.
2. Add that site key as `VITE_APP_CHECK_SITE_KEY` in the uncommitted local/production environment file.
3. For localhost, run the app with `VITE_APP_CHECK_DEBUG_TOKEN=true` once. Firebase logs a debug token in the browser console.
4. Copy that token into Firebase Console -> App Check -> the web app -> **Manage debug tokens**.
5. Replace the local value with the registered token in `VITE_APP_CHECK_DEBUG_TOKEN` and restart Vite. The localhost debug provider remains enabled; hosted builds use the production provider.
6. Add the hosted domain as an authorized Auth domain and verify App Check enforcement before the demo.

The deployment command has not been run: Phases 2–5 are incomplete, and production auth claims/accounts, App Check enforcement, MFA, and server-side login throttling still need setup.
