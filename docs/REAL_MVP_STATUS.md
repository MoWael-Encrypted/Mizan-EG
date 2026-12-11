# Mizan real-MVP status

Updated: 2026-12-11

## Why the imported data is not visible yet

The CSV was not populated into Firebase. The import command stopped before any write because this machine has no Firebase Admin Application Default Credentials:

`Could not load the default credentials. NO_ADC_FOUND`

The local app now points at the live `mizan-eg` Firebase project, but the browser only shows the login screen until a real Firebase Auth user is provisioned and signs in.

Even after the database import, the current UI does not have a general property catalogue. The valuation flow reads nearby documents from `listings`; the map reads derived `zones`, `zoneStats`, and `buildingStats` documents.

## Done

- Removed demo login shortcuts from the application UI.
- Removed simulated source adapters and demo adapter fixtures from the import flow.
- Added CSV mapping for the supplied 59-row real-estate file.
- Preserved source, URL, compound, finishing, floor, bathrooms, payment-method, and price-per-square-metre metadata.
- Added district-level fallback coordinates because the CSV has no latitude/longitude columns.
- Added `npm run seed:properties` to import idempotent `listings` documents and remove synthetic market documents.
- Added a protected `/market-data` page with searchable imported-property records and source URLs.
- Added a single `npm run verify` command for lint, production build, and the full test suite.
- Verified the S5 `/v1` API handler locally with API-key, validation, rate-limit, valuation, and zone-price tests.
- Made local development boot against live Firebase through `.env.development.local`.
- Verified production build and test suite: build passes and 35 tests pass.

## Remaining before a real MVP

### P0 — make the data usable

1. Provide a Firebase service-account JSON or configure Google Application Default Credentials.
2. Run:

   ```bash
   npm run seed:properties -- --csv "C:\Users\wmost\Downloads\real estate.csv" --project mizan-eg --service-account path\to\service-account.json
   ```

3. Ensure `config/coefficients` exists in Firestore. The valuation page currently fails if this document is missing.
4. Generate production `buildingStats` and `zoneStats` from the imported listings.
5. Create at least one real Firebase Auth user, assign its role/entity claims, and accept the disclaimer.
6. Populate Firebase, then verify the market-data page against the imported records and source URLs.

### P1 — make valuations trustworthy

- Replace city-centroid fallback coordinates with licensed/geocoded district or compound coordinates.
- Store an explicit `observedAt` date from the source instead of import time when available.
- Keep `payment_method` as a separate raw field; do not treat unknown installment terms as cash in a regulated valuation workflow.
- Add source refresh dates, stale-data warnings, deduplication, and a review/approval workflow for imported listings.
- Validate that every listing has a traceable source URL and terms/licensing status.

### P1 — production operations and security

- Configure Firebase App Check with a real site key.
- Provision production roles through a controlled admin process; never use demo credentials.
- Deploy Firestore rules and indexes, then run rules tests against the production-shaped schema.
- Add monitoring for failed imports, missing coefficients, empty comparable results, and rejected listings.
- Add end-to-end tests covering login, import, comparable retrieval, valuation creation, and review approval.
- Deploy the tested `/v1` API Cloud Function on Firebase Blaze and configure production API keys; local tests alone do not make the external API live.

## Definition of done for the first real MVP

A real officer can sign in, import or view the 59 source-backed listings, select a property location, receive a valuation backed by nearby comparable listings, inspect the comparable records and source URLs, save the draft valuation, and hand it to an expert for review. The system must show when data is approximate, stale, or insufficient instead of presenting a precise-looking number without evidence.
