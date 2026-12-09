# Free Lifetime Web Hosting on Cloudflare (Workers Static Assets / Pages)

Sur Sangrah is configured for **100% free static web hosting** on **Cloudflare** (no credit card required, unlimited static asset requests & bandwidth on the Free plan).

## What Is Already Configured in This Repo

- **`wrangler.jsonc`**: Configures Cloudflare Workers Static Assets (`"directory": "./dist"`, `"not_found_handling": "single-page-application"`) with zero Worker compute script so every request is served as a free static asset and dynamic routes (`/bhajan/[id]`, `/pdf/[id]`, etc.) never 404.
- **`app.json` (`"web": { "output": "static" }`)**: Exports a standalone static web bundle (`dist/`) with no Node.js server required.
- **`package.json` (`build:web`)**: Runs `expo export --platform web`.
- **`public/_headers`**: Automatically copied into `dist/_headers` during export. Sets:
  - `Cross-Origin-Opener-Policy: same-origin`
  - `Cross-Origin-Embedder-Policy: credentialless`
  *(Required by browsers so `expo-sqlite` Web `wa-sqlite.wasm` / OPFS storage works offline.)*
  - Long-term immutable cache headers for `/_expo/static/*` and `/assets/*`.
- **`.github/workflows/deploy-cloudflare.yml`**: Verifies the static web export on every push to `master` and optionally deploys via Wrangler if Cloudflare API secrets are configured in GitHub.

---

## Option 1: Cloudflare Dashboard Git Integration (Recommended — Zero API Tokens Needed)

When you click **Workers & Pages → Create → Continue with GitHub** in Cloudflare Dashboard:

1. Select **`RajeshPatadiya/sur-sangrah`** with **Production branch** = `master`.
2. Under **Settings → Builds → Build configuration**, set:
   - **Root directory**: `/` *(important: leave at `/` — do NOT set `/dist`, because `package.json` and `wrangler.jsonc` live at the repo root)*
   - **Build command**: `npm run build:web`
   - **Deploy command**: `npx wrangler deploy`
3. Under **Build variables and secrets** (inside **Settings → Builds**, not only Runtime variables):
   - `NODE_VERSION` = `22` *(with no trailing spaces)*
   - *(Optional, for Google Drive Sync on Web)* `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` = `<your-web-client-id>.apps.googleusercontent.com`
   - *(Optional)* `EXPO_PUBLIC_APP_NAME` = `Sur Sangrah`
4. Click **Deploy**. Cloudflare runs `npm install` → `npm run build:web` → `npx wrangler deploy` and serves `./dist` on `https://sur-sangrah.<your-subdomain>.workers.dev` for free.

*(If you instead create a **Cloudflare Pages** project via the "Pages" tab at the bottom of Create, set Build command = `npm run build:web`, Build output directory = `dist`, and `NODE_VERSION` = `22`.)*

---

## Option 2: Auto-Deploy via GitHub Actions

If you prefer GitHub Actions (`.github/workflows/deploy-cloudflare.yml`) to deploy via Wrangler:

1. In Cloudflare Dashboard → **My Profile → API Tokens → Create Token** using the **Edit Cloudflare Workers** template.
2. Copy your **Account ID** from the **Workers & Pages** overview sidebar.
3. In GitHub **Settings → Secrets and variables → Actions → Secrets**, add:
   - `CLOUDFLARE_API_TOKEN`
   - `CLOUDFLARE_ACCOUNT_ID`
   - *(Optional)* `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`

---

## Enabling Google Drive Sync on Your Hosted Web URL

Once your site URL is live (for example `https://sur-sangrah.<subdomain>.workers.dev` or `https://sur-sangrah.pages.dev`):

1. Open **Google Cloud Console → APIs & Services → Credentials**.
2. Open your **Web application** OAuth 2.0 Client ID (`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`).
3. Add your live origin to **Authorized JavaScript origins** (without trailing slash).
4. Add your redirect URIs to **Authorized redirect URIs**:
   - `https://<your-live-domain>`
   - `https://<your-live-domain>/drive`
5. Ensure `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` is set in **Build variables** (not only Runtime variables) and trigger a redeploy.

> **Security note**: Never commit `.env` or secret tokens to this public repository. Use Cloudflare Build Variables or GitHub Actions Secrets only.
