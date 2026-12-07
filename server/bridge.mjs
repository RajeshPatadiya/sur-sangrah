/**
 * Sur Sangrah — Reference REST Bridge for MySQL, MongoDB, or PostgreSQL
 *
 * Implements:
 *   GET  /api/v1/health
 *   GET  /api/v1/records/:collectionOrTable?since=ISO
 *   GET  /api/v1/records/:collectionOrTable/:entityId
 *   PUT  /api/v1/records/:collectionOrTable/:entityId
 *
 * Configure via environment variables:
 *   PORT=4000
 *   API_TOKEN=replace-with-strong-token
 *   DB_DRIVER=mysql | mongodb | postgres
 *   MYSQL_URL=mysql://user:pass@localhost:3306/sur_sangrah
 *   MONGODB_URI=mongodb://localhost:27017/sur_sangrah
 *   POSTGRES_URL=postgres://user:pass@localhost:5432/sur_sangrah
 */
import http from 'node:http';

const PORT = Number(process.env.PORT || 4000);
const API_TOKEN = process.env.API_TOKEN || '';
const DB_DRIVER = process.env.DB_DRIVER || 'mysql';

async function createDriver() {
  if (DB_DRIVER === 'mysql') {
    const mysql = await import('mysql2/promise');
    const pool = mysql.createPool(process.env.MYSQL_URL);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ss_records (
        entity_type VARCHAR(64) NOT NULL,
        entity_id VARCHAR(64) NOT NULL,
        version INT NOT NULL DEFAULT 1,
        updated_at VARCHAR(40) NOT NULL,
        deleted_at VARCHAR(40) NULL,
        checksum VARCHAR(128) NULL,
        remote_revision VARCHAR(128) NOT NULL,
        payload JSON NOT NULL,
        PRIMARY KEY (entity_type, entity_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    return {
      async upsert(collection, id, doc) {
        const rev = doc.remoteRevision || `mysql_v${doc.version}_${doc.updatedAt}`;
        await pool.query(
          `INSERT INTO ss_records (entity_type, entity_id, version, updated_at, deleted_at, checksum, remote_revision, payload)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE version=VALUES(version), updated_at=VALUES(updated_at), deleted_at=VALUES(deleted_at), checksum=VALUES(checksum), remote_revision=VALUES(remote_revision), payload=VALUES(payload)`,
          [doc.entityType || collection, id, doc.version || 1, doc.updatedAt, doc.deletedAt || null, doc.checksum || null, rev, JSON.stringify(doc.payload || {})]
        );
        return { remoteId: id, remoteRevision: rev };
      },
      async get(collection, id) {
        const [rows] = await pool.query(
          'SELECT * FROM ss_records WHERE entity_type = ? AND entity_id = ? LIMIT 1',
          [collection, id]
        );
        const r = rows[0];
        if (!r) return null;
        return {
          entityType: r.entity_type,
          entityId: r.entity_id,
          version: r.version,
          updatedAt: r.updated_at,
          deletedAt: r.deleted_at,
          checksum: r.checksum,
          remoteRevision: r.remote_revision,
          payload: typeof r.payload === 'string' ? JSON.parse(r.payload) : r.payload,
        };
      },
      async list(collection, since) {
        const sql = since
          ? 'SELECT * FROM ss_records WHERE entity_type = ? AND updated_at >= ? ORDER BY updated_at DESC LIMIT 500'
          : 'SELECT * FROM ss_records WHERE entity_type = ? ORDER BY updated_at DESC LIMIT 500';
        const [rows] = await pool.query(sql, since ? [collection, since] : [collection]);
        return rows.map((r) => ({
          entityType: r.entity_type,
          entityId: r.entity_id,
          version: r.version,
          updatedAt: r.updated_at,
          deletedAt: r.deleted_at,
          checksum: r.checksum,
          remoteRevision: r.remote_revision,
          payload: typeof r.payload === 'string' ? JSON.parse(r.payload) : r.payload,
        }));
      },
    };
  }

  if (DB_DRIVER === 'mongodb') {
    const { MongoClient } = await import('mongodb');
    const client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    const db = client.db();
    return {
      async upsert(collection, id, doc) {
        const rev = doc.remoteRevision || `mongo_v${doc.version}_${doc.updatedAt}`;
        await db.collection(collection).updateOne(
          { entityId: id },
          { $set: { ...doc, entityId: id, remoteRevision: rev } },
          { upsert: true }
        );
        return { remoteId: id, remoteRevision: rev };
      },
      async get(collection, id) {
        return db.collection(collection).findOne({ entityId: id });
      },
      async list(collection, since) {
        const filter = since ? { updatedAt: { $gte: since } } : {};
        return db.collection(collection).find(filter).limit(500).toArray();
      },
    };
  }

  if (DB_DRIVER === 'postgres') {
    const pg = await import('pg');
    const pool = new pg.default.Pool({ connectionString: process.env.POSTGRES_URL });
    await pool.query(`
      CREATE TABLE IF NOT EXISTS public.ss_records (
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL,
        deleted_at TEXT NULL,
        checksum TEXT NULL,
        remote_revision TEXT NOT NULL,
        payload JSONB NOT NULL,
        PRIMARY KEY (entity_type, entity_id)
      );
    `);
    return {
      async upsert(collection, id, doc) {
        const rev = doc.remoteRevision || `pg_v${doc.version}_${doc.updatedAt}`;
        await pool.query(
          `INSERT INTO public.ss_records (entity_type, entity_id, version, updated_at, deleted_at, checksum, remote_revision, payload)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (entity_type, entity_id) DO UPDATE SET
             version = EXCLUDED.version, updated_at = EXCLUDED.updated_at, deleted_at = EXCLUDED.deleted_at,
             checksum = EXCLUDED.checksum, remote_revision = EXCLUDED.remote_revision, payload = EXCLUDED.payload`,
          [doc.entityType || collection, id, doc.version || 1, doc.updatedAt, doc.deletedAt || null, doc.checksum || null, rev, doc.payload || {}]
        );
        return { remoteId: id, remoteRevision: rev };
      },
      async get(collection, id) {
        const res = await pool.query(
          'SELECT * FROM public.ss_records WHERE entity_type = $1 AND entity_id = $2 LIMIT 1',
          [collection, id]
        );
        const r = res.rows[0];
        if (!r) return null;
        return {
          entityType: r.entity_type,
          entityId: r.entity_id,
          version: r.version,
          updatedAt: r.updated_at,
          deletedAt: r.deleted_at,
          checksum: r.checksum,
          remoteRevision: r.remote_revision,
          payload: r.payload,
        };
      },
      async list(collection, since) {
        const res = since
          ? await pool.query('SELECT * FROM public.ss_records WHERE entity_type = $1 AND updated_at >= $2 ORDER BY updated_at DESC LIMIT 500', [collection, since])
          : await pool.query('SELECT * FROM public.ss_records WHERE entity_type = $1 ORDER BY updated_at DESC LIMIT 500', [collection]);
        return res.rows.map((r) => ({
          entityType: r.entity_type,
          entityId: r.entity_id,
          version: r.version,
          updatedAt: r.updated_at,
          deletedAt: r.deleted_at,
          checksum: r.checksum,
          remoteRevision: r.remote_revision,
          payload: r.payload,
        }));
      },
    };
  }

  throw new Error(`Unsupported DB_DRIVER: ${DB_DRIVER}`);
}

const driver = await createDriver();

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-api-key');
  res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, POST, OPTIONS');
  if (req.method === 'OPTIONS') {
    res.writeHead(204).end();
    return;
  }

  if (API_TOKEN) {
    const auth = req.headers.authorization?.replace(/^Bearer\s+/i, '') || req.headers['x-api-key'];
    if (auth !== API_TOKEN) {
      res.writeHead(401, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'Unauthorized' }));
      return;
    }
  }

  const url = new URL(req.url || '/', `http://${req.headers.host}`);
  if (url.pathname === '/api/v1/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: true, driver: DB_DRIVER }));
    return;
  }

  const parts = url.pathname.split('/').filter(Boolean);
  // /api/v1/records/:collection(/:id)
  if (parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'records' && parts[3]) {
    const collection = decodeURIComponent(parts[3]);
    const entityId = parts[4] ? decodeURIComponent(parts[4]) : null;

    if (req.method === 'GET' && entityId) {
      const record = await driver.get(collection, entityId);
      if (!record) {
        res.writeHead(404, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'Not found' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ record }));
      return;
    }

    if (req.method === 'GET' && !entityId) {
      const since = url.searchParams.get('since') || undefined;
      const records = await driver.list(collection, since);
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ records }));
      return;
    }

    if (req.method === 'PUT' && entityId) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const saved = await driver.upsert(collection, entityId, body);
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(saved));
      return;
    }
  }

  res.writeHead(404, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'Route not found' }));
});

server.listen(PORT, () => {
  console.log(`Sur Sangrah DB Bridge (${DB_DRIVER}) listening on http://0.0.0.0:${PORT}`);
});
