# SlabOrRaw

SlabOrRaw is a personal side project for Colin McCracken: a mobile-first PSA grading ROI and submission assistant for sports cards and Pokémon TCG. It is not affiliated with Ripz, PSA, Topps, Panini, or The Pokémon Company.

Upload a photo (or paste card details). The app identifies the card, pulls **live** Raw / PSA 9 / PSA 10 comps, calculates grading ROI from your fee settings, and gives a **GRADE / BORDERLINE / SELL RAW** verdict. It does **not** pre-grade physical condition.

Live site: [https://cmack95953.github.io/slaborraw/](https://cmack95953.github.io/slaborraw/)

Until the Worker is deployed, open [https://cmack95953.github.io/slaborraw/?demo=1](https://cmack95953.github.io/slaborraw/?demo=1) and choose **View example data**. Demo cards are labeled **EXAMPLE DATA**.

## Architecture

- **Frontend:** Vite + React + TypeScript + Tailwind, deployed to GitHub Pages at `/slaborraw/`.
- **Backend:** Cloudflare Worker `slaborraw-api` in `/worker`. It holds secrets and calls the xAI Responses API. Identify uses `IDENTIFY_MODEL` (default `grok-4.20-0309-non-reasoning`). Checklist and comps run in parallel on `RESEARCH_MODEL`. The Worker streams NDJSON stages back to the phone.
- **Passcode gate:** the UI sends `X-App-Passcode`. The Worker returns 401 for a wrong passcode. A correct passcode is remembered on the device for 30 days.

Prices come only from real sold listings of the exact card, parallel, and grade. If those sales are missing, the app shows **No sales found**. It never estimates a price.

The app opens on **Home**. Search any card, look up a cert number, or tap **Scan cards**. The camera starts only on the Scan tab. Bottom navigation is Home, Scan, Opportunities, Collection, and Settings.

**Opportunities** finds NFL, NBA, and MLB cards of watched players listed on eBay at least 20% under recent exact sales of that same card. A comp is the average of at least 2 real sales from the last 180 days with the same year, set, parallel, serial run, and grade. Raw comps only use raw sales. PSA 10 comps only use PSA 10 sales. Listings under $200 including shipping are skipped. If those sales are missing, the card does not appear. The scanner never uses a multiplier, a nearby parallel, or an AI price.

Default names live in [`src/config/opportunityPlayers.ts`](src/config/opportunityPlayers.ts). The tab can also add or remove players on the phone. Active listings use the official eBay Browse API. That needs a **production** keyset: `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET`, and `EBAY_ENV=production`. Sandbox keys cannot see live $200 cards. Public eBay search and sold pages block the Worker and other cloud IPs, so Deals does not scrape those pages for the whole watchlist. Sold comps use Marketplace Insights when eBay has enabled that restricted API on the keyset. Otherwise the iPhone app may fetch a few sold pages for cards that already loaded from Browse. If eBay challenges the phone, scanning stops. The feed caches for 12 minutes. Redeploy the Worker after pulling Opportunities changes.

Cert lookup uses the PSA public API when `PSA_API_TOKEN` is set. A PSA token is optional: without it, the Worker reads the public cert page and can fall back to xAI web search. CGC, BGS/Beckett, SGC, and TAG use their public verification pages, then the same search fallback. Missing certs show **Cert not found**.

## Local development

```bash
npm install
npm run dev
```

The Vite app runs at `http://localhost:5173/slaborraw/`.

```bash
npm test
npm run lint
npm run build
```

To talk to a local Worker:

```bash
cd worker
npm install
cp .dev.vars.example .dev.vars   # fill in XAI_API_KEY and APP_PASSCODE
npx wrangler dev
```

Then create a root `.env.local`:

```bash
VITE_API_URL=http://localhost:8787
```

## Point the frontend at the Worker

Edit **one** of these:

1. `DEFAULT_API_URL` in [`src/config.ts`](src/config.ts)
2. `VITE_API_URL` at build time (GitHub Actions env, or `.env.local`)

Default placeholder:

```
https://slaborraw-api.YOUR_SUBDOMAIN.workers.dev
```

After you know your workers.dev subdomain, set that URL and push to `main` so Pages rebuilds.

## Deploy the Worker

Do this yourself; the frontend deploy does not publish the Worker.

```bash
cd worker
npm install
npx wrangler secret put XAI_API_KEY
npx wrangler secret put APP_PASSCODE
npx wrangler secret put PSA_API_TOKEN
npx wrangler deploy
```

`wrangler.toml` sets:

```toml
[vars]
IDENTIFY_MODEL = "grok-4.20-0309-non-reasoning"
RESEARCH_MODEL = "grok-4.20-0309-non-reasoning"
MODEL = "grok-4.20-0309-non-reasoning"
```

The Worker first identifies the card with a vision call and no web search, then runs checklist verification, raw comps, and PSA 9/10 comps in parallel. It streams stages as NDJSON. Do not add a `[limits] cpu_ms` block on the Cloudflare free plan.

Prices refresh only when you tap **Refresh prices** in Collection or **Refresh price** on a card. There is no cron. Each refresh looks up the held grade only, runs at concurrency 3, and stops at 300 refreshes per day. Refreshing more than 25 cards asks for confirmation and shows an estimate of about $0.015 per card.

After pulling Worker changes, redeploy the Worker.

`PSA_API_TOKEN` is optional. Generate it at [psacard.com/publicapi](https://www.psacard.com/publicapi) and store it with `npx wrangler secret put PSA_API_TOKEN`. PSA lookups work without the token, but the official API is more reliable. eBay listing images for manual adds use the existing `EBAY_CLIENT_ID` and `EBAY_CLIENT_SECRET` application keys.

Opportunities needs those same application keys, from a **Production** keyset if you want live listings:

```bash
cd worker
npx wrangler secret put EBAY_CLIENT_ID
npx wrangler secret put EBAY_CLIENT_SECRET
```

`EBAY_CLIENT_ID` is the App ID. `EBAY_CLIENT_SECRET` is the Cert ID. `EBAY_RU_NAME` is only required for selling / Connect eBay, not for Opportunities search. Enable the Buy Browse API on the keyset. Marketplace Insights is optional and improves sold comps on the Worker.

## History sync

History stays in IndexedDB if sync is down. Cloud backup uses the existing KV namespace `SLABORRAW_KV`. Records are stored as `h:<syncKeyHash>:<id>` and thumbnails as `t:<syncKeyHash>:<id>`. The sync key is hashed before it is used in those keys. Writes happen only when a record is created or changed.

```bash
cd worker
npx wrangler deploy
```

CORS is limited to `https://cmack95953.github.io`, localhost, and the Capacitor origins `capacitor://localhost` and `https://localhost`. Uploads are size-limited; the browser compresses photos to about 2048px JPEG first.

## iPhone TestFlight

The iOS app is Capacitor 8. It bundles the web build and talks to the same Worker. Bundle id: `com.colinmccracken.slaborraw`. App name: SlabOrRaw.

Builds run in GitHub Actions on a macOS runner. Copy `ios/ci/slaborraw-testflight.yml` to `ripz-gg/.github/workflows/slaborraw-testflight.yml`. That workflow checks out this repo and uses the App Store Connect and distribution-certificate secrets already stored on ripz-gg. Redeploy the Worker after the CORS change in `worker/wrangler.toml`.

Colin still has to do these App Store Connect steps by hand:

1. Open [App Store Connect](https://appstoreconnect.apple.com) and sign in.
2. If the bundle id is not registered yet: open [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list), click **+**, choose **App IDs**, continue, choose **App**, and register explicit id `com.colinmccracken.slaborraw` named `SlabOrRaw`.
3. In App Store Connect, open **Apps**, click **+**, then **New App**.
4. Choose **iOS**, name `SlabOrRaw`, primary language English (U.S.), bundle id `com.colinmccracken.slaborraw`, SKU `com.colinmccracken.slaborraw`, and Full Access. Create the app.
5. After the first TestFlight upload finishes processing, open the SlabOrRaw app, then **TestFlight**.
6. Under **Internal Testing**, create a group if needed, click **+** beside Testers, and add Colin's App Store Connect user.
7. On the iPhone, install **TestFlight**, open the invite, and install SlabOrRaw.

## eBay listing

Listing stays off until these Worker secrets exist: `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET`, and `EBAY_RU_NAME`. `EBAY_ENV` is `sandbox` until you switch it to `production`.

1. Sign in at [developer.ebay.com](https://developer.ebay.com) and open **Application Keys**.
2. Create a keyset for Sandbox first. Copy the App ID, Cert ID, and Dev ID. The App ID is `EBAY_CLIENT_ID`. The Cert ID is `EBAY_CLIENT_SECRET`.
3. Next to the App ID, open **User Tokens**.
4. If there is no redirect URL, create a RuName. Set the accept URL and the redirect URL to `https://slaborraw-api.ripz-prototypes.workers.dev/ebay/callback`.
5. Copy the RuName value. That value, not the callback URL, is `EBAY_RU_NAME`.
6. Store the three secrets:
   ```bash
   cd worker
   npx wrangler secret put EBAY_CLIENT_ID
   npx wrangler secret put EBAY_CLIENT_SECRET
   npx wrangler secret put EBAY_RU_NAME
   ```
7. Redeploy the Worker. In SlabOrRaw Settings, tap **Connect eBay** and approve access.
8. Create shipping, payment, and return policies in eBay Seller Hub, plus at least one inventory location. The confirm sheet lists those policies. Nothing publishes until you tap **Publish listing**.
9. Repeat the keyset and RuName steps for Production, then set `EBAY_ENV = "production"` and redeploy. Deals cannot show live listings until those production keys are on the Worker. Get them at [developer.ebay.com](https://developer.ebay.com) → **Application Keys** → Production keyset. The App ID is `EBAY_CLIENT_ID`. The Cert ID is `EBAY_CLIENT_SECRET`. If the production keyset is disabled, finish the marketplace account-deletion compliance prompt on that page. Production Browse API access can also require eBay's Application Growth Check. Marketplace Insights, the official sold-history API, is limited release and is not open to most new apps.

## GitHub Pages

Every push to `main` runs `.github/workflows/pages.yml`, which builds the static app and deploys it with `actions/configure-pages` (`enablement: true`) and `actions/deploy-pages`.

GitHub does not allow the Actions `GITHUB_TOKEN` to create a Pages site on a brand-new repository. If the first deploy fails with `Create Pages site failed. Resource not accessible by integration`, enable Pages once:

1. Open **Settings → Pages**
2. Set **Source** to **GitHub Actions**
3. Re-run the **Deploy GitHub Pages** workflow

After that one-time switch, later pushes to `main` deploy automatically.
