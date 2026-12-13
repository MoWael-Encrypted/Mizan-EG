# PRD Addendum 3: Free-tier operating mode
Goal: the whole platform, including AI, runs **at no cost for small-scale testing** (a few testers and a demo). This file wins over earlier files on hosting, API, scheduling and AI limits. Figures below were read from Firebase and Google pages on 13 Dec 2026 and can change, so re-check the pricing page before the demo.

## 0. Rules
1. Keep the main Firebase project (`mizan-eg`) on the **Spark (no-cost) plan**. Never upgrade it to Blaze.
2. Use the **Gemini Developer API** provider in Firebase AI Logic. The Vertex-based provider (now "Agent Platform") always needs Blaze.
3. Do not use Cloud Functions, Cloud Storage or phone/SMS authentication in the main project. They are not available on Spark.
4. Every AI feature must work without AI (manual or template fallback). When a quota runs out, the app degrades and never breaks.
5. In free testing send **only public or synthetic data** to the model. The pages read did not state how free-tier data is used, so confirm in Google's terms before sending anything real.
6. **Primary run mode is local.** The developers run the app on `localhost` against the real Firebase project. The hosted site is only for showing. Section 8 has the details.

## 1. Why Blaze must stay off
Firebase states that on a Blaze project, **all** Gemini Developer API calls become pay-as-you-go. Upgrading the main project for one feature (for example Functions) would turn the AI paid. Any need for Blaze goes in a **separate project** (section 4).

## 2. Spark limits to design for
| Service | Spark limit | Design consequence |
|---|---|---|
| Firestore reads | 50,000 per day | About 200 full valuations per day if nothing else reads. Section 3 |
| Firestore writes | 20,000 per day | Seeding and imports are fine. Avoid per-keystroke writes |
| Firestore deletes | 20,000 per day | Fine |
| Firestore storage | 1 GiB | Fine for thousands of listings |
| Firestore egress | 10 GiB per month | Fine |
| Hosting storage | 10 GB | Fine |
| Hosting transfer | 360 MB per day | Only the hosted showcase uses it. Keep the bundle reasonable and lazy-load the map and charts, but this is not critical when running locally |
| Cloud Functions | Not available | No scheduled jobs, no function-based API |
| Phone auth | Not available | No SMS MFA. Check whether authenticator-app MFA is available on Spark before promising it |
| Gemini API (free tier) | Limits are per **project**, vary by model and are not guaranteed. The numbers are on the AI Studio rate-limit page | Section 5 |
| Firebase AI Logic per-user limit | Default 100 requests per minute per user | Not the bottleneck. The project-wide free limit is |

## 3. Firestore read budget
- The local app uses the **real project** by default. Use the **Firebase Emulator Suite** (no quota) for automated tests, Security Rules tests, the accuracy evaluation and any seed experiments. A switch `VITE_USE_EMULATOR` selects the target.
- Seed the real project **once**. Document the seed command. Do not re-seed on every deploy.
- **No real-time listeners** (`onSnapshot`) on lists or listings, because every update counts as a read. Use one-off reads. A single listener on the open valuation document is allowed.
- Enable Firestore **persistent local cache**. Cached reads do not count.
- Config `config/limits.listingsPerQuery` (default 120). The engine needs 8 to 15 comparables, so 120 candidates is enough. Do not load 200 or more.
- **Cell cache:** cache candidate listings per geohash cell in memory and IndexedDB for 24 hours. A second valuation in the same area costs zero reads.
- Fetch **both deals (sale and rent) in one query per cell** and split them in code, so a dual valuation (A1) does not read twice.
- Map and dashboard read only `zoneStats`, `buildingStats` and `limit(20)` lists. Never full collections.
- `usage/{yyyy-mm-dd}` counter: increment once per valuation and import with an **estimated** read count. The admin screen shows "estimated reads today of 50,000". Above 80%, show a banner and block heavy actions (bulk import, evaluation). The Firebase console shows the real figure.
- Heavy jobs run **locally** with the Admin SDK or on exported JSON, not from the browser: the accuracy evaluation (A9), zone statistics recomputation, calibration scripts.

## 4. Replacing Cloud Functions
- **F18 scheduled refresh:** becomes an admin-run script (`npm run refresh:stats`) that recomputes `zoneStats` and `buildingStats` and flags stale zones. The admin screen shows the last run time and a "stats are N days old" warning. A scheduled version needs Blaze and is out of scope here.
- **F17 external API** (required in competition Phase 2): a small Node service that uses the shared `src/engine` package and reads Firestore through the Admin SDK. It **runs locally by default** (`npm run api`), with the service-account key in a git-ignored `.env`. API keys are hashed in Firestore, with a per-key rate limit and a response cache.
- If the organizers must call the API remotely, it needs a public URL: a tunnel from the local machine, or a free-tier host. Ask the organizers whether a recorded or local demonstration is acceptable before choosing. If a host is used, check its free limits and sleep behaviour.
- If the team prefers Firebase Functions for the API, put it in a **separate Firebase project** on Blaze with a budget alert, and keep `mizan-eg` on Spark. Budget alerts notify you but may not stop spending, so keep the API small and protected by keys and rate limits.
- Decide this before competition Phase 2 (10 January).

## 5. AI under the free tier
- Model name stays in `config/ai.model`. Choose a fast, lightweight model for extraction and briefs. Check its free limits on the AI Studio rate-limit page.
- **Few calls:**
  - One call per task. No AI wording for Ask the market (templates only).
  - Case brief is generated once per facts version and cached by hash. Reopening does not call again. "Regenerate" is rate-limited.
  - Spreadsheet import is one call. A saved import template needs none.
  - "Today's insights" is generated **once per day per entity**, stored in `insights/{yyyy-mm-dd}`, and read by everyone.
  - The command bar calls the model only on Enter, never while typing.
- **Result cache:** cache AI results by hash of (task, prompt version, input) in IndexedDB. Identical input never spends a call twice. Do not share this cache across users.
- **App-level budget:** `config/ai.limits` holds per-user and project-wide daily call counts (suggested start: 30 per user, and a project total set below the free limit). Counters live in `aiUsage/{yyyy-mm-dd}`. When exceeded, show "AI quota reached, manual mode" and keep working.
- **Handle HTTP 429:** one retry with backoff, then degrade to the fallback and show a notice.
- **Demo preparation:** run the scripted demo the day before to check quota, and keep the fixtures from `tests/ai/fixtures/`. If the AI is unavailable during the demo, the fallbacks keep every screen working. A cached result must carry a "from cache" badge, and must never be presented as a live call.
- The admin AI panel (Addendum 2, section 1) shows calls today against the configured limits.

## 6. Other free-service notes
- **OpenStreetMap tiles:** fine for small testing with attribution visible. Do not rely on the public tile server for a large audience.
- **OSM point-of-interest enrichment (F25):** run it as an offline script at seed time and cache the result in `poi`. Never call Overpass from a valuation.
- **Authentication:** email and password only.

## 7. Acceptance
- [ ] `mizan-eg` stays on Spark. No Functions, Storage or phone auth code is deployed to it.
- [ ] A valuation in an already-cached cell causes no Firestore reads (check on the emulator).
- [ ] 100 consecutive valuations stay under 30,000 estimated reads.
- [ ] No `onSnapshot` on lists or listings.
- [ ] With the AI quota set to zero, every screen works with fallbacks and shows "manual mode".
- [ ] The admin screen shows estimated reads and AI calls today.
- [ ] The app starts on `localhost` against the real project, and with `VITE_USE_EMULATOR=true` against the emulator.
- [ ] App Check works locally with a registered debug token, and on the hosted site with the production provider.
- [ ] Lists and queries do not run twice in development (checked with React StrictMode on).
- [ ] The hosted site deploys with `firebase deploy --only hosting` and needs no other deployment.
- [ ] `npm run refresh:stats` works and the admin screen shows its last run time.

## 8. Local-run mode (hosted site for showing only)
- **Targets:** `.env.local` holds the Firebase web config and `VITE_USE_EMULATOR`. Never commit `.env*` files or service-account keys. Provide `.env.example`.
- **Same project, shared quota.** The local app and the hosted site use the same Firebase project, so they share the Firestore read limit and the AI free limit. Showing visitors cost very little, but count them in the usage counter.
- **App Check on localhost:** enforced App Check blocks `localhost` unless a **debug token** is registered in the Firebase console (App Check, then the app, then debug tokens). Document the steps in the README. The hosted site uses the production provider. Do not turn enforcement off to make local work.
- **Auth:** `localhost` is an authorized domain by default. Add the hosted domain too.
- **StrictMode doubles effects in development.** Use TanStack Query (which deduplicates), the persistent Firestore cache and the cell cache from section 3, so development does not burn reads. Check the usage counter after a normal day of work.
- **Deploy the showcase** with `firebase deploy --only hosting`. Do not deploy Functions or Storage.
- **Showcase safety:** the hosted site uses demo accounts and synthetic data only. Show the "Demo data" badge and the AI quota status. Before a showing, check the estimated reads and AI calls for the day.
- **Local API (F17):** see section 4. Documentation (OpenAPI file) and a sample `curl` script live in `docs/api/`.

