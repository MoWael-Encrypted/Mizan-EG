# PRD: Mizan (ميزان), Smart Real Estate Valuation Platform
Hackathon track RE-01: Real Estate Valuation and Price Analysis (Egypt)

## 0. Instructions for the coding agent
- Build **one stage at a time** (section 9). A stage is done only when its acceptance criteria pass, `npm run build` succeeds and tests pass. These build stages are named **Stages S0-S5**; Competition Phase 1 and Phase 2 are separate deliverables described in section 14.
- The UI is **bilingual: Arabic (primary, default) and English**, using `react-i18next`. A language switcher is on every screen, including login and verify, and the choice is remembered. Switching sets `lang` and `dir` (`ar` = RTL, `en` = LTR) without reload.
- No hardcoded UI text. Strings live in `src/i18n/ar.json` and `src/i18n/en.json` with identical keys (add a test for this). Use CSS logical properties (`ms-`, `me-`, `start`, `end`) so both directions work.
- Code, identifiers and comments are in English.
- TypeScript `strict`. No `any`.
- All valuation logic lives in pure functions in `src/engine/`, with unit tests.
- Never invent market data in UI code. Demo data comes only from the seed script, is labelled "بيانات تجريبية" / "Demo data", and is never presented as evidence of real-world accuracy.
- The platform **assists** valuation committees. It never replaces approved human valuation. Show this notice on every result and report.

## 1. Problem and goal
Government entities value property with different tools and manual processes. There is no unified system that links property, geographic and market data. Goal: one platform for government entities that gives explainable market and rental values, comparables, a price map and a committee review workflow. It supports review and appeals, asset disposal and leasing, price-map updates, and consistency checks; it does not calculate tax.

Target entities named by the organizers are the Real Estate Tax Authority (مصلحة الضرائب العقارية), Egyptian Tax Authority (مصلحة الضرائب المصرية), authority managing and disposing of recovered and seized funds (جهاز إدارة والتصرف في الأموال المستردة والمتحفظ عليها), and General Authority for Government Services (الهيئة العامة للخدمات الحكومية). Additional government entities may be added.

## 2. Users
| Role | Can do |
|---|---|
| `officer` (موظف) | Enter properties, run valuations, import data |
| `expert` (خبير / لجنة) | Review, exclude comparables, override with a reason, approve |
| `admin` | Manage users, zones, coefficients, data sources |
| public | Open `/verify/:token` only; see report status, date and value |

## 2.1 Glossary
- **Comparable (عقار مماثل):** a sale or rent record with the same type, usage and deal type, within the distance, area and time limits.
- **ppm2:** price divided by area.
- **Homogeneous zone (منطقة متجانسة):** a geographic area defined by urban level, planning pattern, use pattern, service/facility level and price similarity; its boundaries do not depend on administrative divisions. Statistics are separated by usage and building type.
- **Indicative value (قيمة استرشادية):** the engine output. It is not an official value.
- **Approved value (قيمة معتمدة):** the value after expert review and approval. Stored in `valuations` with its audit trail.
- **Factor:** an adjustment for one attribute (e.g. super-luxury finishing = +0.20).
- **insufficient_data:** the response when the engine returns no number.

## 2.2 Out of scope
- Online payments or fee collection
- Native mobile app (an offline-capable PWA is optional after Stage S2)
- Official valuation for tax or legal purposes
- Tax calculation
- Citizen- or property-owner-facing features; government users only
- Real integration with government systems (APIs are for demo and external testing only)
- Training an ML model (the engine is statistical in this version)
- Detailed auction analysis

## 2.3 Brief requirements mapping
| Competition requirement | Feature |
|---|---|
| Property data entry | F1 |
| Indicative valuation with factors, source, date and reliability | F2, F6 |
| Comparable properties with averages and ranges | F3 |
| Price map of homogeneous zones | F4, F11 |
| Continuous monitoring and data updates | F10, F18 |
| Arabic as the primary UI | Section 0, Stage S0 |
| APIs for integration | F17 |
| All property types | Section 4 (types), F1 |
| Market and rental values together | F2 calculates independent sale and rent estimates for every submission |
| Rent values | A1: annual and monthly rental values, with gross yield shown as indicative only |
| No citizen-facing price index | `/verify/:token` is the only public page |

## 3. Stack
- React + TypeScript + Vite, Tailwind CSS, React Router
- TanStack Query, React Hook Form + Zod
- React Leaflet + OpenStreetMap (keep attribution visible), `geofire-common` for geohash queries
- Recharts for charts
- Firebase: Hosting, Firestore, Authentication, **Firebase AI Logic with the Gemini Developer API provider** for AI features, with App Check. Model name comes from config.
- The main project `mizan-eg` remains on the Spark plan. Do not deploy Cloud Functions, Cloud Storage, or phone/SMS authentication to it.
- The external API runs as a local Node service by default (`npm run api`); a separate Blaze project or a free host/tunnel is an explicit, separately approved option only.
- Do not use Cloud Storage. Photos are sent to the model and not stored.
- Vitest, Firebase Emulator Suite
- No secret keys in client code.

## 3.1 Authentication and onboarding
**Accounts:** created by admin only. No public sign-up. Admin sets role and entity.

**Sign-in:** email and password. "Forgot password" link. Generic error on failure (never reveal which field is wrong). Account locks for 15 minutes after 5 failed attempts. Session expires after 30 minutes idle.

**Roles:** set as Firebase Custom Claims. Firestore `users` document holds profile only, never the role.

**MFA:** optional for `expert` and `admin`. Required before production use.

**First-login onboarding (3 steps, all skippable):**
1. Disclaimer acceptance: "This value is indicative and does not replace the approved valuation." Stored as `users/{uid}.disclaimerAcceptedAt`. The user cannot continue without accepting.
2. Short tour: where to enter a property, where the result appears, how to read confidence.
3. Sample property: the seed data opens with a button "Try a valuation on this sample property".

**Empty dashboard:** welcome message and a primary button "New valuation". Never a blank page.

**Demo accounts:** one per role (officer, expert, admin), credentials shown on the sign-in page in demo mode only. Placeholder values in this PRD: `demo.officer@example.com`, `demo.expert@example.com`, `demo.admin@example.com`.

**Copy:** all strings use i18n keys in both `ar.json` and `en.json`. Arabic and English copy for sign-in, errors, disclaimer, confidence labels and empty states is listed in Appendix A.

## 3.2 System design

### Architecture
```
Browser (React SPA, Arabic/English)
  |-- Firebase Hosting ............ static files
  |-- Firebase Auth .............. sign-in, Custom Claims (role, entity)
  |-- Firestore .................. listings, zones, zoneStats, buildingStats, poi, valuations, audit, config
  |-- Firebase AI Logic (Gemini Developer API) . optional extraction and explanation (App Check enforced)
  |-- OpenStreetMap tiles ........ map background

Local Node service (Stage S5, default)
  |-- REST API /v1/* (API key per entity, Admin SDK)
  |-- Local admin script: zoneStats/buildingStats refresh and stale-zone flags

Shared package: src/engine (pure TypeScript)
  |-- used by the browser (live preview)
  |-- used by the local API service and local admin scripts
  Same code, same unit tests. Engine version stored on every valuation.
```

### Key decisions
| Decision | Reason |
|---|---|
| Firestore, not PostgreSQL | Native to Firebase, no server to run, enough for the demo volume. Trade-off: no PostGIS, so geo queries use geohash |
| Engine in a shared package | One calculation for the UI and the API. Results match exactly |
| Engine runs in the browser for live preview | Committee changes (exclude comparable) update instantly with no network call |
| Authoritative valuation saved by a write with engine version | Reproducible: any approved value can be recalculated later |
| Zone averages precomputed | Map and dashboard never read all listings |
| AI never sets a price | Keeps the valuation auditable. AI only extracts, suggests and answers |

### Data flow: new valuation
1. Officer submits the form. Zod validates the input.
2. Client queries `listings` by geohash with bounded reads, then applies the mandatory type, usage, deal and building-type match plus the section 5 fallback ladder.
3. Engine independently calculates market value (sale) and rental value (rent). Each estimate has its own range, scores, comparables, exclusions, reasons and waterfall.
4. Client writes `valuations/{id}` with status `draft` and an input snapshot containing both estimates.
5. Officer submits for review. Status becomes `in_review`. Audit entry is appended.
6. Expert excludes or restores comparables. Each change appends an audit entry with before and after values.
7. Expert approves with a reason if overriding. Status becomes `approved`. Document becomes immutable.
8. On approval, a `verifications/{token}` document is created for the QR page.

### Firestore budget (reads and writes)
- Valuation: at most `config/limits.listingsPerQuery` candidates per geohash cell (default 120), plus 1 to 3 writes; sale and rent are fetched together.
- Map page: one read per visible zone (`zoneStats`), never listings.
- Dashboard: limited queries with `limit(20)`.
- No `onSnapshot` on lists or listings. Enable persistent Firestore local cache, and cache candidate listings per geohash cell in memory and IndexedDB for 24 hours.
- Increment `usage/{yyyy-mm-dd}` once per valuation/import with an estimated read count. Above 80% of the 50,000 daily Spark read budget, show a warning and block heavy actions.
- Every list query has a `limit` and an index in `firestore.indexes.json`.

### Indexes (minimum)
- `listings`: `geohash` + `type` + `usage` + `deal` + `buildingType` + `observedAt`
- `valuations`: `status` + `createdAt`
- `zoneStats`: `zoneId` + `usage` + `buildingType` + `month`
- `buildingStats`: `buildingKey` + `usage` + `deal` + `month`

### Environments
- **Local development:** localhost against `mizan-eg` by default; `VITE_USE_EMULATOR=true` switches to the Firebase Emulator Suite for tests, evaluation and seed experiments.
- **Hosted showcase:** Firebase Hosting only, using the same project and synthetic/demo accounts/data. Deploy with `firebase deploy --only hosting`.
- **Production-like use:** no claim of production readiness without approved accounts, App Check, data governance and a separately reviewed operational plan.

### Failure modes
| Failure | Behaviour |
|---|---|
| AI unavailable | Manual entry still works. Photo and ad features show a message and stay hidden |
| Firestore slow or offline | Form data kept locally. Save retries when online |
| Map tiles fail | Zone colours still show on a plain background with a notice |
| Fewer than 5 comparables | `insufficient_data`, no number, with the reason shown |
| Engine error | Logged with input snapshot. User sees "تعذر إتمام التقييم، حاول مرة أخرى" |
| API key abuse | Rate limit per key. Key revoked from the admin screen |

### Observability
- Firebase Crashlytics for web or Sentry (free tier) for errors.
- Log every valuation with engine version, duration and comparable count (no personal data).
- Admin screen shows the number of valuations today and the error rate.

### Backup and recovery
- Manual Firestore export to a local file before the demo (Cloud Storage is not used, see section 3).
- `config` and `zones` are versioned in the repo and can be re-seeded.

### Security layers
- Firestore Security Rules (deny by default, with tests)
- Firebase App Check on Firestore and AI Logic. Register a localhost debug token and use the production provider on Hosting; do not disable enforcement.
- Custom Claims for roles
- API keys hashed in Firestore. The raw key is shown once
- Input validated with Zod on both client and server

## 4. Features
| ID | Feature | Description |
|---|---|---|
| F1 | Property entry | Map pin, address for integration/display, view, area, property type, usage, building type, sale/rent and type-specific attributes. Administrative divisions do not define zones |
| F2 | Indicative valuation | Independent market-value and rental-value estimates for every property. Each has a range, price basis, model confidence, data reliability, comparables, exclusions, reasons, waterfall, sources and last update. Rent is shown annually and monthly; gross yield is indicative only |
| F3 | Comparables | Table and map of similar properties with average, min, max |
| F4 | Price map | Homogeneous zones coloured by average price per m², filtered by usage and sale/rent, with a monthly time slider |
| F5 | Committee workspace | Exclude or restore comparables (value recalculates live), override with mandatory reason, approve or reject |
| F6 | Explainability | Waterfall chart from zone base price to final value |
| F7 | Property record | Valuation history, audit log, printable report with QR verification |
| F8 | Outlier checker | Upload CSV/XLSX, flag values far from market |
| F9 | State asset returns | Upload leased assets, compare current rent with indicative rent, rank by gap |
| F10 | Market radar | Alerts when a zone average moves more than a set threshold (default 10%) |
| F11 | Data gaps map | Zones with few or old records, ranked inspection priorities |
| F12 | Field inspection | Mobile-first installable PWA with GPS, offline drafts and sync after Stage S2; photos require connectivity and queue while offline |
| F13 | Photo assessment | AI suggests finishing and condition. User must confirm or edit |
| F14 | Ad to data | Paste an Arabic or English ad, AI extracts structured fields, user confirms before saving |
| F15 | Ask the market | Chat in Arabic or English. AI converts the question to a typed filter, the app queries Firestore and computes the numbers. AI never produces a price itself |
| F16 | What-if | Change finishing, usage or metro proximity and compare with the original. Labelled as scenario, not forecast |
| F17 | External API | `POST /v1/valuations` returns both values and reasons; `GET /v1/zones/prices`. Required competition Phase 2 deliverable |
| F18 | Data refresh | Recompute `zoneStats` and `buildingStats` and flag stale zones with the local admin script `npm run refresh:stats`. A hosted scheduled version is out of scope for the Spark main project |
| F24 | Building-level price map | Show homogeneous-zone polygons by default and building markers from zoom 16, coloured by price per m². Show a building only with at least 3 valid records |
| F25 | Location enrichment | Optional: compute distances to OpenStreetMap points of interest at import and cache them in `poi` |
| F26 | Accuracy evaluation | Batch valuation, leave-one-out evaluation, coverage and accuracy metrics by property type and deal |
| F27 | Methodology | Bilingual `/methodology` page documenting sources, zones, averaging, comparables, factors, coefficients, installment treatment, both scores, limitations and general report headings aligned to the Egyptian Real Estate Valuation Standards after expert review |

Property types: residential, commercial, administrative, industrial, hotel, land.

## 4.1 Design
**Direction:** calm and trustworthy, like an official institution, with clear numbers. Not heavy or bureaucratic in look.

**Colour tokens (starting point, adjust with the design team):**
| Token | Value | Use |
|---|---|---|
| `primary` | `#0B2545` | Header, primary buttons |
| `accent` | `#13A89E` | Links, positive states, map highlights |
| `background` | `#F7F9FB` | Page background |
| `surface` | `#FFFFFF` | Cards, tables |
| `text` | `#1B2430` | Body text |
| `muted` | `#5B6B7C` | Secondary text |
| `success` | `#1E8E3E` | Approved |
| `warning` | `#B7791F` | Medium confidence, warnings |
| `danger` | `#C53030` | Outlier, rejected |

**Typography:** `Cairo` for Arabic, `Inter` for English (both Google Fonts). Body text 16px minimum.

**Spacing and shape:** 8px grid. Cards have 12px radius and a light shadow. All text meets WCAG AA contrast (4.5:1).

**Components:** Button, Input, Select, Card, Table, Badge (confidence: High, Medium, Low), Stat tile, Map legend, Waterfall chart, Language switcher, Empty, Loading and Error states.

**Core screens:**
1. Dashboard: key numbers and recent valuations.
2. New valuation: form, then result with value, range, confidence and the waterfall.
3. Expert review: comparables table with an exclude toggle per row. The value updates live.
4. Price map: zones coloured by price per m², legend, time slider.
5. Verification page (`/verify/:token`): value, date and status only.

**Mobile:** tables become cards. The map opens full screen from a button. Every screen works at 360px width with no horizontal scroll.

**Layout direction:** RTL for Arabic and LTR for English, using logical CSS properties. Check every screen in both directions.

### 4.2 Attribute catalogue
All attributes are optional except the core fields. Missing values have factor 0. The UI labels each attribute's source.

| Group | Attributes | Source |
|---|---|---|
| Location access | Distance to city centre, transit, schools, universities, shopping, restaurants, parks, clubs, hospitals, pharmacies and highways | Computed from OpenStreetMap at import and cached in `poi` (F25) |
| Area | Total, internal/built, outdoor and garden area | Officer input |
| Type and use | Property type, usage and building type | Officer input |
| Age | Construction year | Officer input |
| Structure | Wall/floor materials and quality, ceiling height, rooms, floors, unit floor, lifts and condition | Officer input |
| Services | Electrical supply/capacity, water and sewage | Officer input |
| Environment | Noise and industrial proximity (OSM proxies); air quality (manual rating only) | Computed proxy or manual, labelled as such |
| Market | Zone average price per m², 12-month trend, supply/demand index | Computed from `zoneStats` |
| Rent and yield | Zone rent level and expected yield | Computed; yield is indicative only |
| Other | Admin-configured variables | Admin |

Core factors are in Stage S1; computed market trends and POI enrichment are in Stage S3. Coefficients in `config/coefficients` are expert placeholders, not learned values. Label each displayed coefficient "قيمة افتراضية / default" until calibrated. Add a calibration script for log-linear regression only when enough real data exists.

### 4.3 Property type profiles
| Type | Unit of comparison | Key attributes | Notes |
|---|---|---|---|
| Residential | Price per m² | Bedrooms, floor, finishing, lift, view, age | Main flow |
| Commercial and administrative | Price per m² | Frontage, floor, finishing, parking, street type | Rent is common; show both values |
| Industrial | Price per m² of land and built area | Ceiling height, power capacity, loading access, industrial zone | Few comparables; expect low reliability |
| Hotel | Price per room (primary), price per m² (secondary) | Stars, rooms, facilities, age | Few comparables |
| Land | Price per m² | Permitted use, frontage, shape, corner, utilities | No building factors |

Income cross-check for every type is `annualRent / capRate`, shown only as a secondary indicator. `capRate` is configurable per type; values require expert confirmation. Seed at least 150 synthetic listings per type per area, covering sale and rent, labelled "بيانات تجريبية / Demo data".

## 5. Valuation engine (`src/engine/`)
1. **Select** comparables. Mandatory match: `type`, `usage`, `deal`, `buildingType`. Score similarity by distance, view, area (within ±30%), floor, finishing, structural condition and building age. Same street alone is never sufficient. Fallback ladder: expand radius 1, 3, then 10 km; then search the same homogeneous zone; then similar nearby zones with the same usage tier within 25 km and each comparable weight multiplied by 0.5. Record `searchLevel` as `radius`, `zone` or `similar_zones`. Reaching a zone fallback reduces data reliability and shows a notice.
2. **Price per m²** = price / area. Convert yearly rent to monthly internally. Multiply asking prices (ads) by `askingDiscount` (default 0.93, an editable assumption, shown in the UI). For installment records, use present value (PV) only; never use nominal contract price in comparables.
3. **Normalize** each comparable to a neutral property: `n = ppm2 / Π(1 + factor_k(comparable))`. Factors: finishing, floor, view, age, condition, metro proximity. Coefficients are stored in `config/coefficients` per property type. A missing attribute has factor 0.
4. **Remove outliers** with the IQR rule on `log(n)`. If IQR = 0 or fewer than 5 comparables remain, skip removal.
5. **Weight** each comparable: `exp(-distanceKm/2) * exp(-ageDays/180) * areaSimilarity * attributeSimilarity * sourceWeight`, where `areaSimilarity = min(a,b)/max(a,b)`, `attributeSimilarity = 0.5 + 0.5 × exactMatches / knownScoredAttributes` across view, floor, finishing, structural condition and building age (missing attributes are ignored), and sourceWeight is transaction or auction 1.0, official 0.9, ad 0.6. Similar-zone fallback weights are multiplied by 0.5.
6. `base` = weighted median of `n`. `value = base * Π(1 + factor_k(subject)) * area`. Range uses weighted P25 and P75. Run this calculation independently for sale and rent; annual rent is monthly rent × 12.
7. **Waterfall** applies the subject factors to `base` one by one, so the steps sum exactly to the final value.
8. **Model confidence** (0 to 100) = 35% count (full at 15) + 25% recency + 25% proximity + 15% weight quality. Dispersion is not here; it counts in data reliability (section 5.3). Show High (≥75), Medium (50 to 74), Low (<50).
9. **Sample size:** progress through the fallback ladder until 8 comparables are found. 5 to 7 comparables: return the value with Low confidence. Fewer than 5: return `insufficient_data`, no number and `reasons[]`. Each reason has `{code, messageAr, messageEn}`. Include `FEW_COMPARABLES` (count and searched radius), `STALE_DATA` (newest record age), `NO_LOCATION`, or `TYPE_NOT_COVERED` as applicable. A failure on one deal does not suppress the other deal's estimate.

Outlier checker and asset returns reuse this engine. Flag a value when it differs from the estimate by more than 25% (configurable). Rows with insufficient data are marked as such, never flagged.

### Installment normalization
For installment listings, `PV = downPayment + Σ installment_t / (1 + r)^t`. Payments occur at period end. `r = annualRate / 12` for monthly and `annualRate / 4` for quarterly payments. `installmentDiscountRateAnnual` is editable in admin config and must not have an invented default; the team must confirm its value and store its source and date. Store `totalContractPrice` and `pvPrice`, flag `installment_adjusted`, and show both. Insufficient terms are excluded with `installment_unknown_terms`. Unit tests use an injected 24% annual rate (2% monthly): 12 monthly payments of 100,000 have PV 1,057,534 (±1), or 1,257,534 with a 200,000 down payment; the nominal 1,200,000 is never a comparable price.

### Homogeneous zones
Define zones by urban level, planning pattern, use pattern, service/facility level and price similarity—not by governorate, district or street. One street can contain multiple zones and building types. Keep `zoneStats` by `usage` and `buildingType`; zone average price is a recency- and source-weighted median of normalized price per m², exposed with `method: "weighted_median"` and count. `adminGovernorate`, `adminDistrict` and `adminCode` are integration fields only. Document each seeded zone's criteria and provide an admin screen for polygon editing.

### Reasons and fallback reliability
If fewer than 8 comparables remain, continue through the fallback ladder. Fallbacks to a zone or similar zones reduce data reliability and show a notice. When fewer than 5 remain, return `insufficient_data` plus coded, bilingual `reasons[]`; never return a number. The reasons identify missing location/type coverage, stale data and the count/radius searched.

## 5.1 Worked example (use as a unit test)
Subject: residential, sale, area 115 m², super-luxury finishing (+0.20), all records are transactions (sourceWeight 1.0). The example uses 5 comparables to keep the arithmetic readable. In the app, 8 are required before the radius stops expanding.

| # | Price | Area | ppm2 | Finishing factor | n (neutral) | Dist (km) | Age (days) | Area sim | Weight |
|---|---|---|---|---|---|---|---|---|---|
| C1 | 2,400,000 | 120 | 20,000 | Finished (0) | 20,000 | 0.5 | 30 | 0.958 | 0.316 |
| C2 | 2,760,000 | 120 | 23,000 | Super-lux (+0.20) | 19,167 | 1.0 | 60 | 0.958 | 0.416 |
| C3 | 1,980,000 | 110 | 18,000 | Semi (-0.15) | 21,176 | 2.0 | 90 | 0.957 | 0.107 |
| C4 | 2,140,000 | 105 | 20,381 | Finished (0) | 20,381 | 1.5 | 120 | 0.913 | 0.111 |
| C5 | 2,250,000 | 125 | 18,000 | Finished (0) | 18,000 | 3.0 | 150 | 0.920 | 0.044 |

Steps:
1. **Outliers:** sorted n = 18,000 / 19,167 / 20,000 / 20,381 / 21,176. Q1 = 19,167, Q3 = 20,381, IQR = 1,214. Bounds are 17,346 and 22,202. Nothing is removed.
2. **Weights sum:** W ≈ 0.993. Half ≈ 0.497.
3. **Base:** the cumulative weight crosses 0.786 at C1 (20,000). `base = 20,000`.
4. **Subject factor:** 20,000 × 1.20 = 24,000 per m².
5. **Value:** 24,000 × 115 = **2,760,000 EGP**.
6. **Waterfall:** base value 20,000 × 115 = 2,300,000, plus finishing effect 460,000, gives 2,760,000.
7. **Range:** P25 = 19,167 and P75 = 20,000. Range = **2,645,000 to 2,760,000 EGP**.

Expected test results: value = 2,760,000 (±1), range = [2,645,000, 2,760,000] (±1), waterfall steps sum to the value exactly. Confidence is not in this example because it depends on today's date.

## 5.2 Data dictionary
One schema for all sources. Every listing is normalised to these fields before it enters the engine. Enum values are language-neutral keys.

| Field | Type | Allowed values or rule |
|---|---|---|
| `type` | enum | residential, commercial, administrative, industrial, hotel, land |
| `usage` | enum | residential, commercial, administrative, industrial, hotel, agricultural, mixed |
| `deal` | enum | sale, rent |
| `price` | number | Positive. Stored in the original currency |
| `currency` | enum | EGP (default). Other currencies rejected unless converted with a dated rate |
| `priceType` | enum | asking (ad), transaction, auction, official |
| `rentPeriod` | enum | monthly, yearly. Required when `deal = rent`. Yearly is converted to monthly for comparison |
| `buildingType` | enum/string | Type-profile-specific value; required for engine matching |
| `paymentType` | enum | cash, installment |
| `downPayment` | number | Non-negative EGP amount |
| `installmentAmount` | number | Positive EGP amount per period |
| `installmentCount` | integer | Positive number of payments |
| `installmentFrequency` | enum | monthly, quarterly |
| `totalContractPrice` | number | Nominal contract total; not used as comparable price for installments |
| `pvPrice` | number | Present value/cash equivalent used by the engine |
| `area` | number | Positive |
| `areaUnit` | enum | m2 (default), feddan, qirat (land only). Converted to m2 before use |
| `status` | enum | available, sold, rented, withdrawn, unknown |
| `observedAt` | date | When the source published or the record was collected |
| `transactionDate` | date, optional | Only for `priceType` transaction or auction |
| `lat`, `lng` | number | Inside Egypt bounds |
| `coordAccuracy` | enum | exact, street, district, governorate (from the source or set by the officer) |
| `sourceType` | enum | transaction, auction, official, ad, internal |
| `sourceName`, `sourceUrl` | string | Required on every record |
| `collectionMethod` | enum | manual, automated, licensed, field, synthetic |
| `sourceTermsChecked` | boolean | Required; false records are barred from production data |
| `isSynthetic` | boolean | True for synthetic records; visibly labelled and never evidence of real accuracy |
| `dedupKey` | string | Hash of normalised location, area, price and deal type |

Values outside these rules are rejected or mapped. Nothing is guessed silently.

## 5.3 Data quality rules
Applied on import and before each valuation. Each failed rule adds a flag to `qualityFlags`.

| Rule | Action |
|---|---|
| Duplicate (same `dedupKey` within 30 days) | Keep one record, flag the others as `duplicate` |
| Missing required field (price, area, deal, type) | Excluded from comparables, flag `incomplete` |
| Missing `buildingType` or mandatory match field | Excluded, flag `incomplete` |
| Coordinates missing or outside Egypt | Excluded from distance-based selection, flag `no_location` |
| Coordinates accurate only to district or governorate | Kept, but weight reduced to 0.5, flag `approx_location` |
| Observed more than 12 months ago | Excluded, flag `stale` |
| Price per m² outside the zone range by more than 3 IQR | Excluded as outlier, flag `implausible` |
| Area below 20 m² for residential or above 10,000 m² (non-land) | Flagged for review, excluded from valuation |
| Rent without period, or rent in ad with price below 1,000 EGP per month | Flagged for review, excluded |
| Installment without complete terms or confirmed rate | Excluded, flag `installment_unknown_terms` |
| Production record with `sourceTermsChecked = false` | Rejected from production data |
| Advertiser/owner/tenant personal data | Never collect or store |

Reports count each flag, so the committee can see how much data was removed and why.

## 5.4 Two scores: data reliability and model confidence
The engine returns two separate scores. Neither replaces the other.

**Model confidence (0 to 100):** how well the model fits this property.
- Count of valid comparables (35%, full at 15)
- Recency of comparables (25%)
- Proximity of comparables (25%)
- Weight quality, the average weight of the comparables (15%)

**Data reliability (0 to 100):** how trustworthy the underlying data is.
- Share of transactions and auctions among comparables, not ads (30%)
- Completeness of required fields in the comparables (25%)
- Coordinate accuracy of the comparables (20%)
- Freshness of the zone statistics (15%)
- Share of records not flagged as duplicate, outlier or implausible (10%)
- Zone/similar-zone fallback reduces this score and must be disclosed.

**Display rule:** both scores are shown with High, Medium or Low labels. If data reliability is Low, a warning is shown even when model confidence is High: "البيانات المتاحة ضعيفة، والتقدير استرشادي فقط."

Each estimate also exposes `searchLevel`. `reasons[]` contains code and bilingual text for insufficient data. A reached `zone` or `similar_zones` level is explicitly disclosed.

## 5.5 Income cross-check and calibration
Income cross-check is secondary only: `annualRent / capRate`, with one admin-configured `capRate` per property type. Values require valuation-expert confirmation and a recorded source/date. Coefficients are labelled defaults until calibrated. Add a calibration script that performs log-linear regression only when enough licensed/consented real data exists; synthetic data is not used to claim real accuracy.

## 6. Firestore model
| Collection | Key fields |
|---|---|
| `users/{uid}` | name, entity; role from Custom Claims |
| `listings/{id}` | See data dictionary (section 5.2), including buildingType, installment terms, collectionMethod and sourceTermsChecked; no advertiser personal data |
| `zones/{id}` | nameAr, nameEn, criteria, polygon, adminGovernorate, adminDistrict, adminCode (integration only) |
| `zoneStats/{zoneId_usage_buildingType_month}` | weighted median normalized price/m², method, count, updatedAt |
| `buildingStats/{buildingKey_usage_deal_month}` | Building-level statistics; only publish with at least 3 valid records |
| `poi/{id}` | Cached OSM-derived point-of-interest distances (optional F25) |
| `properties/{id}` | subject property data, createdBy |
| `valuations/{id}` | entity, propertyId, input snapshot, independent marketValue and rentalValue results, comparable/exclusion/reason details per estimate, status (draft/in_review/approved/rejected), override {value, reason, by, at}, engineVersion, methodologyVersion, createdAt, approvedAt |
| `valuations/{id}/audit/{id}` | action, by, at, before, after (append only) |
| `verifications/{token}` | status, date and value only on the public page; no public valuation tool |
| `config/{doc}` | coefficients, thresholds, `installmentDiscountRateAnnual` (TODO: confirm value/source/date), and per-type cap rates (TODO: expert confirmation) |
| `usage/{yyyy-mm-dd}` | estimated reads, valuations, imports, updatedAt; admin-only operational counter |
| `aiRuns/{id}` | task, promptVersion, model, status, inputKind, inputHash, output, confirmed, by, entity, latencyMs, at; never raw personal data/files |
| `aiUsage/{yyyy-mm-dd}` | per-user and project-wide AI call counters and configured limits |
| `insights/{yyyy-mm-dd}` | one generated dashboard insight set per entity/day, with source links and generated date |
| `importTemplates/{id}` | confirmed spreadsheet column mapping per source |

**Security rules:** deny by default. Users cannot set their own role. `entity` is stored on users and valuations; valuations are visible only inside their entity. Market data and zone statistics are shared across entities. Only `expert` can approve or override. Approved valuations and audit entries are immutable. `verifications` allows `get` by token only, never `list` or writes; public output is status, date and value only. Users may write only their own `aiRuns`; admins may read aggregate AI/usage counters. `usage`, `aiUsage` and `insights` are admin/service-script controlled. Whether government sign-in is required for verification remains an open decision. Write tests for the rules.

**Cost:** precompute `zoneStats` with an admin script. The map must not read all listings.

## 7. Screens
`/login`, `/` (dashboard), `/valuation/new`, `/valuation/:id`, `/review`, `/map`, `/properties/:id`, `/import` (files), `/audit-check` (F8), `/assets` (F9), `/gaps`, `/inspect`, `/ask`, `/admin`, `/evaluation`, `/methodology`, `/verify/:token`

## 7.1 Report contents (printable, with QR)
- Valuation date and time
- Basis of value (market value or market rent)
- Approach and data
- Assumptions and limiting conditions
- Methodology version (`methodologyVersion`) and engine version
- Property summary (no personal data)
- Independent market value and rental value, with range and price basis for each
- Annual and monthly rental value; gross yield labelled "مؤشر استرشادي / indicative only"
- Model confidence and data reliability, with the warning rule above
- Number of comparables used, number excluded, and the reason for each exclusion
- Sources used, with source type, name and date
- Installment present-value treatment, and whether coefficients are defaults or calibrated
- Expert override and its reason, if any
- Scope of use: "هذا التقدير استرشادي ويُستخدم لدعم لجان التقييم، ولا يُعد تقييماً معتمداً" (English version in the i18n file)
- Verification QR and approval status

## 8. Quality requirements
- Works on mobile widths
- Loading, empty and error states on every screen
- Number, date and EGP formatting with `Intl` in the active language
- Store enum values as language-neutral keys. AI answers follow the active language
- Charts, maps and tables display correctly in both RTL and LTR
- Report export through print CSS in the selected language, so Arabic renders correctly
- AI output is validated with Zod and always confirmed by the user before saving
- If AI is unavailable, manual entry still works
- Main-project free-tier constraints: Spark only; no Functions, Storage or phone auth; all AI features have manual/template fallbacks; HTTP 429 retries once then degrade.
- Local run is primary. `.env.example` documents Firebase web config and `VITE_USE_EMULATOR`; `.env*` and service-account keys are never committed.
- Lists use bounded one-off reads, persistent cache and per-cell cache. `config/limits.listingsPerQuery` defaults to 120.
- AI sends only public/synthetic data in free testing, never personal data; identical requests use a per-user IndexedDB result cache and cached results are labelled.

## 8.4 AI layer and free-tier operation
- `src/ai/` owns `aiClient`, Zod response schemas, versioned prompts, input guards, token substitution and language-aware formatting. Every prompt treats delimited input as untrusted data and requests structured JSON.
- The engine remains the only source of prices, comparables, approvals and numeric facts. AI suggestions are stored separately from confirmed values and require human confirmation.
- AI calls write `aiRuns`, enforce `config/ai.enabled`, per-entity switches, `config/ai.limits`, `aiUsage`, one in-flight call per user/task, and a single retry for 429/timeout before fallback.
- Smart import supports text/image/PDF and spreadsheet mapping; case briefs use token-only numbers with deterministic fallback; Ask the market uses typed queries and code-generated answers without AI wording; insights are generated once per entity/day.
- With AI disabled or quota exhausted, every screen remains usable and visibly reports manual mode.

## 8.1 Edge cases
- Property without coordinates: no calculation. Ask the user to place a pin on the map.
- Area zero or negative: rejected by Zod validation.
- Price in a currency other than EGP: rejected by default.
- Duplicate ad (same location, area and price within 30 days): counted once.
- Rent without a period (daily, monthly, yearly): `rentPeriod` is required.
- Zone with too little data: continue the fallback ladder; below 5 comparables return `insufficient_data` with coded reasons, never a number.
- Sale or rent side with too little data: show the other side when it succeeds.
- Property with no location: `NO_LOCATION` reason; no distance-based valuation.
- Listing with installment terms but no confirmed discount rate: exclude as `installment_unknown_terms`.
- Similar-zone fallback: disclose the reached level and reduce data reliability.
- AI unavailable: manual entry still works.
- IQR = 0 or fewer than 5 comparables: skip outlier removal.

## 8.2 Security and privacy
- Roles come from Firebase Custom Claims only. A client-editable Firestore field is not a role.
- Firebase App Check on all requests.
- Prompt injection: text from ads or questions is treated as data. The AI cannot run instructions from it. Its output is validated with Zod before use.
- Photos are not stored (section 3).
- Owner and tenant personal data is not shown on `/verify/:token` and is stored at minimum. Egyptian Personal Data Protection Law No. 151 of 2020 applies if such data is collected.
- Rate limits on API keys (F17).
- Never collect advertiser names, phone numbers or other personal data. Public web collection must follow site terms, intellectual property and data-protection requirements. Never collect automatically from sites whose terms forbid it.
- Every listing records `collectionMethod` and `sourceTermsChecked`; unchecked sources are barred from production.
- Synthetic data may mimic registered transactions, rental contracts, auction results, tax valuation records and installment terms from 2022–2026. Synthetic records are visibly labelled and never used to claim real accuracy.

## 8.3 Performance targets
- Valuation response under 3 seconds with 600 seeded listings.
- Price map opens under 2 seconds once `zoneStats` is populated.
- The engine has a unit test for each step, plus the worked example in 5.1.

## 9. Build stages
| Stage | Scope | Acceptance criteria |
|---|---|---|
| S0 Setup | Project, i18n, Firebase config, localhost/live-project mode, emulator switch, persistent cache, App Check debug-token instructions, auth, roles, rules, seed script. At least 150 synthetic listings per type per area, covering sale and rent, across 5th Settlement and 6 October and a 12-month period | Each role logs in and sees only its screens. Rules tests pass. Language changes all text and direction. Every synthetic record is labelled. No Functions/Storage/phone auth is deployed to `mizan-eg` |
| S1 Core | F1–F3, F6; A1 dual estimates; A3 homogeneous zones; A4 fallback/reasons; A5 installment PV; A6 core factors; A7 all six property types; A8 source policy | One form submission calculates independent market and rental estimates; one-sided `insufficient_data` does not suppress the other. All six types use their type-specific attributes and comparison units. Zone-specific prices, fallback levels/reasons and PV tests pass |
| S2 Committee and map | F4, F5, F7, F24; A2 building map; A10 methodology; A12 mock adapters | Committee and zone/building map acceptance passes. Building markers require at least 3 valid records. Methodology and simulated integrations are labelled |
| S3 Government value | F8–F11, F18, F25–F26; A9 evaluation, A14 impact, A6 trends/POI; local stats refresh | Batch and leave-one-out evaluation reports metrics and coverage by type/deal. Synthetic results are labelled. Impact assumptions and ranges are documented. POI is cached when enabled. `npm run refresh:stats` works locally |
| S4 AI and field | Shared AI layer; F12–F16; A13 offline PWA after S2 | Structured output, guards, `aiRuns`, kill switch, limits, caches and fallbacks pass. Pasted ad is confirmed before save. PWA queues drafts offline and syncs on reconnect; last write wins for drafts, approved valuations never change |
| S5 API and operations | F17 and remaining integrations/operations | Local `npm run api` exposes `POST /v1/valuations` and `GET /v1/zones/prices`; API key required; OpenAPI documented. No Firebase Function is required by the main project |

**Competition Phase 2 cut line:** S0–S2, then F17 (`POST /v1/valuations` returning both values and reasons, and `GET /v1/zones/prices`), F9, F14, A9 and the methodology page. Everything else is optional.

## 10. Real data
The organizers will not provide government data in any phase. Allowed sources are public web data subject to the site's terms, intellectual property and data-protection requirements; data with written owner consent or a licence; field-collected data with owner consent; and synthetic data that mimics expected structures. Do not collect/store advertiser names, phone numbers or other personal data. Do not build collectors for sources whose terms forbid automated collection.

Every listing records `collectionMethod` (`manual`, `automated`, `licensed`, `field`, `synthetic`) and `sourceTermsChecked`. Records with `sourceTermsChecked = false` cannot enter production. Keep one `docs/sources/<source>.md` per real source with URL, terms summary, date checked and fields collected. Synthetic data may mimic registered transactions, rental contracts, auction results, tax valuation records and installment terms from 2022 to 2026; mark `isSynthetic = true`, display a demo badge, and never claim real accuracy from it.

## 11. Demo script (5 minutes)
1. Load a permitted/licensed or clearly synthetic record; never collect advertiser personal data
2. Value a property and show both market and rental estimates, the waterfall, confidence and reliability
3. Expert excludes a comparable, approves, prints the report, scans the QR
4. Show the zone price map and building markers at zoom 16
5. Upload state assets and show the biggest rent gaps
6. Use the describe-the-property box, review an AI case brief, ask the market in Arabic, and show the AI acceptance/quota panel

**Fallback:** if the AI or the network fails, run the same demo from the cached seed data.

## 12. Team roles
| Role | Responsibility | Also |
|---|---|---|
| Frontend | Screens, RTL and i18n, map, responsive layout | Helps with design |
| Backend and Firebase | Auth, Firestore, Security Rules, Hosting, API | AI integration |
| Engine and Data | Valuation engine, seed data, `zoneStats`, unit tests | Data quality checks |
| Design, Product and Demo | Design tokens, screens, demo script, pitch | Frontend support |

**Rule:** every engine function ships with its tests. No merge without passing tests.

## 13. Stretch features (not in stages)
Build these only after the competition cut line is complete and tested. They are not required for the demo.
- **F19 Valuation comparison:** compare two properties side by side.
- **F20 Admin data-quality panel:** count of duplicates, outliers and stale records per zone.
- **F21 Excel export:** valuation results and comparables as XLSX.
- **F23 Status notifications:** notify the officer when an expert approves or rejects a valuation.

There is no citizen-facing price index or valuation tool; `/verify/:token` is the only public page and exposes status, date and value only. F24 and F25 remain optional after the required map/data foundations, with F25 executed by an offline seed/import script only.

## 14. Competition deliverables and impact
**Competition Phase 1** is a technical proposal and solution concept only. It covers the problem, solution, architecture, methodology (A10), data plan (A8), validation plan (A9), impact assessment (A14), risks and roadmap. The submission date is an open decision.

**Competition Phase 2** runs 10 January–4 February and requires a working system including the interactive price map and APIs. Its cut line is defined in section 9.

The authority provides no baseline impact figures. Create `docs/impact.md` with KPIs for time to produce a valuation, valuations per officer per day, share with documented comparables, rent gap on leased assets, time to answer a grievance, and consistency between valuers. Give a method, explicit assumptions, and low/high scenarios for each. Never invent baselines; mark reasoned estimates as assumptions and measure system timings directly (including form-submit-to-result).

Add batch valuation through file upload (reuse F8) and an API call; both return the two values and reasons for any `insufficient_data`. Add `scripts/evaluate.ts` and `/evaluation` for leave-one-out evaluation on the dataset. Report MdAPE, MAPE, share within ±10% and ±20%, and coverage (share not returning `insufficient_data`) by property type and deal type. Label synthetic results "على بيانات تجريبية / on synthetic data". Coverage outside seeded areas counts against the system; show covered areas on F11's data-gap map and list them in the proposal.

## 15. Open decisions and integration simulations
1. Competition Phase 1 submission date.
2. Whether competition organizers accept a local or tunnelled API demonstration. The main `mizan-eg` project must remain Spark; any Blaze project is separate.
3. Installment discount rate, per-type cap rates and default coefficients: confirm with a valuation expert; store the rate source/date and do not invent values.
4. Whether `/verify/:token` requires government sign-in.
5. Additional areas with real, permitted data beyond the two seeded areas.
6. Team must read the Egyptian Real Estate Valuation Standards (FRA Decision No. 191 of 2026, second edition) and map report headings to them. Until then, use general headings only and do not quote unprovided clauses.

Create `src/adapters/` with `DataSourceAdapter { id; describe(); fetch(); toListings(): Listing[] }` and mock adapters for the Real Estate Registry (الشهر العقاري), Egypt Real Estate platform (منصة مصر العقارية), New Urban Communities Authority, and tax valuation records. Each reads a synthetic file with a documented import schema and is labelled as a simulation in UI/docs. Do not claim real integration. Outbound integration uses F17; replacing a mock adapter with a CSV adapter must not require engine changes.

F25 POI enrichment is optional. PWA offline support is optional after S2; photo assessment requires connectivity and is queued when offline. Draft conflicts use last write wins; approved valuations are immutable. The main system need not work offline during judging.

## Appendix A. UI copy
| Key | Arabic | English |
|---|---|---|
| `auth.title` | تسجيل الدخول إلى ميزان | Sign in to Mizan |
| `auth.submit` | دخول | Sign in |
| `auth.error` | البريد أو كلمة المرور غير صحيحة | Incorrect email or password |
| `auth.locked` | الحساب مغلق مؤقتاً. حاول بعد 15 دقيقة | Account locked temporarily. Try again in 15 minutes |
| `disclaimer` | هذه القيمة استرشادية، ولا تُغني عن التقييم المعتمد. | This value is indicative and does not replace the approved valuation. |
| `confidence.high` | ثقة عالية: عدد مقارنات كافٍ وحديث | High confidence: enough recent comparables |
| `confidence.medium` | ثقة متوسطة: راجع المقارنات | Medium confidence: review the comparables |
| `confidence.low` | ثقة منخفضة: بيانات قليلة أو قديمة | Low confidence: limited or outdated data |
| `insufficient` | لا توجد بيانات كافية لتقدير هذا العقار | Not enough data to estimate this property |
| `dashboard.empty` | لم تُجرِ أي تقييم بعد. ابدأ بتقييم عقار جديد. | No valuations yet. Start a new valuation. |
| `error.engine` | تعذر إتمام التقييم، حاول مرة أخرى | Valuation could not be completed. Try again |
| `onboarding.accept` | فهمت، أكمل | I understand, continue |

