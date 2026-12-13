# PRD Addendum 1: Alignment with the organizer Q&A
Source: official organizer Q&A (published 19 Nov and 10 Dec 2026). The addendum wins over `PRD.md` wherever they conflict.

## 0. How to apply
1. Read `PRD.md` and this file fully.
2. Update `PRD.md` in place. Keep the existing section numbers and add new sections where indicated.
3. Before writing code, list the PRD sections you changed and any item you could not apply.
4. Do not rewrite finished code unless an item says so. Items tagged **[NOW]** apply to the stage you are on.
5. Do not invent facts about laws, standards or interest rates. Where this file says "team to confirm", add a TODO and a config value instead.

## 1. Conflicts to fix first
| # | PRD today | Organizer ruling | Change |
|---|---|---|---|
| C1 | F22 "Public price index" (no login) | The solution is for government entities only. No citizen-facing features | **Delete F22.** `/verify/:token` stays as the only public page. It shows status, date and value only and offers no valuation tool |
| C2 | Out of scope: "Native mobile app" | An offline field app is welcomed | Keep native apps out of scope. F12 becomes an offline-capable PWA (A13) |
| C3 | Build "Phase 0 to 5" | The competition has its own Phase 1 (proposal) and Phase 2 (implementation) | Rename PRD build phases to **Stages S0 to S5** everywhere (A15) |
| C4 | "If time is short" drops the API | Interactive map and APIs are required deliverables of competition Phase 2 | New cut line in A15 |
| C5 | Seed in two areas with a residential focus | All property types must be covered | Seed all six types (A7) |
| C6 | Sale is the main value, rent is a filter | Market value and rental value are required with equal importance | F2 returns both (A1) |
| C7 | Zones carry only governorate and district | Zones must not depend on administrative divisions | A3 |

## 2. Changes

### A1. Market value and rental value together [NOW]
- F2 returns **two independent estimates** for every property: `marketValue` (deal = sale) and `rentalValue` (deal = rent). Each has its own range, model confidence, data reliability, comparables, waterfall and exclusions.
- Rental value is shown **per year** (primary, as the organizers define it) and per month (annual / 12).
- Internal storage stays monthly. Convert `rentPeriod` yearly to monthly on import, and present both.
- Show **gross yield** = annual rental value / market value, as an indicator only, with the note "مؤشر استرشادي / indicative only".
- If one side returns `insufficient_data`, the other side still shows.
- The report (7.1) and the API (F17) include both.
- Acceptance: one form submit yields both values. A test covers one side failing while the other succeeds.

### A2. Two levels: homogeneous zones and buildings, plus single units
- Keep unit valuation (F1 to F3, F6).
- Add **F24 Building-level price map**: listings carry `buildingKey` (normalised address or location cluster within 30 m). The map shows zone polygons by default and building markers from zoom 16, coloured by average price per m². A building appears only when it has at least 3 valid records.
- `buildingStats/{buildingKey_usage_deal_month}` is precomputed like `zoneStats`.
- Acceptance: zooming in on the map switches from zones to buildings. Buildings with fewer than 3 records are not shown.

### A3. Homogeneous zone methodology (not tied to administrative divisions) [NOW]
- Zones are defined by criteria, not by governorate, district or street: urban level, planning pattern, use pattern, service and facility level, and price similarity.
- One street may contain several zones or building types (for example apartment blocks and villas). `zoneStats` are therefore kept per `usage` and per `buildingType`.
- Add `adminGovernorate`, `adminDistrict`, `adminCode` to `zones` **for integration only**. They never drive zone boundaries.
- Zone average = **weighted median** of normalised price per m² (weights: recency and source type). Show the count and method on the map popup (`method: "weighted_median"`).
- Add an admin screen to edit zone polygons and a seed script that documents the criteria used for each seeded zone.
- The `/methodology` page (A10) explains all of this.
- Acceptance: a seeded street containing two zones is valued with the zone-specific base price.

### A4. Comparability and fallback [NOW]
- Being on the same street is **not** enough. Replace section 5 step 1 with:
  - **Mandatory match:** `type`, `usage`, `deal`, `buildingType`.
  - **Scored similarity:** distance, view, area (within ±30%), floor, finishing, structural condition, building age.
- Add attribute `buildingType` (apartment, villa, townhouse, duplex, office building, warehouse, and so on, per type profile in A7).
- **Fallback ladder** when fewer than 8 comparables:
  1. radius 1, 3, then 10 km
  2. all comparables in the same homogeneous zone
  3. similar nearby zones (same usage tier, within 25 km), each with weight multiplied by 0.5
- Record the level reached in `searchLevel` (`radius`, `zone`, `similar_zones`). Reaching level 2 or 3 reduces data reliability (section 5.4) and shows a notice.
- If fewer than 5 comparables remain, return `insufficient_data` plus `reasons[]`. Each reason has a code and bilingual text, for example `FEW_COMPARABLES` (count and radius searched), `STALE_DATA` (newest record age), `NO_LOCATION`, `TYPE_NOT_COVERED`.
- Acceptance: unit tests for each ladder level and for the reasons list.

### A5. Installment sales (present value) [NOW]
- Add to the data dictionary: `paymentType` (cash, installment), `downPayment`, `installmentAmount`, `installmentCount`, `installmentFrequency` (monthly, quarterly), `totalContractPrice`.
- The price used by the engine for an installment record is its **present value (cash equivalent)**: `PV = downPayment + Σ installment_t / (1 + r)^t`. Convention: payments at the end of each period, monthly rate `r = annualRate / 12` (quarterly: `annualRate / 4`).
- Config `installmentDiscountRateAnnual` is editable by admin. **Team to confirm** the value from currently prevailing rates and record the source and date in config. Do not hard-code a rate.
- Store both `totalContractPrice` and `pvPrice`. Flag `installment_adjusted`. The UI shows both numbers.
- A record without enough instalment terms is excluded with flag `installment_unknown_terms`.
- Unit tests (rate 24% annual, 2% monthly):
  - 12 monthly instalments of 100,000, no down payment: PV = **1,057,534** (±1).
  - Same with a down payment of 200,000: PV = **1,257,534** (±1).
  - Nominal total of 1,200,000 must never enter the comparables.

### A6. Attribute catalogue (organizer's list of factors)
All optional except the core fields. A missing value has factor 0. Each group shows where its value comes from.
| Group | Attributes | Source |
|---|---|---|
| Location access | Distance to city centre, transit stops and stations, schools, universities, shopping, restaurants, parks, clubs, hospitals, pharmacies, highways | Computed from OpenStreetMap at import and cached in `poi` (F25) |
| Area | Total area, internal or built area, outdoor and garden area | Officer input |
| Type and use | Property type, usage, building type | Officer input |
| Age | Construction year | Officer input |
| Structure | Wall and floor materials and quality, ceiling height, rooms, number of floors, floor of the unit, lifts and their condition | Officer input |
| Services | Electrical supply and capacity, water, sewage | Officer input |
| Environment | Noise and proximity to industrial areas (OSM proxies), air quality (manual rating only, no open source) | Computed proxy or manual, labelled as such |
| Market | Zone average price per m², 12-month price trend, supply and demand index (listing count trend per zone) | Computed from `zoneStats` |
| Rent and yield | Rent level in the zone, expected yield | Computed (A1) |
| Other | Free-form extra variables configured by admin | Admin |
- Stage plan: core factors in S1, computed market trend in S3, POI enrichment (F25) in S3.
- Coefficients in `config/coefficients` are **expert placeholders**, not learned values. Add a calibration script (log-linear regression on real data when enough exists) and label every shown coefficient "قيمة افتراضية / default" until calibrated.

### A7. Property type profiles (all six types are required)
| Type | Unit of comparison | Key attributes | Notes |
|---|---|---|---|
| Residential | price per m² | bedrooms, floor, finishing, lift, view, age | Main flow |
| Commercial and administrative | price per m² | frontage, floor, finishing, parking, street type | Rent is common, show both values |
| Industrial | price per m² of land and of built area | ceiling height, power capacity, loading access, industrial zone | Few comparables: expect Low reliability |
| Hotel | price per room (primary), price per m² (secondary) | stars, rooms, facilities, age | Few comparables |
| Land | price per m² | permitted use, frontage, shape, corner, utilities | No building factors |
- **Income cross-check** for all types: `annualRent / capRate` with `capRate` configurable per type (admin, team to confirm values). Shown only as a secondary indicator, never as the main value.
- Seed requirement: at least 150 synthetic listings per type per area (sale and rent), labelled "بيانات تجريبية / Demo data". Update the S0 acceptance criteria.
- The attribute fields in F1 change with the type.
- Acceptance: a valuation completes for each of the six types in the seeded areas.

### A8. Data source policy [NOW]
- The organizers will **not** provide any government data, in any form, in any phase. Do not assume it.
- Allowed sources: (1) public web data, including automated collection, **subject to the site's terms of use, intellectual property and data protection**; (2) data under written consent or a licence from the owner; (3) field-collected data with the owner's consent; (4) synthetic data that mimics the structure of government data.
- Add to every listing: `collectionMethod` (manual, automated, licensed, field, synthetic) and `sourceTermsChecked` (boolean). Records with `sourceTermsChecked = false` cannot enter production data.
- Never collect or store advertiser names, phone numbers or other personal data.
- Do not build collectors for sites whose terms forbid automated collection. Keep one `docs/sources/<source>.md` per source: URL, terms summary, date checked, fields collected.
- Synthetic data may mimic: registered transactions, rental contracts, auction results, tax valuation records, instalment terms (2022 to 2026 time span). It carries `isSynthetic = true` and a visible badge. It is **never** used to claim real accuracy.

### A9. Accuracy evaluation
- The organizers will test solutions on properties whose reference values the authority already knows.
- Add a **batch valuation** path: file upload (reuse F8) and an API call that return both values and the reasons for any `insufficient_data`.
- Add `scripts/evaluate.ts` and an admin page `/evaluation` that report, per property type and per deal type: MdAPE, MAPE, share within ±10% and ±20%, and **coverage** (share of rows that did not return `insufficient_data`).
- Run it as leave-one-out on the dataset. Label results from synthetic data "على بيانات تجريبية / on synthetic data".
- Coverage is part of accuracy: a refusal outside the seeded areas counts against the system. Show covered areas on the data-gap map (F11) and list them in the proposal.
- Acceptance: the script runs offline against the emulator and prints a table.

### A10. Methodology and standards alignment
- Add a `/methodology` page in both languages covering: sources, zone method, averaging method, comparable selection, factors and coefficients, instalment treatment, both scores, limitations and scope of use.
- The organizers state that valuation is guided by the Egyptian Real Estate Valuation Standards (FRA Decision No. 191 of 2026, second edition) as a **general professional framework**, with no required report template. The text is on fra.gov.eg.
- **Team to read the standards** and map the report headings to them. Do not quote clauses you have not been given. Until then, use general headings: basis of value (market value or market rent), valuation date, property description, approach and data, assumptions and limiting conditions, result, scope of use.
- Add "basis of value" and "assumptions and limiting conditions" to the report contents (7.1).

### A11. Target entities, use cases, no tax
- Entities named by the organizers: Real Estate Tax Authority (مصلحة الضرائب العقارية), Egyptian Tax Authority (مصلحة الضرائب المصرية), the authority managing and disposing of recovered and seized funds (جهاز إدارة والتصرف في الأموال المستردة والمتحفظ عليها), and the General Authority for Government Services (الهيئة العامة للخدمات الحكومية). More entities are possible.
- `entity` is stored on `users` and `valuations`. Valuations are visible within their entity. Market data and zone statistics are shared across entities.
- Use-case map (add to section 1): review and appeals support (audit trail, F5, F7), asset disposal and leasing (F9), price-map updates (F4, F10, F18), consistency checks (F8).
- **Out of scope:** any tax calculation and any citizen or owner-facing feature. Add both to section 2.2.

### A12. Integration adapters
- Add `src/adapters/` with an interface `DataSourceAdapter { id; describe(); fetch(); toListings(): Listing[] }`.
- Provide **mock adapters** for the Real Estate Registry (الشهر العقاري), the Egypt Real Estate platform (منصة مصر العقارية), the New Urban Communities Authority and tax valuation records. Each reads a synthetic file that mimics the expected structure, with a documented import schema.
- Mark them clearly as a simulation in the UI and the docs. Do not claim real integration.
- Outbound integration uses the F17 API.
- Acceptance: replacing a mock adapter with a CSV adapter needs no engine change.

### A13. Offline field app (optional, after S2)
- F12 becomes an installable **PWA**: service worker, Firestore persistent local cache, GPS works offline, drafts are queued and synced on reconnect.
- Photo assessment (F13) needs connectivity and is queued while offline.
- Conflict rule: drafts use last write wins. Approved valuations never change.
- Not required for the main system. The main system does not need to work offline during judging.

### A14. Impact assessment (30% of competition Phase 1)
- The authority gives no baseline numbers. The team must estimate impact with a clear method and public or reasoned indicators.
- Create `docs/impact.md` with: KPIs (time to produce a valuation, valuations per officer per day, share of valuations with documented comparables, rent gap on leased assets, time to answer a grievance, consistency between valuers), the method for each, explicit assumptions, and low and high scenarios.
- Never invent a baseline figure. Where no public source exists, write the assumption as an assumption and give a range.
- Measure what the system can measure itself (for example time from form submit to result) and compare it with the stated assumption for the manual process.

### A15. Deliverables, stages and cut line
- **Competition Phase 1:** technical proposal and solution concept only. Outline: problem, solution, architecture, methodology (A10), data plan (A8), validation plan (A9), impact assessment (A14), risks, roadmap.
- **Competition Phase 2 (10 January to 4 February):** working system including the **interactive price map and the APIs**.
- Rename PRD phases to **Stages S0 to S5**, with the same scope as today plus these additions: A1, A3, A4, A5, A7 in S1; A2, A10, A12 in S2 and S3; A9, A14 in S3; A13 and F25 last.
- **New cut line** (replaces "If time is short"): S0 to S2, then F17 (`POST /v1/valuations` returning both values, and `GET /v1/zones/prices`), F9, F14, A9 and the methodology page. Everything else is optional.
- Firebase Functions need the Blaze plan. Decide at S0. Fallback if the team cannot enable it: a small Node service on a free host that reads Firestore through the Admin SDK.
- Add **F25 Location enrichment** (POI distances from OpenStreetMap, cached in `poi`) as an optional feature.

## 3. Updated acceptance checklist
- [ ] Every valuation returns market value and rental value, annual and monthly.
- [ ] Zones and building markers work. A zone never needs an administrative boundary.
- [ ] Comparables never depend on street alone. Fallback levels and `reasons[]` work.
- [ ] Instalment records enter as present value. The two unit tests pass.
- [ ] All six property types can be valued in the seeded areas.
- [ ] No page offers a citizen-facing function. F22 is gone.
- [ ] Every record has source type, collection method and terms-checked flag. No personal data from ads is stored.
- [ ] `/methodology` and `/evaluation` exist and run.
- [ ] Adapters are mocked and labelled as simulation.
- [ ] No tax figure appears anywhere.

## 4. Open decisions for the team
1. Competition Phase 1 submission date.
2. Blaze plan for Cloud Functions.
3. Instalment discount rate, cap rates per type, and every default coefficient: confirm with a valuation expert.
4. Whether `/verify/:token` should require a government sign-in to be safe against the "no citizen-facing" rule.
5. Which additional areas can be covered with real public data, beyond the two seeded ones.
