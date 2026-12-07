# Sur Sangrah — Database Bridge Server (MySQL / MongoDB / PostgreSQL)

Use this lightweight bridge when you want Sur Sangrah to store structured records in **MySQL**, **MongoDB**, or **PostgreSQL**—either standalone or paired with **Google Drive** for PDFs, audio, posters, and backups.

> Note: For **MongoDB Atlas Data API** or **PostgREST**, you can connect directly from **Settings -> Data Storage & Databases** without running this bridge.

## Quick Start

1. Install the database driver you want to use in a separate directory or alongside the server:
   - MySQL: `npm install mysql2`
   - MongoDB: `npm install mongodb`
   - PostgreSQL: `npm install pg`
2. Optionally create the schema manually using `mysql_schema.sql` or `postgres_schema.sql` (the bridge also auto-creates `ss_records` on boot).
3. Start the bridge:
   ```bash
   DB_DRIVER=mysql MYSQL_URL="mysql://user:pass@localhost:3306/sur_sangrah" API_TOKEN="my-secret-token" node server/bridge.mjs
   ```
   Or for MongoDB:
   ```bash
   DB_DRIVER=mongodb MONGODB_URI="mongodb://localhost:27017/sur_sangrah" API_TOKEN="my-secret-token" node server/bridge.mjs
   ```
   Or for PostgreSQL:
   ```bash
   DB_DRIVER=postgres POSTGRES_URL="postgres://user:pass@localhost:5432/sur_sangrah" API_TOKEN="my-secret-token" node server/bridge.mjs
   ```
4. In Sur Sangrah, open **Settings -> Data Storage & Databases**, select your mode (e.g., **Google Drive + MySQL**, **Google Drive + MongoDB**, **MySQL Only**, **MongoDB Only**, or **Individual Local SQLite Only**), enter your bridge URL and token, and tap **Test Connection** -> **Sync Now**.
