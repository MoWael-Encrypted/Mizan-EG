# Mizan PRD reconciliation gap analysis

Updated: 2026-12-13  
Scope: read-only inspection for STEP 0. No application code or data was changed.

## Status vocabulary

- **done**: the requirement is implemented and aligned with the governing addendum.
- **partial**: meaningful implementation exists, but acceptance, coverage, or documentation is incomplete.
- **missing**: no material implementation was found.
- **conflict**: existing code or configuration contradicts the governing requirement and must be changed.

## Existing implementation snapshot

The repository already contains a React/Vite app, bilingual i18n, Firebase Auth/Firestore rules, a pure valuation engine, dual market/rental valuation, installment PV calculation, quality checks, zone/building statistics, a price map, evaluation helpers/pages, adapters, and a local API handler. The main unresolved architectural issue is that the repository still configures Firebase Functions and a Hosting function rewrite even though Addendum 3 requires the main `mizan-eg` project to remain Spark-only.

## Addendum 1: organizer Q&A alignment

| Item | Status | Evidence and gap |
|---|---|---|
| C1: delete the public price index / keep verification only | done | No public price-index route was found; `/verify/:token` is the only public route outside the session gate. Remove remaining PRD-only references to the deleted feature (handled in STEP 0). |
| C2: F12 is an offline-capable PWA; native app remains out of scope | partial | `src/services/offlineQueue.ts` and its test exist, but no service-worker/install manifest acceptance was found. |
| C3: rename build phases to S0-S5 | done | `PRD.md` uses Stages S0-S5; README still says “Phase 0/1” and “Phases 2-5” and should be updated in a later documentation pass. |
| C4: map and APIs are required Phase 2 deliverables | partial | Price-map UI and `/v1` handler/tests exist, but deployment still rewrites to a Firebase Function, conflicting with Addendum 3 local API mode. |
| C5: seed all six property types | partial | Six type enums and type-aware engine paths exist. Seed data is synthetic and covers the types, but the required 150 listings per type per area must be verified against the current seed counts. |
| C6: market and rental values have equal importance | done | `DualValuationCalculation`, independent engine paths, UI fields, API response, and one-sided insufficiency test exist. |
| C7: zones must not depend on administrative divisions | partial | Zone criteria and admin mapping fields are represented in the PRD/seed model, but current seeded regions and zone-editing workflow need verification that administrative boundaries never drive valuation; polygon editing UI is not complete. |

## Addendum 1: A1-A15

| Item | Status | Evidence and gap |
|---|---|---|
| A1: dual market/rental values | done | `src/engine/valuation.ts`, `src/engine/types.ts`, `src/services/valuation.ts`, and valuation tests implement both sides, annual/monthly rent, and independent insufficiency. |
| A2: zones, buildings, single units | partial | `buildingKey`, `buildingStats`, aggregation, map zoom behavior, and the three-record threshold exist. Zone polygon editing and full acceptance validation remain incomplete. |
| A3: methodology-based zones | partial | Criteria, weighted-median stats, admin fields, and methodology content exist. Admin polygon editing and a seeded street with two methodology-distinct zones are not demonstrated by tests. |
| A4: comparability gate/fallback/reasons | done | Mandatory type/usage/deal/building matching, radius/zone/similar-zone fallback, search level, reliability impact, and tests exist. Reason-code coverage is narrower than the full later AI weak-spot vocabulary. |
| A5: installment present value | done | `calculatePresentValue` and the two requested 24% annual-rate cases are covered in valuation tests; missing terms/rate are excluded. Config source/date confirmation remains a team TODO. |
| A6: attribute catalogue and coefficient policy | partial | Core factor keys, typed attributes, POI helpers, and configurable coefficients exist. Full source labels, all catalogue fields, calibration workflow, and “team to confirm” provenance are incomplete. |
| A7: six property profiles and seed | partial | Six types and profile-specific comparison units/fields exist. Required seed volume and complete profile acceptance across both areas are not proven. |
| A8: source policy | partial | Normalized records include `collectionMethod`, `sourceTermsChecked`, `isSynthetic`, source fields, and personal-data avoidance in import code. Per-source `docs/sources/<source>.md` files and production rejection coverage need completion. |
| A9: accuracy evaluation | partial | `scripts/evaluate.ts`, evaluation engine helpers, page, and tests report MdAPE/MAPE/coverage. Emulator/offline operational documentation and the full batch-upload/API path need verification. |
| A10: methodology/standards alignment | partial | `/methodology` exists and general report headings are present. The team still must read the cited standards and document only confirmed alignment; no unsupported clause claims are allowed. |
| A11: entities, use cases, no tax/citizen features | partial | Entity is carried in Auth/valuation rules and no tax calculation was found. Full entity-scoped UI/read testing and the verification sign-in decision remain open. |
| A12: integration adapters | partial | `src/adapters/` and CSV normalization exist. The four named mock adapters and documented synthetic schemas were removed/not found, so replacing each mock with CSV without engine changes is not yet demonstrated. |
| A13: offline PWA | partial | Offline draft queue exists, but service worker, installability, reconnect sync, GPS offline flow, and conflict acceptance are not complete. |
| A14: impact assessment | partial | `docs/impact.md` exists. It must be checked for every required KPI, explicit methods/assumptions, low/high scenarios, and no invented baseline. |
| A15: stages/cut line/deliverables | partial | Stage table, map, API, methodology, evaluation and impact references exist. Free-tier local API and no-Functions deployment constraints required by Addendum 3 were not reflected until this STEP 0 PRD update and are not yet reflected in the code/config. |

## Addendum 2: AI layer

| Section | Status | Evidence and gap |
|---|---|---|
| 1: shared `src/ai/` layer | partial | `src/services/ai.ts` calls Firebase AI and has basic Zod parsing/fallbacks. Missing the required `src/ai/` modules (`aiClient`, task schemas, versioned prompts, guards, tokens), structured response-schema calls, 20-second timeout/one retry contract, `aiRuns`, kill switches, entity limits, acceptance status, and `scripts/ai-eval.ts`. |
| 2: smart import | partial | Text ad extraction, personal-identifier stripping, photo assessment, and manual confirmation UI exist. PDF extraction, image/PDF unified schema/evidence, Arabic-aware cross-checking, spreadsheet sample-only mapping, saved `importTemplates`, and all fixtures are missing or incomplete. |
| 3: case explainer | missing | No facts-to-brief schema, weak-spot code detector, no-digit/token checker, deterministic template fallback, draft-reason provenance, or accepted-brief report flow was found. |
| 4: Ask the market | partial | A deterministic market-query parser and answer helpers/page exist, with an older optional AI translation path. The required typed `MarketQuery` schema, zone/district/governorate fuzzy resolver, hard query limits, code-only answer templates, 15 fixtures, and injection/ambiguity acceptance are incomplete. |
| 5: photo and voice | partial | Photo suggestion and manual confirmation exist, with no photo persistence. Voice capture/transcription, offline queue behavior, and the final optional acceptance flow are missing. |
| 6: experience layer | missing | No command bar, daily per-entity `insights`, AI-in-Mizan page, weak-spot queue triage, or admin AI acceptance-rate panel was found. |
| 8: AI build order | missing | The existing AI work is in `src/services/ai.ts`, not the prescribed staged `src/ai/` build order, and the free-tier call/cache constraints are not implemented. |

## Addendum 3: free-tier operating mode

| Section | Status | Evidence and gap |
|---|---|---|
| 0: Spark/no Functions/Storage/phone auth/local-first | partial | `firebase.json` no longer declares Functions or Storage, and the web app has no `firebase/functions` or `firebase/storage` imports. The legacy `functions/` source remains in the repository for possible separate-project use and must not be deployed to `mizan-eg`. Email/password auth exists; no phone auth code was found. |
| 1: never upgrade main project to Blaze | partial | Hosting-only deployment is now documented and configured, but the actual Firebase project plan and console App Check enforcement still require verification outside the repository. |
| 2: Spark limits and design consequences | partial | Bounded queries and `limit` usage exist in places, but no centralized read/write budget enforcement or verified 120-listings default was found. |
| 3: read budget/cache/emulator switch | partial | `VITE_USE_EMULATOR`, persistent Firestore cache, 24-hour memory/IndexedDB cell cache, a 120 candidate limit, one-query sale/rent loading, usage increments, and tests for list listeners/100 estimates now exist. Emulator read-count instrumentation and full end-to-end zero-read proof remain to be added. |
| 4: replace Functions with local API/stats scripts | partial | `firebase.json` no longer rewrites `/v1` to a Function; `scripts/api-server.ts` and `scripts/refresh-stats.ts` are local paths. `refresh:stats` now passes an emulator-only smoke run. The legacy `functions/` source remains and the API script still needs final operational verification. |
| 5: free-tier AI limits/cache/fallbacks | partial | Basic AI fallback and emulator disablement exist. Missing `config/ai.limits`, `aiUsage/{date}`, per-user/project counters, IndexedDB result cache, from-cache badge, daily insights cache, Ask-the-market template-only wording, and the required 429 retry/degrade behavior. |
| 6: free-service notes | partial | OSM/POI helpers and email/password auth exist. Offline seed-time POI execution, attribution/runbook, and the explicit “no phone auth” documentation are incomplete. |
| 7: acceptance checks | partial | Unit acceptance tests now prove 100 estimates stay below 30,000 and list services contain no `onSnapshot`; cell-cache tests prove a memory hit skips the loader; the refresh script passes on the emulator. Emulator Firestore read-count proof, Spark console confirmation, StrictMode duplicate-read verification, and App Check registration still require an environment-level test. |
| 8: local-run mode and hosted showcase | partial | `.env.example`, singular switch, Hosting-only deployment, and localhost debug-token instructions are updated. A real registered debug token, production site key, hosted domain, and live Hosting deployment still require operator setup. |

## Required Firestore collection, field, and Security Rules changes

### Collections and fields

| Area | Required change |
|---|---|
| `listings` | Preserve the existing normalized dictionary; verify/add `currency`, `rentPeriod`, `buildingType`, installment terms, `totalContractPrice`, `pvPrice`, `collectionMethod`, `sourceTermsChecked`, `isSynthetic`, `dedupKey`, `qualityFlags`, `buildingKey`, and optional `poiId`/enrichment fields. Never store advertiser/owner/tenant personal data. |
| `zones` | Ensure `criteria`, `polygon`, `adminGovernorate`, `adminDistrict`, `adminCode`; admin fields are integration-only and cannot drive boundaries. |
| `zoneStats` / `buildingStats` | Ensure weighted-median `method`, `count`, `usage`, `buildingType`, `deal`, `month`, freshness/stale fields; publish building stats only at three or more valid records. |
| `valuations` | Preserve entity scope and add independent market/rental result snapshots, reasons, search levels, scores, exclusions, waterfall, methodology/engine versions, and separate confirmed/AI suggestion fields. Approved documents must become immutable. |
| `aiRuns` | Add task/prompt version/model/status/input kind/hash/output/confirmed/by/entity/latency/time; store no raw files or personal data. |
| `aiUsage` | Add date, project count, per-user counts, configured limits, and manual-mode/quota state. |
| `usage` | Add date, estimated reads, valuation/import counts and update time; display admin-only budget status. |
| `insights` | Add date/entity, code-selected source IDs, generated text, generation time, and cache metadata; one set per entity/day. |
| `importTemplates` | Add source identity, confirmed allow-listed mappings/transforms, schema version, owner/entity, and timestamps. |
| `config` | Add `limits.listingsPerQuery` (120 default), `ai.enabled`, per-entity AI switch, `ai.model`, `ai.limits`, confirmed/source-dated installment rate and cap rates, coefficients, and stats freshness. |

### Security Rules

1. Keep deny-by-default and Custom Claims as the only role source; do not allow users to set `role` or `entity` claims through Firestore.
2. Keep market data and zone statistics readable to authenticated government roles, but require bounded client queries and avoid public listing access.
3. Enforce entity equality for `properties`, `valuations`, `aiRuns`, and entity-scoped `insights`; users may create/update only their own `aiRuns` and cannot forge `by` or `entity`.
4. Allow only `expert` to approve/override; approved valuations and all audit entries remain immutable.
5. Allow public `verifications/{token}` get-only access with exactly status/date/value, never list/write.
6. Make `usage`, `aiUsage`, `insights`, `importTemplates`, and operational config writes admin/local-service controlled; prevent arbitrary client counter increments and limit changes.
7. Enforce listing source policy (`sourceTermsChecked == true`), required-field validation, and no personal-data fields at write time where feasible; retain server/script validation for the full schema.
8. Add emulator rules tests for every new collection and for cross-entity reads/writes, forged AI confirmations, quota/counter tampering, and approved-document mutation.

## STEP 0 conclusion

The project has a strong valuation/data foundation, but it is not yet Addendum 3 compliant. The highest-risk conflicts are the deployable Functions path, the incorrect emulator environment switch, missing persistent/per-cell caching and usage counters, and the incomplete AI governance layer. These are documented for implementation in G1 and G5; no code migration or destructive data action was performed in STEP 0.
