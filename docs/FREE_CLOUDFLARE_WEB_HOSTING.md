# Free Lifetime Web Hosting on Cloudflare Pages

Sur Sangrah is configured for **100% free static web hosting** on **Cloudflare Pages** (no credit card required, unlimited bandwidth & requests on the Free plan).

## What Is Already Configured in This Repo

- **`app.json` (`"web": { "output": "static" }`)**: Exports a standalone static web bundle (`dist/`) with no Node.js server required.
- **`package.json` (`build:web`)**: Runs `expo export --platform web`.
- **`public/_headers`**: Automatically copied into `dist/_headers` during export. Sets:
  - `Cross-Origin-Opener-Policy: same-origin`
  - `Cross-Origin-Embedder-Policy: credentialless`
  *(Required by browsers so `expo-sqlite` Web `wa-sqlite.wasm` / OPFS storage works offline.)*
  - Long-term immutable cache headers for `/_expo/static/*` and `/assets/*`.
- **`public/_redirects`**: Automatically copied into `dist/_redirects` during export (`/* /index.html 200`) so Expo Router deep links and browser refreshes on dynamic routes (`/bhajan/[id]`, `/pdf/[id]`, etc.) never hit a 404.
- **`.github/workflows/deploy-cloudflare.yml`**: Verifies the static web export on every push to `master` and optionally auto-deploys if Cloudflare API secrets are added.

---

## Option 1: Direct Git Integration (Recommended — Zero API Tokens Needed)

1. Sign up / sign in at **https://dash.cloudflare.com** (Free plan).
2. Open **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Select the **`RajeshPatadiya/sur-sangrah`** repository.
4. Set the build settings:
   - **Project name**: `sur-sangrah` (gives `https://sur-sangrah.pages.dev` — or any available name)
   - **Production branch**: `master`
   - **Framework preset**: `None`
   - **Build command**: `npm run build:web`
   - **Build output directory**: `dist`
5. Expand **Environment variables (advanced)** and add:
   - `NODE_VERSION` = `22`
   - *(Optional, for Google Drive Sync on Web)* `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` = `<your-web-client-id>.apps.googleusercontent.com`
   - *(Optional)* `EXPO_PUBLIC_APP_NAME` = `Sur Sangrah`
6. Click **Save and Deploy**. Every future push to `master` updates your live site automatically for free.

---

## Option 2: Auto-Deploy via GitHub Actions

If you prefer GitHub Actions (`.github/workflows/deploy-cloudflare.yml`) to push `dist/` to Cloudflare Pages:

1. In Cloudflare Dashboard → **My Profile → API Tokens → Create Token** using the **Edit Cloudflare Workers** (or **Cloudflare Pages: Edit**) permission template.
2. Copy your **Account ID** from **Workers & Pages** overview sidebar.
3. In Cloudflare **Workers & Pages**, create an empty Pages project named `sur-sangrah` (or choose another name and set a GitHub repository variable `CLOUDFLARE_PROJECT_NAME`).
4. In GitHub **Settings → Secrets and variables → Actions → Secrets**, add:
   - `CLOUDFLARE_API_TOKEN`
   - `CLOUDFLARE_ACCOUNT_ID`
   - *(Optional)* `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`

---

## Enabling Google Drive Sync on Your Hosted Web URL

Once your site URL is live (for example `https://sur-sangrah.pages.dev`):

1. Open **Google Cloud Console → APIs & Services → Credentials**.
2. Open your **Web application** OAuth 2.0 Client ID (`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`).
3. Add your live origin to **Authorized JavaScript origins**:
   - `https://sur-sangrah.pages.dev`
4. Add your redirect URIs to **Authorized redirect URIs**:
   - `https://sur-sangrah.pages.dev`
   - `https://sur-sangrah.pages.dev/drive`
5. Ensure `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` is set in your Cloudflare Pages / GitHub environment variables and trigger a redeploy.

> **Security note**: Never commit `.env` or secret tokens to this public repository. Use Cloudflare Pages Environment Variables or GitHub Actions Secrets only.
