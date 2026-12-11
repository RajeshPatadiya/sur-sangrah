import type { CloudAppRelease, CloudUser, EffectivePermissions } from '../src/types/models';
import { generateId } from './crypto';
import type { D1DatabaseLike } from './types';

export const GITHUB_REPO_SLUG = 'RajeshPatadiya/sur-sangrah';
export const GITHUB_ACTIONS_URL = `https://github.com/${GITHUB_REPO_SLUG}/actions`;
export const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_REPO_SLUG}/releases`;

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

interface RawReleaseRow {
  id: string;
  version: string;
  build_number: number;
  tag_name: string;
  commit_sha: string;
  commit_message: string;
  changelog: string;
  android_url: string;
  ios_url: string;
  release_page_url: string;
  is_latest: number;
  created_at: string;
  updated_at: string;
  created_by: string | null;
}

function mapRelease(r: RawReleaseRow): CloudAppRelease {
  return {
    id: r.id,
    version: r.version,
    buildNumber: Number(r.build_number || 1),
    tagName: r.tag_name || '',
    commitSha: r.commit_sha || '',
    commitMessage: r.commit_message || '',
    changelog: r.changelog || '',
    androidUrl: r.android_url || '',
    iosUrl: r.ios_url || '',
    releasePageUrl: r.release_page_url || '',
    isLatest: Boolean(r.is_latest),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    createdBy: r.created_by ?? null,
  };
}

export async function listAppReleases(db: D1DatabaseLike): Promise<CloudAppRelease[]> {
  const { results } = await db
    .prepare(
      `SELECT * FROM cloud_app_releases
       ORDER BY is_latest DESC, created_at DESC, build_number DESC`
    )
    .all<RawReleaseRow>();
  return results.map(mapRelease);
}

interface GithubReleaseApiItem {
  id: number;
  tag_name: string;
  name?: string;
  body?: string;
  draft?: boolean;
  html_url?: string;
  target_commitish?: string;
  published_at?: string;
  created_at?: string;
  assets?: {
    name?: string;
    browser_download_url?: string;
    size?: number;
  }[];
}

export async function syncReleasesFromGithub(
  db: D1DatabaseLike,
  actorUserId: string | null
): Promise<{ releases: CloudAppRelease[]; syncedCount: number }> {
  const res = await fetch(
    `https://api.github.com/repos/${GITHUB_REPO_SLUG}/releases?per_page=20`,
    {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Sur-Sangrah-Worker/1.1',
      },
    }
  );
  if (!res.ok) {
    throw new Error(`GitHub Releases API returned HTTP ${res.status}`);
  }
  const ghReleases = (await res.json()) as GithubReleaseApiItem[];
  const publishedList = Array.isArray(ghReleases) ? ghReleases.filter((r) => !r.draft) : [];

  let syncedCount = 0;
  for (let idx = 0; idx < publishedList.length; idx += 1) {
    const rel = publishedList[idx];
    const tag = String(rel.tag_name || '').trim();
    const versionClean = tag.replace(/^v/i, '').split('-')[0] || '1.0.0';
    const assets = rel.assets || [];
    const buildText = `${tag} ${rel.name || ''} ${rel.body || ''}`;
    const buildMatch =
      /(?:build\.|b)(\d+)/i.exec(tag) ||
      /Build[:\s#]+(\d+)/i.exec(buildText) ||
      /-b(\d+)-/i.exec(assets.map((a) => a.name || '').join(' '));
    const buildNum = buildMatch ? Number.parseInt(buildMatch[1], 10) : publishedList.length - idx;
    const apkAsset = assets.find((a) => (a.name || '').toLowerCase().endsWith('.apk'));
    const ipaAsset = assets.find((a) => (a.name || '').toLowerCase().endsWith('.ipa'));

    const existing = await db
      .prepare(`SELECT id, android_url, ios_url FROM cloud_app_releases WHERE tag_name = ? LIMIT 1`)
      .bind(tag)
      .first<{ id: string; android_url: string; ios_url: string }>();

    const relId = existing?.id || `gh_rel_${rel.id}`;
    const androidUrl = apkAsset?.browser_download_url || existing?.android_url || '';
    const iosUrl = ipaAsset?.browser_download_url || existing?.ios_url || '';
    const bodyText = (rel.body || '').trim();
    const commitMsg = (rel.name || tag).trim();
    const ts = rel.published_at || rel.created_at || new Date().toISOString();
    const now = new Date().toISOString();
    const shaMatch = /Commit[:\s`]+([0-9a-f]{7,40})/i.exec(bodyText);
    const commitSha = shaMatch ? shaMatch[1] : (rel.target_commitish || '').slice(0, 12);

    await db
      .prepare(
        `INSERT INTO cloud_app_releases (
          id, version, build_number, tag_name, commit_sha, commit_message, changelog,
          android_url, ios_url, release_page_url, is_latest, created_at, updated_at, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          version = excluded.version,
          build_number = excluded.build_number,
          tag_name = excluded.tag_name,
          commit_sha = COALESCE(NULLIF(excluded.commit_sha, ''), cloud_app_releases.commit_sha),
          commit_message = excluded.commit_message,
          changelog = CASE WHEN excluded.changelog != '' THEN excluded.changelog ELSE cloud_app_releases.changelog END,
          android_url = CASE WHEN excluded.android_url != '' THEN excluded.android_url ELSE cloud_app_releases.android_url END,
          ios_url = CASE WHEN excluded.ios_url != '' THEN excluded.ios_url ELSE cloud_app_releases.ios_url END,
          release_page_url = excluded.release_page_url,
          is_latest = excluded.is_latest,
          updated_at = excluded.updated_at`
      )
      .bind(
        relId,
        versionClean,
        buildNum,
        tag,
        commitSha,
        commitMsg,
        bodyText,
        androidUrl,
        iosUrl,
        rel.html_url || `${GITHUB_RELEASES_URL}/tag/${encodeURIComponent(tag)}`,
        idx === 0 ? 1 : 0,
        ts,
        now,
        actorUserId
      )
      .run();

    syncedCount += 1;
  }

  if (publishedList.length > 0) {
    const topTag = String(publishedList[0].tag_name || '').trim();
    await db
      .prepare(`UPDATE cloud_app_releases SET is_latest = CASE WHEN tag_name = ? THEN 1 ELSE 0 END`)
      .bind(topTag)
      .run();
  }

  return {
    releases: await listAppReleases(db),
    syncedCount,
  };
}

export async function handleReleaseRequest(args: {
  request: Request;
  db: D1DatabaseLike;
  path: string;
  authenticate: () => Promise<
    | { ctx: { user: CloudUser; effectivePermissions: EffectivePermissions } }
    | { error: Response }
  >;
}): Promise<Response | null> {
  const { request, db, path, authenticate } = args;
  const reqUrl = new URL(request.url);

  // Public release endpoints (no login required so /download works seamlessly for end users)
  if (request.method === 'GET' && path === '/api/releases') {
    let releases = await listAppReleases(db);
    const forceRefresh = reqUrl.searchParams.get('refresh') === '1';
    if (releases.length === 0 || forceRefresh) {
      const synced = await syncReleasesFromGithub(db, null).catch(() => null);
      if (synced) releases = synced.releases;
    }
    const latest = releases.find((r) => r.isLatest) ?? releases[0] ?? null;
    return json({
      ok: true,
      githubRepo: GITHUB_REPO_SLUG,
      actionsUrl: GITHUB_ACTIONS_URL,
      releasesPageUrl: GITHUB_RELEASES_URL,
      downloadPageUrl: `${reqUrl.origin}/download`,
      latest,
      releases,
    });
  }

  if (request.method === 'GET' && path === '/api/releases/latest/android') {
    let releases = await listAppReleases(db);
    if (releases.length === 0) {
      const synced = await syncReleasesFromGithub(db, null).catch(() => null);
      if (synced) releases = synced.releases;
    }
    const latest = releases.find((r) => r.isLatest && r.androidUrl) ?? releases.find((r) => Boolean(r.androidUrl));
    const target = latest?.androidUrl || latest?.releasePageUrl || GITHUB_RELEASES_URL;
    return Response.redirect(target, 302);
  }

  if (request.method === 'GET' && path === '/api/releases/latest/ios') {
    let releases = await listAppReleases(db);
    if (releases.length === 0) {
      const synced = await syncReleasesFromGithub(db, null).catch(() => null);
      if (synced) releases = synced.releases;
    }
    const latest = releases.find((r) => r.isLatest && r.iosUrl) ?? releases.find((r) => Boolean(r.iosUrl));
    const target = latest?.iosUrl || latest?.releasePageUrl || GITHUB_RELEASES_URL;
    return Response.redirect(target, 302);
  }

  if (!path.startsWith('/api/admin/releases')) {
    return null;
  }

  const auth = await authenticate();
  if ('error' in auth) return auth.error;
  if (auth.ctx.user.role !== 'admin') {
    return json({ error: 'Forbidden: Only Admin users can manage app releases.' }, 403);
  }

  if (request.method === 'GET' && path === '/api/admin/releases') {
    const releases = await listAppReleases(db);
    return json({
      ok: true,
      githubRepo: GITHUB_REPO_SLUG,
      actionsUrl: GITHUB_ACTIONS_URL,
      releasesPageUrl: GITHUB_RELEASES_URL,
      releases,
    });
  }

  if (request.method === 'POST' && path === '/api/admin/releases/sync-github') {
    try {
      const synced = await syncReleasesFromGithub(db, auth.ctx.user.id);
      return json({ ok: true, ...synced });
    } catch (err) {
      return json(
        { error: err instanceof Error ? err.message : 'Unable to fetch GitHub releases.' },
        502
      );
    }
  }

  if (request.method === 'POST' && path === '/api/admin/releases') {
    const body = (await request.json().catch(() => ({}))) as Partial<CloudAppRelease>;
    const version = (body.version || '').trim();
    if (!version) {
      return json({ error: 'Version is required (e.g. 1.1.0).' }, 400);
    }
    const now = new Date().toISOString();
    const id = body.id?.trim() || generateId('rel');
    const buildNum = Math.max(1, Number(body.buildNumber || 1));
    const isLatest = Boolean(body.isLatest);

    if (isLatest) {
      await db.prepare(`UPDATE cloud_app_releases SET is_latest = 0`).run();
    }

    await db
      .prepare(
        `INSERT INTO cloud_app_releases (
          id, version, build_number, tag_name, commit_sha, commit_message, changelog,
          android_url, ios_url, release_page_url, is_latest, created_at, updated_at, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          version = excluded.version,
          build_number = excluded.build_number,
          tag_name = excluded.tag_name,
          commit_sha = excluded.commit_sha,
          commit_message = excluded.commit_message,
          changelog = excluded.changelog,
          android_url = excluded.android_url,
          ios_url = excluded.ios_url,
          release_page_url = excluded.release_page_url,
          is_latest = excluded.is_latest,
          updated_at = excluded.updated_at`
      )
      .bind(
        id,
        version,
        buildNum,
        (body.tagName || `v${version}`).trim(),
        (body.commitSha || '').trim(),
        (body.commitMessage || `Sur Sangrah v${version}`).trim(),
        (body.changelog || '').trim(),
        (body.androidUrl || '').trim(),
        (body.iosUrl || '').trim(),
        (body.releasePageUrl || `${GITHUB_RELEASES_URL}/tag/v${encodeURIComponent(version)}`).trim(),
        isLatest ? 1 : 0,
        now,
        now,
        auth.ctx.user.id
      )
      .run();

    const releases = await listAppReleases(db);
    return json({ ok: true, releases, release: releases.find((r) => r.id === id) ?? null });
  }

  const delMatch = path.match(/^\/api\/admin\/releases\/([^/]+)$/);
  if (request.method === 'DELETE' && delMatch) {
    const id = decodeURIComponent(delMatch[1]);
    await db.prepare(`DELETE FROM cloud_app_releases WHERE id = ?`).bind(id).run();
    return json({ ok: true, releases: await listAppReleases(db) });
  }

  return json({ error: `Unknown release route: ${path}` }, 404);
}
