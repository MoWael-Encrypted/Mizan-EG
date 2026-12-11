# Mizan (ميزان)

Mizan is a bilingual real-estate valuation workspace for Egyptian valuation committees. This workspace is being implemented in the phases defined in the product requirements; Phases 0 (setup) and 1 (core valuation) are available.

## Phase 0 included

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
firebase deploy --only hosting,firestore --project production
```

The deployment command has not been run: Phases 2–5 are incomplete, and production auth claims/accounts, App Check enforcement, MFA, and server-side login throttling still need setup.
