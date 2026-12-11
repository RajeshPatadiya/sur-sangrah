import { APP_CONFIG, DEFAULT_DRIVE_STRUCTURE, type DriveFolderConfig } from '../src/config/appConfig';
import type { CloudMasterDriveStatus, CloudUser, EffectivePermissions } from '../src/types/models';
import { decryptSecret, encryptSecret, signAuthToken, verifyAuthToken } from './crypto';
import type { D1DatabaseLike, WorkerEnv } from './types';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS,
    },
  });
}

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export interface RawMasterDriveRow {
  id: string;
  email: string;
  display_name: string;
  photo_url: string | null;
  root_folder_id: string | null;
  root_folder_name: string;
  quota_limit_bytes: number | null;
  quota_used_bytes: number | null;
  scopes_json: string;
  folder_map_json: string;
  encrypted_access_token: string | null;
  encrypted_refresh_token: string | null;
  token_expires_at: string | null;
  status: 'connected' | 'disconnected' | 'expired';
  connected_at: string | null;
  last_synced_at: string | null;
  updated_at: string;
  updated_by: string | null;
}

function scopeArrayIncludesRead(scopes: string[]): boolean {
  return scopes.some(
    (s) =>
      s === 'https://www.googleapis.com/auth/drive.readonly' ||
      s === 'https://www.googleapis.com/auth/drive'
  );
}

export function mapMasterDriveRow(row: RawMasterDriveRow | null): CloudMasterDriveStatus | null {
  if (!row) return null;
  const scopes = parseJsonSafe<string[]>(row.scopes_json, []);
  const folderMap = parseJsonSafe<Record<string, string>>(row.folder_map_json, {});
  const isConnected = row.status === 'connected' && Boolean(row.encrypted_access_token || row.encrypted_refresh_token);
  return {
    connected: isConnected,
    email: row.email || '',
    displayName: row.display_name || row.email || 'Master Google Drive',
    photoUrl: row.photo_url ?? null,
    rootFolderId: row.root_folder_id ?? null,
    rootFolderName: row.root_folder_name || 'Sur Sangrah',
    quotaLimitBytes: row.quota_limit_bytes ?? null,
    quotaUsedBytes: row.quota_used_bytes ?? null,
    hasDirectReadScope: scopeArrayIncludesRead(scopes),
    hasRefreshToken: Boolean(row.encrypted_refresh_token),
    folderMap,
    status: isConnected ? 'connected' : row.status === 'expired' ? 'expired' : 'disconnected',
    connectedAt: row.connected_at ?? null,
    lastSyncedAt: row.last_synced_at ?? null,
    tokenExpiresAt: row.token_expires_at ?? null,
    updatedAt: row.updated_at,
  };
}

export async function getMasterDriveStatus(db: D1DatabaseLike): Promise<CloudMasterDriveStatus | null> {
  try {
    const row = await db
      .prepare(`SELECT * FROM cloud_master_drive WHERE id = 'master' LIMIT 1`)
      .first<RawMasterDriveRow>();
    return mapMasterDriveRow(row);
  } catch {
    return null;
  }
}

function getServerGoogleOAuthConfig(reqUrl: URL, env: WorkerEnv) {
  const clientId = (env.GOOGLE_OAUTH_CLIENT_ID || '').trim();
  const clientSecret = (env.GOOGLE_OAUTH_CLIENT_SECRET || '').trim();
  const redirectUri =
    (env.GOOGLE_OAUTH_REDIRECT_URI || '').trim() ||
    `${reqUrl.origin}/api/admin/drive/oauth/callback`;
  return {
    clientId,
    clientSecret,
    redirectUri,
    configured: Boolean(clientId && clientSecret),
  };
}

async function resolveMasterDriveAccessToken(
  db: D1DatabaseLike,
  env: WorkerEnv,
  signingSecret: string
): Promise<{ token: string; row: RawMasterDriveRow } | { error: Response }> {
  const row = await db
    .prepare(`SELECT * FROM cloud_master_drive WHERE id = 'master' LIMIT 1`)
    .first<RawMasterDriveRow>();

  if (!row || row.status === 'disconnected' || (!row.encrypted_access_token && !row.encrypted_refresh_token)) {
    return {
      error: json(
        { error: 'Admin Master Google Drive is not connected yet. Connect it in Admin Panel -> Drive & Sync.' },
        404
      ),
    };
  }

  const expiresAtMs = row.token_expires_at ? Date.parse(row.token_expires_at) : 0;
  const needsRefresh = !row.encrypted_access_token || (expiresAtMs > 0 && Date.now() >= expiresAtMs - 60_000);

  if (!needsRefresh && row.encrypted_access_token) {
    try {
      const token = await decryptSecret(row.encrypted_access_token, signingSecret);
      if (token) return { token, row };
    } catch {
      // Fall through to refresh or error
    }
  }

  if (row.encrypted_refresh_token) {
    try {
      const refreshToken = await decryptSecret(row.encrypted_refresh_token, signingSecret);
      const clientId = (
        env.GOOGLE_OAUTH_CLIENT_ID ||
        env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ||
        env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ||
        env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
        ''
      ).trim();

      if (clientId && refreshToken) {
        const body = new URLSearchParams({
          client_id: clientId,
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
        });
        if (env.GOOGLE_OAUTH_CLIENT_ID && env.GOOGLE_OAUTH_CLIENT_SECRET) {
          body.set('client_secret', env.GOOGLE_OAUTH_CLIENT_SECRET.trim());
        }
        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body.toString(),
        });

        if (tokenRes.ok) {
          const data = (await tokenRes.json()) as {
            access_token: string;
            expires_in?: number;
            scope?: string;
          };
          const now = new Date().toISOString();
          const newExpiresAt = new Date(Date.now() + Math.max(60, data.expires_in ?? 3600) * 1000).toISOString();
          const encAccess = await encryptSecret(data.access_token, signingSecret);
          const nextScopesJson = data.scope
            ? JSON.stringify(data.scope.trim().split(/\s+/))
            : row.scopes_json;

          await db
            .prepare(
              `UPDATE cloud_master_drive
               SET encrypted_access_token = ?, token_expires_at = ?, scopes_json = ?, status = 'connected', updated_at = ?
               WHERE id = 'master'`
            )
            .bind(encAccess, newExpiresAt, nextScopesJson, now)
            .run();

          return {
            token: data.access_token,
            row: {
              ...row,
              encrypted_access_token: encAccess,
              token_expires_at: newExpiresAt,
              status: 'connected',
            },
          };
        }
      }
    } catch {
      // Refresh failed; mark expired below
    }
  }

  // Try returning existing token if expiration wasn't explicitly set
  if (row.encrypted_access_token && !expiresAtMs) {
    try {
      const token = await decryptSecret(row.encrypted_access_token, signingSecret);
      if (token) return { token, row };
    } catch {
      // Ignore
    }
  }

  await db
    .prepare(`UPDATE cloud_master_drive SET status = 'expired', updated_at = ? WHERE id = 'master'`)
    .bind(new Date().toISOString())
    .run();

  return {
    error: json(
      {
        error:
          'Admin Master Google Drive session expired. Admin needs to reconnect Google Drive in Admin Panel -> Drive & Sync.',
      },
      401
    ),
  };
}

async function ensureDriveFolder(token: string, name: string, parentId?: string): Promise<string> {
  const safeName = name.replace(/'/g, "\\'");
  const parentFilter = parentId ? `'${parentId}' in parents and ` : '';
  const q = `${parentFilter}name = '${safeName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const headers = { Authorization: `Bearer ${token}` };

  const searchRes = await fetch(
    `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&spaces=drive`,
    { headers }
  );
  if (!searchRes.ok) {
    throw new Error(`Drive folder lookup failed (${searchRes.status})`);
  }
  const searchData = (await searchRes.json()) as { files?: { id: string; name: string }[] };
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await fetch(`${DRIVE_API}/files?fields=id,name`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  if (!createRes.ok) {
    throw new Error(`Drive folder creation failed for ${name} (${createRes.status})`);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

async function ensureMasterFolderTree(
  token: string,
  config: DriveFolderConfig = DEFAULT_DRIVE_STRUCTURE
): Promise<{ rootFolderId: string; folderMap: Record<string, string> }> {
  const map: Record<string, string> = {};
  const rootId = await ensureDriveFolder(token, config.rootName);
  map.root = rootId;

  const dbId = await ensureDriveFolder(token, config.database.folder, rootId);
  map.database = dbId;
  const pdfId = await ensureDriveFolder(token, config.pdfBooks.folder, rootId);
  map.pdfBooks = pdfId;
  const musicId = await ensureDriveFolder(token, config.musicLibrary.folder, rootId);
  map.musicLibrary = musicId;
  const postersId = await ensureDriveFolder(token, config.posters.folder, rootId);
  map.posters = postersId;
  const taalKitId = await ensureDriveFolder(token, config.taalKit?.folder || 'Taal Kit', rootId);
  map.taalKit = taalKitId;

  const topFolders: [string, string][] = [
    ['exports', config.exports],
    ['backups', config.backups],
    ['analytics', config.analytics],
    ['accessLogs', config.accessLogs],
  ];
  for (const [key, folderName] of topFolders) {
    map[key] = await ensureDriveFolder(token, folderName, rootId);
  }

  const dbSubs: [string, string][] = [
    ['database.categories', config.database.categories],
    ['database.bhajans', config.database.bhajans],
    ['database.songs', config.database.songs],
    ['database.raags', config.database.raags],
    ['database.prahars', config.database.prahars],
    ['database.playlists', config.database.playlists],
    ['database.performanceLists', config.database.performanceLists],
    ['database.favorites', config.database.favorites],
    ['database.taalKit', config.database.taalKit || 'Taal Kit'],
    ['database.events', config.database.events || 'Events'],
    ['database.settings', config.database.settings],
  ];
  for (const [key, folderName] of dbSubs) {
    map[key] = await ensureDriveFolder(token, folderName, dbId);
  }

  const pdfSubs: [string, string][] = [
    ['pdfBooks.bhajanBooks', config.pdfBooks.bhajanBooks],
    ['pdfBooks.santvaniBooks', config.pdfBooks.santvaniBooks],
    ['pdfBooks.raagBooks', config.pdfBooks.raagBooks],
    ['pdfBooks.otherBooks', config.pdfBooks.otherBooks],
  ];
  for (const [key, folderName] of pdfSubs) {
    map[key] = await ensureDriveFolder(token, folderName, pdfId);
  }

  const musicSubs: [string, string][] = [
    ['musicLibrary.audio', config.musicLibrary.audio],
    ['musicLibrary.instrumentals', config.musicLibrary.instrumentals],
    ['musicLibrary.tanpura', config.musicLibrary.tanpura],
    ['musicLibrary.albums', config.musicLibrary.albums],
    ['musicLibrary.otherMusic', config.musicLibrary.otherMusic],
  ];
  for (const [key, folderName] of musicSubs) {
    map[key] = await ensureDriveFolder(token, folderName, musicId);
  }

  const posterSubs: [string, string][] = [
    ['posters.templates', config.posters.templates],
    ['posters.drafts', config.posters.drafts],
    ['posters.exportedPosters', config.posters.exportedPosters],
    ['posters.assets', config.posters.assets || 'Poster Assets'],
  ];
  for (const [key, folderName] of posterSubs) {
    map[key] = await ensureDriveFolder(token, folderName, postersId);
  }

  const taalSubs: [string, string][] = [
    ['taalKit.audio', config.taalKit?.audio || 'Audio'],
    ['taalKit.video', config.taalKit?.video || 'Video'],
  ];
  for (const [key, folderName] of taalSubs) {
    map[key] = await ensureDriveFolder(token, folderName, taalKitId);
  }

  return { rootFolderId: rootId, folderMap: map };
}

function base64ToUint8(b64: string): Uint8Array {
  const clean = b64.includes(',') ? b64.split(',').pop() || '' : b64;
  const binary = atob(clean);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export async function handleDriveRequest(args: {
  request: Request;
  env: WorkerEnv;
  db: D1DatabaseLike;
  path: string;
  signingSecret: string | null;
  authenticate: () => Promise<
    | { ctx: { user: CloudUser; effectivePermissions: EffectivePermissions } }
    | { error: Response }
  >;
}): Promise<Response | null> {
  const { request, env, db, path, signingSecret, authenticate } = args;
  const reqUrl = new URL(request.url);

  if (!path.startsWith('/api/admin/drive') && !path.startsWith('/api/cloud/drive')) {
    return null;
  }

  // OAuth callback is redirected from Google directly without Bearer header
  if (request.method === 'GET' && path === '/api/admin/drive/oauth/callback') {
    if (!signingSecret) {
      return json({ error: 'AUTH_TOKEN_SECRET is not configured on Worker.' }, 503);
    }
    const oauthCfg = getServerGoogleOAuthConfig(reqUrl, env);
    const code = reqUrl.searchParams.get('code') || '';
    const oauthErr = reqUrl.searchParams.get('error') || '';
    const stateRaw = reqUrl.searchParams.get('state') || '';

    let returnUrl = `${reqUrl.origin}/admin-panel/drive`;
    let adminUserId = '';
    try {
      const padded = stateRaw.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((stateRaw.length + 3) % 4);
      const decoded = JSON.parse(atob(padded)) as { s?: string; r?: string };
      if (decoded.r) returnUrl = decoded.r;
      const verified = decoded.s ? await verifyAuthToken(decoded.s, signingSecret) : null;
      if (!verified || verified.role !== 'admin') {
        return json({ error: 'Invalid or non-admin Google Drive OAuth state.' }, 403);
      }
      adminUserId = verified.sub;
    } catch {
      return json({ error: 'Malformed Google Drive OAuth state.' }, 400);
    }

    const withParams = (target: string, params: Record<string, string>) => {
      const u = new URL(target);
      for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
      return u.toString();
    };

    if (oauthErr || !code) {
      return Response.redirect(withParams(returnUrl, { drive_error: oauthErr || 'Cancelled' }), 302);
    }
    if (!oauthCfg.configured) {
      return Response.redirect(
        withParams(returnUrl, { drive_error: 'GOOGLE_OAUTH_CLIENT_ID / SECRET not set on Worker.' }),
        302
      );
    }

    try {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: oauthCfg.clientId,
          client_secret: oauthCfg.clientSecret,
          code,
          redirect_uri: oauthCfg.redirectUri,
          grant_type: 'authorization_code',
        }).toString(),
      });
      if (!tokenRes.ok) {
        const errText = await tokenRes.text();
        return Response.redirect(withParams(returnUrl, { drive_error: `Token exchange failed: ${errText}` }), 302);
      }
      const td = (await tokenRes.json()) as {
        access_token: string;
        refresh_token?: string;
        expires_in?: number;
        scope?: string;
      };

      const [userRes, aboutRes] = await Promise.all([
        fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${td.access_token}` },
        }),
        fetch('https://www.googleapis.com/drive/v3/about?fields=storageQuota,user', {
          headers: { Authorization: `Bearer ${td.access_token}` },
        }),
      ]);
      const userJson = userRes.ok
        ? ((await userRes.json()) as { email?: string; name?: string; picture?: string })
        : {};
      const aboutJson = aboutRes.ok
        ? ((await aboutRes.json()) as {
            storageQuota?: { limit?: string; usage?: string };
            user?: { displayName?: string; emailAddress?: string; photoLink?: string };
          })
        : {};

      const email = userJson.email || aboutJson.user?.emailAddress || '';
      const displayName = userJson.name || aboutJson.user?.displayName || email || 'Master Google Drive';
      const photoUrl = userJson.picture ?? aboutJson.user?.photoLink ?? null;
      const limitBytes = aboutJson.storageQuota?.limit ? Number(aboutJson.storageQuota.limit) : null;
      const usedBytes = aboutJson.storageQuota?.usage ? Number(aboutJson.storageQuota.usage) : null;
      const scopes = (td.scope || APP_CONFIG.oauth.scopes.join(' ')).trim().split(/\s+/);
      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + Math.max(60, td.expires_in ?? 3600) * 1000).toISOString();

      const existing = await db
        .prepare(`SELECT * FROM cloud_master_drive WHERE id = 'master' LIMIT 1`)
        .first<RawMasterDriveRow>();

      const encAccess = await encryptSecret(td.access_token, signingSecret);
      const encRefresh = td.refresh_token
        ? await encryptSecret(td.refresh_token, signingSecret)
        : existing?.encrypted_refresh_token ?? null;

      await db
        .prepare(
          `INSERT INTO cloud_master_drive (
            id, email, display_name, photo_url, root_folder_id, root_folder_name,
            quota_limit_bytes, quota_used_bytes, scopes_json, folder_map_json,
            encrypted_access_token, encrypted_refresh_token, token_expires_at,
            status, connected_at, last_synced_at, updated_at, updated_by
          ) VALUES ('master', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'connected', ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            email = excluded.email,
            display_name = excluded.display_name,
            photo_url = excluded.photo_url,
            quota_limit_bytes = excluded.quota_limit_bytes,
            quota_used_bytes = excluded.quota_used_bytes,
            scopes_json = excluded.scopes_json,
            encrypted_access_token = excluded.encrypted_access_token,
            encrypted_refresh_token = COALESCE(excluded.encrypted_refresh_token, cloud_master_drive.encrypted_refresh_token),
            token_expires_at = excluded.token_expires_at,
            status = 'connected',
            connected_at = excluded.connected_at,
            updated_at = excluded.updated_at,
            updated_by = excluded.updated_by`
        )
        .bind(
          email,
          displayName,
          photoUrl,
          existing?.root_folder_id ?? null,
          existing?.root_folder_name || 'Sur Sangrah',
          limitBytes,
          usedBytes,
          JSON.stringify(scopes),
          existing?.folder_map_json || '{}',
          encAccess,
          encRefresh,
          expiresAt,
          now,
          existing?.last_synced_at ?? null,
          now,
          adminUserId
        )
        .run();

      return Response.redirect(withParams(returnUrl, { drive_connected: '1', drive_email: email }), 302);
    } catch (err) {
      return Response.redirect(
        withParams(returnUrl, { drive_error: err instanceof Error ? err.message : 'Drive OAuth error' }),
        302
      );
    }
  }

  const auth = await authenticate();
  if ('error' in auth) return auth.error;
  const { user, effectivePermissions } = auth.ctx;
  if (!signingSecret) {
    return json({ error: 'AUTH_TOKEN_SECRET is not configured on Worker.' }, 503);
  }

  // ---- Admin Drive Endpoints ----
  if (path.startsWith('/api/admin/drive')) {
    if (user.role !== 'admin') {
      return json({ error: 'Forbidden: Only Admin users can manage Cloud Master Drive settings.' }, 403);
    }

    if (request.method === 'GET' && path === '/api/admin/drive/capabilities') {
      const oauthCfg = getServerGoogleOAuthConfig(reqUrl, env);
      return json({
        ok: true,
        serverOAuthConfigured: oauthCfg.configured,
        redirectUri: oauthCfg.redirectUri,
        masterDrive: await getMasterDriveStatus(db),
      });
    }

    if (request.method === 'GET' && path === '/api/admin/drive/oauth/start') {
      const oauthCfg = getServerGoogleOAuthConfig(reqUrl, env);
      if (!oauthCfg.configured) {
        return json(
          { error: 'GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET are not configured on Worker.' },
          400
        );
      }
      const returnUrl = reqUrl.searchParams.get('return_url') || `${reqUrl.origin}/admin-panel/drive`;
      const jwt = await signAuthToken({ sub: user.id, role: user.role }, signingSecret, 600);
      const state = btoa(JSON.stringify({ s: jwt, r: returnUrl }))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/g, '');
      const params = new URLSearchParams({
        client_id: oauthCfg.clientId,
        redirect_uri: oauthCfg.redirectUri,
        response_type: 'code',
        scope: APP_CONFIG.oauth.scopes.join(' '),
        access_type: 'offline',
        prompt: 'consent select_account',
        include_granted_scopes: 'true',
        state,
      });
      return json({
        ok: true,
        authUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
        redirectUri: oauthCfg.redirectUri,
      });
    }

    if (request.method === 'POST' && path === '/api/admin/drive/connect') {
      const body = (await request.json().catch(() => ({}))) as {
        accessToken?: string;
        refreshToken?: string | null;
        expiresInSeconds?: number;
        expiresAtMs?: number;
        scope?: string;
        email?: string;
        displayName?: string;
        photoUrl?: string | null;
        rootFolderId?: string | null;
        rootFolderName?: string;
        quotaLimitBytes?: number | null;
        quotaUsedBytes?: number | null;
        folderMap?: Record<string, string>;
      };

      const rawAccess = (body.accessToken || '').trim();
      const rawRefresh = (body.refreshToken || '').trim() || null;
      if (!rawAccess && !rawRefresh) {
        return json({ error: 'Google OAuth accessToken or refreshToken is required.' }, 400);
      }

      const existing = await db
        .prepare(`SELECT * FROM cloud_master_drive WHERE id = 'master' LIMIT 1`)
        .first<RawMasterDriveRow>();

      const now = new Date().toISOString();
      const expiresAtMs =
        typeof body.expiresAtMs === 'number' && body.expiresAtMs > Date.now()
          ? body.expiresAtMs
          : Date.now() + Math.max(60, Number(body.expiresInSeconds || 3500)) * 1000;
      const expiresAtIso = new Date(expiresAtMs).toISOString();

      const encAccess = rawAccess ? await encryptSecret(rawAccess, signingSecret) : existing?.encrypted_access_token ?? null;
      const encRefresh = rawRefresh
        ? await encryptSecret(rawRefresh, signingSecret)
        : existing?.encrypted_refresh_token ?? null;

      const scopes = (body.scope || APP_CONFIG.oauth.scopes.join(' ')).trim().split(/\s+/);
      const rootFolderName = (body.rootFolderName || existing?.root_folder_name || 'Sur Sangrah').trim() || 'Sur Sangrah';
      const folderMapJson = body.folderMap ? JSON.stringify(body.folderMap) : existing?.folder_map_json || '{}';

      await db
        .prepare(
          `INSERT INTO cloud_master_drive (
            id, email, display_name, photo_url, root_folder_id, root_folder_name,
            quota_limit_bytes, quota_used_bytes, scopes_json, folder_map_json,
            encrypted_access_token, encrypted_refresh_token, token_expires_at,
            status, connected_at, last_synced_at, updated_at, updated_by
          ) VALUES ('master', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'connected', ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            email = excluded.email,
            display_name = excluded.display_name,
            photo_url = excluded.photo_url,
            root_folder_id = COALESCE(excluded.root_folder_id, cloud_master_drive.root_folder_id),
            root_folder_name = excluded.root_folder_name,
            quota_limit_bytes = COALESCE(excluded.quota_limit_bytes, cloud_master_drive.quota_limit_bytes),
            quota_used_bytes = COALESCE(excluded.quota_used_bytes, cloud_master_drive.quota_used_bytes),
            scopes_json = excluded.scopes_json,
            folder_map_json = CASE WHEN excluded.folder_map_json = '{}' THEN cloud_master_drive.folder_map_json ELSE excluded.folder_map_json END,
            encrypted_access_token = excluded.encrypted_access_token,
            encrypted_refresh_token = COALESCE(excluded.encrypted_refresh_token, cloud_master_drive.encrypted_refresh_token),
            token_expires_at = excluded.token_expires_at,
            status = 'connected',
            connected_at = COALESCE(cloud_master_drive.connected_at, excluded.connected_at),
            updated_at = excluded.updated_at,
            updated_by = excluded.updated_by`
        )
        .bind(
          (body.email || existing?.email || '').trim(),
          (body.displayName || existing?.display_name || body.email || 'Master Google Drive').trim(),
          body.photoUrl ?? existing?.photo_url ?? null,
          body.rootFolderId ?? existing?.root_folder_id ?? null,
          rootFolderName,
          body.quotaLimitBytes ?? existing?.quota_limit_bytes ?? null,
          body.quotaUsedBytes ?? existing?.quota_used_bytes ?? null,
          JSON.stringify(scopes),
          folderMapJson,
          encAccess,
          encRefresh,
          expiresAtIso,
          now,
          existing?.last_synced_at ?? null,
          now,
          user.id
        )
        .run();

      await db
        .prepare(`UPDATE cloud_global_settings SET drive_root_folder_name = ?, updated_at = ?, updated_by = ? WHERE id = 'global'`)
        .bind(rootFolderName, now, user.id)
        .run();

      return json({
        ok: true,
        masterDrive: await getMasterDriveStatus(db),
      });
    }

    if (request.method === 'POST' && path === '/api/admin/drive/disconnect') {
      const now = new Date().toISOString();
      await db
        .prepare(
          `INSERT INTO cloud_master_drive (
            id, email, display_name, status, encrypted_access_token, encrypted_refresh_token,
            token_expires_at, updated_at, updated_by
          ) VALUES ('master', '', '', 'disconnected', NULL, NULL, NULL, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            status = 'disconnected',
            encrypted_access_token = NULL,
            encrypted_refresh_token = NULL,
            token_expires_at = NULL,
            updated_at = excluded.updated_at,
            updated_by = excluded.updated_by`
        )
        .bind(now, user.id)
        .run();

      return json({ ok: true, masterDrive: await getMasterDriveStatus(db) });
    }

    if (request.method === 'PATCH' && path === '/api/admin/drive/config') {
      const body = (await request.json().catch(() => ({}))) as {
        rootFolderName?: string;
        rootFolderId?: string | null;
        folderMap?: Record<string, string>;
        lastSyncedAt?: string;
        driveAutoSyncEnabled?: boolean;
        driveSyncWifiOnly?: boolean;
        driveSyncOnMobileData?: boolean;
        driveSyncPaused?: boolean;
      };
      const now = new Date().toISOString();
      const existing = await db
        .prepare(`SELECT * FROM cloud_master_drive WHERE id = 'master' LIMIT 1`)
        .first<RawMasterDriveRow>();

      const nextRootName = (body.rootFolderName || existing?.root_folder_name || 'Sur Sangrah').trim() || 'Sur Sangrah';

      if (existing) {
        await db
          .prepare(
            `UPDATE cloud_master_drive SET
              root_folder_name = ?,
              root_folder_id = COALESCE(?, root_folder_id),
              folder_map_json = COALESCE(?, folder_map_json),
              last_synced_at = COALESCE(?, last_synced_at),
              updated_at = ?,
              updated_by = ?
             WHERE id = 'master'`
          )
          .bind(
            nextRootName,
            body.rootFolderId ?? null,
            body.folderMap ? JSON.stringify(body.folderMap) : null,
            body.lastSyncedAt ?? null,
            now,
            user.id
          )
          .run();
      } else {
        await db
          .prepare(
            `INSERT INTO cloud_master_drive (
              id, email, display_name, root_folder_id, root_folder_name,
              folder_map_json, status, updated_at, updated_by
            ) VALUES ('master', '', '', ?, ?, ?, 'disconnected', ?, ?)`
          )
          .bind(
            body.rootFolderId ?? null,
            nextRootName,
            body.folderMap ? JSON.stringify(body.folderMap) : '{}',
            now,
            user.id
          )
          .run();
      }

      await db
        .prepare(
          `UPDATE cloud_global_settings SET
            drive_root_folder_name = COALESCE(?, drive_root_folder_name),
            drive_auto_sync_enabled = COALESCE(?, drive_auto_sync_enabled),
            drive_sync_wifi_only = COALESCE(?, drive_sync_wifi_only),
            drive_sync_on_mobile_data = COALESCE(?, drive_sync_on_mobile_data),
            drive_sync_paused = COALESCE(?, drive_sync_paused),
            updated_at = ?,
            updated_by = ?
           WHERE id = 'global'`
        )
        .bind(
          body.rootFolderName !== undefined ? nextRootName : null,
          body.driveAutoSyncEnabled !== undefined ? (body.driveAutoSyncEnabled ? 1 : 0) : null,
          body.driveSyncWifiOnly !== undefined ? (body.driveSyncWifiOnly ? 1 : 0) : null,
          body.driveSyncOnMobileData !== undefined ? (body.driveSyncOnMobileData ? 1 : 0) : null,
          body.driveSyncPaused !== undefined ? (body.driveSyncPaused ? 1 : 0) : null,
          now,
          user.id
        )
        .run();

      return json({ ok: true, masterDrive: await getMasterDriveStatus(db) });
    }
  }

  // ---- Shared Cloud Drive Proxy Endpoints (Android / iOS / Web) ----
  if (request.method === 'GET' && path === '/api/cloud/drive/status') {
    return json({ ok: true, masterDrive: await getMasterDriveStatus(db) });
  }

  const canReadMasterDrive = user.role === 'admin' || effectivePermissions.capabilities.canViewMasterData;
  if (!canReadMasterDrive) {
    return json({ error: 'Forbidden: Your package does not allow accessing Master Cloud Drive files.' }, 403);
  }

  const resolved = await resolveMasterDriveAccessToken(db, env, signingSecret);
  if ('error' in resolved) return resolved.error;
  const { token, row } = resolved;

  if (request.method === 'GET' && path === '/api/cloud/drive/quota') {
    const res = await fetch(`${DRIVE_API}/about?fields=storageQuota`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return json({ limit: row.quota_limit_bytes, usage: row.quota_used_bytes });
    const data = (await res.json()) as { storageQuota?: { limit?: string; usage?: string } };
    const limit = data.storageQuota?.limit ? Number(data.storageQuota.limit) : null;
    const usage = data.storageQuota?.usage ? Number(data.storageQuota.usage) : null;
    await db
      .prepare(`UPDATE cloud_master_drive SET quota_limit_bytes = ?, quota_used_bytes = ?, updated_at = ? WHERE id = 'master'`)
      .bind(limit, usage, new Date().toISOString())
      .run();
    return json({ ok: true, limit, usage });
  }

  if (request.method === 'GET' && path === '/api/cloud/drive/folder-files') {
    const folderId = (reqUrl.searchParams.get('folderId') || '').trim();
    if (!folderId) return json({ error: 'folderId is required.' }, 400);
    const params = new URLSearchParams({
      q: `'${folderId.replace(/'/g, "\\'")}' in parents and trashed = false`,
      spaces: 'drive',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
      fields: 'files(id,name,mimeType,size,modifiedTime,headRevisionId,parents,appProperties)',
      pageSize: '200',
    });
    const res = await fetch(`${DRIVE_API}/files?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      return json({ error: errBody?.error?.message || `Failed to list Drive folder (${res.status})` }, res.status);
    }
    const data = (await res.json()) as { files?: unknown[] };
    return json({ ok: true, files: data.files ?? [] });
  }

  if (request.method === 'GET' && path === '/api/cloud/drive/search') {
    const rawQ = (reqUrl.searchParams.get('q') || '').trim();
    const lower = rawQ.toLowerCase();
    const safe = rawQ.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    let q: string;
    if (!rawQ || rawQ === '.' || rawQ === '*') {
      q = "mimeType != 'application/vnd.google-apps.folder' and trashed = false";
    } else if (lower === '.pdf' || lower === 'pdf') {
      q = "(mimeType = 'application/pdf' or name contains '.pdf') and trashed = false";
    } else if (lower === 'audio' || lower === '.mp3') {
      q = "(mimeType contains 'audio/' or name contains '.mp3' or name contains '.wav' or name contains '.m4a' or name contains '.aac') and trashed = false";
    } else {
      q = `name contains '${safe}' and trashed = false`;
    }
    const baseParams = {
      q,
      spaces: 'drive',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
      fields: 'files(id,name,mimeType,size,modifiedTime,headRevisionId,parents,appProperties)',
      pageSize: '100',
    };
    const withOrder = new URLSearchParams({
      ...baseParams,
      orderBy: 'modifiedTime desc',
    });
    let res = await fetch(`${DRIVE_API}/files?${withOrder.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok && res.status === 400) {
      res = await fetch(`${DRIVE_API}/files?${new URLSearchParams(baseParams).toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
    }
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      return json({ error: errBody?.error?.message || `Drive search failed (${res.status})` }, res.status);
    }
    const data = (await res.json()) as { files?: { modifiedTime?: string }[] };
    const list = data.files ?? [];
    list.sort((a, b) => String(b.modifiedTime || '').localeCompare(String(a.modifiedTime || '')));
    return json({ ok: true, files: list });
  }

  const metaMatch = path.match(/^\/api\/cloud\/drive\/files\/([^/]+)\/meta$/);
  if (request.method === 'GET' && metaMatch) {
    const fileId = decodeURIComponent(metaMatch[1]);
    const res = await fetch(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,modifiedTime,headRevisionId,parents,appProperties`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!res.ok) return json({ error: `Failed to fetch Drive metadata (${res.status})` }, res.status);
    return json({ ok: true, file: await res.json() });
  }

  const contentMatch = path.match(/^\/api\/cloud\/drive\/files\/([^/]+)\/content$/);
  if (request.method === 'GET' && contentMatch) {
    const fileId = decodeURIComponent(contentMatch[1]);
    const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return json({ error: errText || `Failed to download Drive file (${res.status})` }, res.status);
    }
    const headers = new Headers(CORS_HEADERS);
    headers.set('Content-Type', res.headers.get('content-type') || 'application/octet-stream');
    const len = res.headers.get('content-length');
    if (len) headers.set('Content-Length', len);
    return new Response(res.body, { status: 200, headers });
  }

  const revsMatch = path.match(/^\/api\/cloud\/drive\/files\/([^/]+)\/revisions$/);
  if (request.method === 'GET' && revsMatch) {
    const fileId = decodeURIComponent(revsMatch[1]);
    const res = await fetch(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}/revisions?fields=revisions(id,modifiedTime,size,keepForever)`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!res.ok) return json({ ok: true, revisions: [] });
    const data = (await res.json()) as { revisions?: unknown[] };
    return json({ ok: true, revisions: data.revisions ?? [] });
  }

  const revContentMatch = path.match(/^\/api\/cloud\/drive\/files\/([^/]+)\/revisions\/([^/]+)$/);
  if (request.method === 'GET' && revContentMatch) {
    const fileId = decodeURIComponent(revContentMatch[1]);
    const revId = decodeURIComponent(revContentMatch[2]);
    const res = await fetch(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}/revisions/${encodeURIComponent(revId)}?alt=media`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!res.ok) return json({ error: `Failed to fetch revision (${res.status})` }, res.status);
    return json({ ok: true, data: await res.json() });
  }

  // ---- Write Operations on Master Drive (Admin Only) ----
  if (user.role !== 'admin') {
    return json({ error: 'Forbidden: Only Admin users can modify files on Master Google Drive.' }, 403);
  }

  if (request.method === 'POST' && path === '/api/cloud/drive/folders/ensure') {
    const body = (await request.json().catch(() => ({}))) as { config?: DriveFolderConfig };
    const cfg = body.config || { ...DEFAULT_DRIVE_STRUCTURE, rootName: row.root_folder_name || 'Sur Sangrah' };
    const ensured = await ensureMasterFolderTree(token, cfg);
    const now = new Date().toISOString();
    await db
      .prepare(
        `UPDATE cloud_master_drive SET root_folder_id = ?, root_folder_name = ?, folder_map_json = ?, updated_at = ? WHERE id = 'master'`
      )
      .bind(ensured.rootFolderId, cfg.rootName, JSON.stringify(ensured.folderMap), now)
      .run();
    return json({ ok: true, ...ensured });
  }

  if (request.method === 'POST' && path === '/api/cloud/drive/files/upload-json') {
    const body = (await request.json().catch(() => ({}))) as {
      folderId?: string;
      fileName?: string;
      data?: unknown;
      existingFileId?: string | null;
      appProperties?: Record<string, string>;
    };
    const boundary = `sur_sangrah_${Date.now().toString(16)}`;
    const metadata: Record<string, unknown> = {
      name: body.fileName || 'record.json',
      mimeType: 'application/json',
      ...(body.existingFileId ? {} : body.folderId ? { parents: [body.folderId] } : {}),
      ...(body.appProperties ? { appProperties: body.appProperties } : {}),
    };
    const multipartBody =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(body.data ?? {})}\r\n` +
      `--${boundary}--`;

    const url = body.existingFileId
      ? `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(body.existingFileId)}?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,headRevisionId,parents,appProperties`
      : `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,headRevisionId,parents,appProperties`;
    const res = await fetch(url, {
      method: body.existingFileId ? 'PATCH' : 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    });
    if (!res.ok) return json({ error: `Drive JSON upload failed (${res.status})` }, res.status);
    return json({ ok: true, file: await res.json() });
  }

  if (request.method === 'POST' && path === '/api/cloud/drive/files/upload-media') {
    const body = (await request.json().catch(() => ({}))) as {
      folderId?: string;
      fileName?: string;
      mimeType?: string;
      base64Data?: string;
      existingFileId?: string | null;
    };
    if (!body.base64Data) {
      return json({ error: 'base64Data is required.' }, 400);
    }
    const bytes = base64ToUint8(body.base64Data);
    const mimeType = body.mimeType || 'application/octet-stream';
    const metaJson = JSON.stringify({
      name: body.fileName || 'media.bin',
      mimeType,
      ...(body.existingFileId ? {} : body.folderId ? { parents: [body.folderId] } : {}),
    });

    const initUrl = body.existingFileId
      ? `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(body.existingFileId)}?uploadType=resumable&fields=id,name,mimeType,size,modifiedTime,headRevisionId,parents`
      : `${DRIVE_UPLOAD_API}/files?uploadType=resumable&fields=id,name,mimeType,size,modifiedTime,headRevisionId,parents`;

    const initRes = await fetch(initUrl, {
      method: body.existingFileId ? 'PATCH' : 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': String(bytes.byteLength),
      },
      body: metaJson,
    });
    if (!initRes.ok) return json({ error: `Resumable upload init failed (${initRes.status})` }, initRes.status);
    const sessionUri = initRes.headers.get('location');
    if (!sessionUri) return json({ error: 'Drive did not return upload session URL.' }, 502);

    const upRes = await fetch(sessionUri, {
      method: 'PUT',
      headers: { 'Content-Type': mimeType },
      body: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
    });
    if (!upRes.ok) return json({ error: `Media upload failed (${upRes.status})` }, upRes.status);
    return json({ ok: true, file: await upRes.json() });
  }

  const fileMutMatch = path.match(/^\/api\/cloud\/drive\/files\/([^/]+)$/);
  if (fileMutMatch && request.method === 'PATCH') {
    const fileId = decodeURIComponent(fileMutMatch[1]);
    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      addParentId?: string;
      removeParentId?: string;
    };
    const qs = new URLSearchParams({
      fields: 'id,name,mimeType,size,modifiedTime,headRevisionId,parents',
    });
    if (body.addParentId) qs.set('addParents', body.addParentId);
    if (body.removeParentId) qs.set('removeParents', body.removeParentId);
    const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?${qs.toString()}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body.name ? { name: body.name } : {}),
    });
    if (!res.ok) return json({ error: `Drive rename/move failed (${res.status})` }, res.status);
    return json({ ok: true, file: await res.json() });
  }

  if (fileMutMatch && request.method === 'DELETE') {
    const fileId = decodeURIComponent(fileMutMatch[1]);
    const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    });
    if (!res.ok && res.status !== 404) {
      return json({ error: `Drive delete failed (${res.status})` }, res.status);
    }
    return json({ ok: true });
  }

  return json({ error: `Unknown Drive route: ${path}` }, 404);
}
