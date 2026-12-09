# Central Cloud Database, Admin Panel & Access Packages Setup

Sur Sangrah supports a **100% free central Cloudflare D1 database** shared across **Web, Android, and iOS**, with:
- Centralized common app configuration (app name, announcement banner, default theme/accent/font, registration rules, maintenance mode)
- End-user registration + **Admin approval workflow**
- **Master Access Packages (RBAC)** to control which modules, menus, capabilities (`Create/Edit`, `Delete`, `Export`, `Master Edit`), and category data each user can see and use
- In-app **Admin Control Panel** (`/admin`) available exclusively to signed-in Admins

> **Security**: Never commit passwords, `AUTH_TOKEN_SECRET`, or D1 database IDs into git. Configure them strictly as **Cloudflare Worker Secrets / Build Variables**.

---

## 1. Create Free Cloudflare D1 Database (One-Time Setup)

1. Open [Cloudflare Dashboard](https://dash.cloudflare.com) → **Storage & Databases → D1 SQL Database → Create**.
2. Name it `sur-sangrah-db` (Free tier: 5 GB storage, 5M reads/day, 100K writes/day).
3. Copy its **Database ID** (UUID).

---

## 2. Configure Your `sur-sangrah` Worker in Cloudflare Dashboard

Open **Workers & Pages → `sur-sangrah` → Settings**:

### A. Build Configuration (`Settings → Builds`)
- **Root directory**: `/`
- **Build command**: `npm run build:web`
- **Deploy command**: `npm run deploy:cloudflare`
- **Build variables and secrets**:
  - `NODE_VERSION` = `22`
  - `CLOUDFLARE_D1_DATABASE_ID` = `<paste your D1 Database ID>`
  - *(Optional)* `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` = `<your web OAuth client ID>`

### B. Worker Runtime Secrets (`Settings → Variables and secrets`)
Add these as **Secret** variables (never plaintext in git):
- `ADMIN_BOOTSTRAP_EMAIL` = your admin email
- `ADMIN_BOOTSTRAP_USERNAME` = your admin username
- `ADMIN_BOOTSTRAP_PASSWORD` = your admin password *(hashed with PBKDF2-SHA256 on first request)*
- `AUTH_TOKEN_SECRET` = a long random string (e.g., 32+ characters for signing session tokens)

Trigger a deployment from **Deployments** (or push to `master`). Tables, default access packages, and your Admin user bootstrap automatically on the first request.

---

## 3. Connect Android & iOS Apps to the Same Central Database

All platforms default to `https://sur-sangrah.patadiya-rajesh2013.workers.dev` (override with `EXPO_PUBLIC_CLOUD_API_URL`).

1. Sign in as Admin on Web, Android, or iOS.
2. Open **More → Admin Control Panel → Master Data → Push Local -> Cloud** to upload your Categories, Bhajans, Raags, Prahars, Events, Music & Performance Lists to Cloudflare D1.
3. New users can tap **Request Access** on the login screen; their account stays in `pending` until Admin opens **Admin Control Panel → Users**, assigns an **Access Package**, and taps **Approve**.
