import { buildPublicSafeAboutPayload } from '../src/config/aboutDeveloperConfig';
import type {
  AdminAboutDeveloperConfig,
  AdminIosDistributionConfig,
  CloudAppRelease,
  CloudUser,
  EffectivePermissions,
} from '../src/types/models';
import { generateId } from './crypto';
import type { D1DatabaseLike } from './types';

export const GITHUB_REPO_SLUG = 'RajeshPatadiya/sur-sangrah';
export const GITHUB_ACTIONS_URL = `https://github.com/${GITHUB_REPO_SLUG}/actions`;
export const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_REPO_SLUG}/releases`;
export const IOS_BUNDLE_IDENTIFIER = 'com.sursangrah.app';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildIosManifestPlist(params: {
  ipaUrl: string;
  bundleId?: string;
  version: string;
  title?: string;
}): string {
  const ipaUrl = escapeXml(params.ipaUrl);
  const bundleId = escapeXml(params.bundleId || IOS_BUNDLE_IDENTIFIER);
  const version = escapeXml(params.version || '1.0.0');
  const title = escapeXml(params.title || 'Sur Sangrah');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    '  <key>items</key>',
    '  <array>',
    '    <dict>',
    '      <key>assets</key>',
    '      <array>',
    '        <dict>',
    '          <key>kind</key>',
    '          <string>software-package</string>',
    '          <key>url</key>',
    `          <string>${ipaUrl}</string>`,
    '        </dict>',
    '      </array>',
    '      <key>metadata</key>',
    '      <dict>',
    '        <key>bundle-identifier</key>',
    `        <string>${bundleId}</string>`,
    '        <key>bundle-version</key>',
    `        <string>${version}</string>`,
    '        <key>kind</key>',
    '        <string>software</string>',
    '        <key>title</key>',
    `        <string>${title}</string>`,
    '      </dict>',
    '    </dict>',
    '  </array>',
    '</dict>',
    '</plist>',
  ].join('\n');
}

async function resolveReleaseForAsset(
  db: D1DatabaseLike,
  idOrLatest: string,
  requiredField?: 'androidUrl' | 'iosUrl'
): Promise<CloudAppRelease | null> {
  let releases = await listAppReleases(db);
  if (releases.length === 0) {
    const synced = await syncReleasesFromGithub(db, null).catch(() => null);
    if (synced) releases = synced.releases;
  }
  if (idOrLatest === 'latest') {
    if (requiredField) {
      return (
        releases.find((r) => r.isLatest && Boolean(r[requiredField])) ??
        releases.find((r) => Boolean(r[requiredField])) ??
        null
      );
    }
    return releases.find((r) => r.isLatest) ?? releases[0] ?? null;
  }
  return releases.find((r) => r.id === idOrLatest || r.tagName === idOrLatest) ?? null;
}

async function streamOrRedirectBinary(
  sourceUrl: string,
  mimeType: string,
  fileName: string
): Promise<Response> {
  try {
    const upstream = await fetch(sourceUrl, {
      redirect: 'follow',
      headers: { 'User-Agent': 'Sur-Sangrah-Worker/1.1' },
    });
    if (upstream.ok && upstream.body) {
      const headers = new Headers(CORS_HEADERS);
      headers.set('Content-Type', mimeType);
      headers.set('Content-Disposition', `attachment; filename="${fileName}"`);
      const contentLength = upstream.headers.get('content-length');
      if (contentLength) {
        headers.set('Content-Length', contentLength);
      }
      headers.set('Cache-Control', 'public, max-age=300');
      return new Response(upstream.body, { status: 200, headers });
    }
  } catch {
    // Fallback to direct 302 redirect if upstream streaming fails
  }
  return Response.redirect(sourceUrl, 302);
}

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

async function readPublicAboutAndIosConfig(db: D1DatabaseLike): Promise<{
  appName: string;
  aboutApp: AdminAboutDeveloperConfig;
  iosDistribution: AdminIosDistributionConfig;
}> {
  const row = await db
    .prepare(`SELECT app_name, developer_config_json FROM cloud_global_settings WHERE id = 'global' LIMIT 1`)
    .first<{ app_name?: string; developer_config_json?: string }>()
    .catch(() => null);
  const { aboutApp, iosDistribution } = buildPublicSafeAboutPayload(row?.developer_config_json);
  return {
    appName: (row?.app_name || 'Sur Sangrah').trim() || 'Sur Sangrah',
    aboutApp,
    iosDistribution,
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
    const cfg = await readPublicAboutAndIosConfig(db);
    return json({
      ok: true,
      appName: cfg.appName,
      githubRepo: GITHUB_REPO_SLUG,
      actionsUrl: GITHUB_ACTIONS_URL,
      releasesPageUrl: GITHUB_RELEASES_URL,
      downloadPageUrl: `${reqUrl.origin}/download`,
      altStoreSourceUrl: `${reqUrl.origin}/api/releases/altstore-source.json`,
      aboutApp: cfg.aboutApp,
      iosDistribution: cfg.iosDistribution,
      latest,
      releases,
    });
  }

  if (request.method === 'GET' && path === '/api/releases/altstore-source.json') {
    let releases = await listAppReleases(db);
    if (releases.length === 0) {
      const synced = await syncReleasesFromGithub(db, null).catch(() => null);
      if (synced) releases = synced.releases;
    }
    const cfg = await readPublicAboutAndIosConfig(db);
    const iosVersions = releases
      .filter((r) => Boolean(r.iosUrl))
      .map((r) => ({
        version: r.version,
        buildVersion: String(r.buildNumber || 1),
        date: r.createdAt,
        localizedDescription: (r.changelog || r.commitMessage || `${cfg.appName} v${r.version}`).trim(),
        downloadURL: `${reqUrl.origin}/api/releases/${encodeURIComponent(r.id)}/ios.ipa`,
      }));
    const devCredit = cfg.aboutApp.developerName || cfg.appName;
    return json({
      name: `${cfg.appName} Official Source`,
      subtitle: 'Devotional & Classical Music Studio',
      description: cfg.aboutApp.masterDescription,
      website: `${reqUrl.origin}/download`,
      sourceURL: `${reqUrl.origin}/api/releases/altstore-source.json`,
      apps: [
        {
          name: cfg.appName,
          bundleIdentifier: IOS_BUNDLE_IDENTIFIER,
          developerName: devCredit,
          subtitle: 'Bhajan, Santvani, Raag, Tuner & Poster Studio',
          localizedDescription: cfg.aboutApp.masterDescription,
          iconURL: `${reqUrl.origin}/apple-touch-icon.png`,
          tintColor: '#D97706',
          category: 'music',
          versions: iosVersions,
        },
      ],
    });
  }

  if (request.method === 'GET' && path === '/api/releases/anisette-check') {
    const rawTarget = (reqUrl.searchParams.get('url') || '').trim();
    let parsedTarget: URL;
    try {
      parsedTarget = new URL(rawTarget);
    } catch {
      return json({ ok: true, reachable: false, error: 'Invalid Anisette server URL.' }, 400);
    }
    const host = parsedTarget.hostname.toLowerCase();
    const isPrivateOrLocal =
      parsedTarget.protocol !== 'https:' ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '::1' ||
      host.startsWith('[') ||
      /^127\.|^10\.|^192\.168\.|^169\.254\.|^0\.|^172\.(1[6-9]|2\d|3[01])\./.test(host);

    if (isPrivateOrLocal) {
      return json(
        {
          ok: true,
          reachable: false,
          url: rawTarget,
          error: 'Only public HTTPS Anisette servers can be probed from Cloud Worker.',
        },
        400
      );
    }

    const started = Date.now();
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 4500) : null;
    try {
      const upstream = await fetch(parsedTarget.toString(), {
        method: 'GET',
        headers: { 'User-Agent': 'Sur-Sangrah-Anisette-Check/1.1' },
        signal: ctrl?.signal,
      });
      if (timer) clearTimeout(timer);
      const latencyMs = Date.now() - started;
      const bodyPreview = await upstream.text().catch(() => '');
      const hasProvisioningHeaders =
        /X-Apple-I-MD|anisette|adi|Provisioning|sidestore/i.test(bodyPreview) || upstream.ok;
      return json({
        ok: true,
        reachable: upstream.ok && hasProvisioningHeaders,
        status: upstream.status,
        latencyMs,
        url: parsedTarget.toString(),
      });
    } catch (err) {
      if (timer) clearTimeout(timer);
      return json({
        ok: true,
        reachable: false,
        status: 0,
        latencyMs: Date.now() - started,
        url: parsedTarget.toString(),
        error: err instanceof Error ? err.message : 'Connection timed out or unreachable.',
      });
    }
  }

  if (request.method === 'GET' && path === '/api/releases/latest/android') {
    const latest = await resolveReleaseForAsset(db, 'latest', 'androidUrl');
    const target = latest?.androidUrl || latest?.releasePageUrl || GITHUB_RELEASES_URL;
    return Response.redirect(target, 302);
  }

  if (request.method === 'GET' && path === '/api/releases/latest/ios') {
    const latest = await resolveReleaseForAsset(db, 'latest', 'iosUrl');
    const target = latest?.iosUrl || latest?.releasePageUrl || GITHUB_RELEASES_URL;
    return Response.redirect(target, 302);
  }

  const manifestMatch = path.match(/^\/api\/releases\/([^/]+)\/ios-manifest\.plist$/);
  if (request.method === 'GET' && manifestMatch) {
    const idOrLatest = decodeURIComponent(manifestMatch[1]);
    const rel = await resolveReleaseForAsset(db, idOrLatest, idOrLatest === 'latest' ? 'iosUrl' : undefined);
    if (!rel || !rel.iosUrl) {
      return json({ error: 'iOS IPA asset not found for this release.' }, 404);
    }
    const ipaProxyUrl = `${reqUrl.origin}/api/releases/${encodeURIComponent(rel.id)}/ios.ipa`;
    const xml = buildIosManifestPlist({
      ipaUrl: ipaProxyUrl,
      bundleId: IOS_BUNDLE_IDENTIFIER,
      version: rel.version,
      title: 'Sur Sangrah',
    });
    return new Response(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'no-store',
        ...CORS_HEADERS,
      },
    });
  }

  const iosBinaryMatch = path.match(/^\/api\/releases\/([^/]+)\/ios\.ipa$/);
  if (request.method === 'GET' && iosBinaryMatch) {
    const idOrLatest = decodeURIComponent(iosBinaryMatch[1]);
    const rel = await resolveReleaseForAsset(db, idOrLatest, idOrLatest === 'latest' ? 'iosUrl' : undefined);
    if (!rel || !rel.iosUrl) {
      return json({ error: 'iOS IPA download URL is not configured for this release.' }, 404);
    }
    const cleanVer = rel.version.replace(/[^a-zA-Z0-9._-]/g, '');
    return streamOrRedirectBinary(
      rel.iosUrl,
      'application/octet-stream',
      `SurSangrah-v${cleanVer}-b${rel.buildNumber}.ipa`
    );
  }

  const androidBinaryMatch = path.match(/^\/api\/releases\/([^/]+)\/android\.apk$/);
  if (request.method === 'GET' && androidBinaryMatch) {
    const idOrLatest = decodeURIComponent(androidBinaryMatch[1]);
    const rel = await resolveReleaseForAsset(db, idOrLatest, idOrLatest === 'latest' ? 'androidUrl' : undefined);
    if (!rel || !rel.androidUrl) {
      return json({ error: 'Android APK download URL is not configured for this release.' }, 404);
    }
    const cleanVer = rel.version.replace(/[^a-zA-Z0-9._-]/g, '');
    return streamOrRedirectBinary(
      rel.androidUrl,
      'application/vnd.android.package-archive',
      `SurSangrah-v${cleanVer}-b${rel.buildNumber}.apk`
    );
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
