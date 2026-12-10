import { Platform } from 'react-native';
import { DEFAULT_DRIVE_STRUCTURE, type DriveFolderConfig } from '@/config/appConfig';
import { syncRepo } from '@/db/repositories/syncRepo';
import { nowIso } from '@/utils/id';
import { getValidAccessToken } from './googleDriveAuth';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

export class DriveAccessScopeError extends Error {
  readonly fileId: string;
  constructor(message: string, fileId: string) {
    super(message);
    this.name = 'DriveAccessScopeError';
    this.fileId = fileId;
  }
}

export function isDriveReadScopeErrorMessage(msg: string): boolean {
  const lower = msg.toLowerCase();
  return (
    lower.includes('has not granted the app') ||
    lower.includes('insufficientpermissions') ||
    lower.includes('drive read access') ||
    lower.includes('drive.readonly')
  );
}

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  headRevisionId?: string;
  parents?: string[];
  appProperties?: Record<string, string>;
}

export interface DriveRevisionMeta {
  id: string;
  modifiedTime: string;
  size?: string;
  keepForever?: boolean;
}

export interface DriveClient {
  ensureFolderStructure(config?: DriveFolderConfig): Promise<Record<string, string>>;
  uploadJsonRecord(params: {
    folderId: string;
    fileName: string;
    data: unknown;
    existingFileId?: string | null;
    appProperties?: Record<string, string>;
  }): Promise<DriveFileMeta>;
  uploadBinaryResumable(params: {
    folderId: string;
    fileName: string;
    mimeType: string;
    localFilePath: string;
    existingFileId?: string | null;
    sessionUri?: string | null;
    onSessionUri?: (uri: string) => Promise<void>;
    onProgress?: (uploadedBytes: number, totalBytes: number) => Promise<void>;
  }): Promise<DriveFileMeta>;
  downloadFileToLocal(fileId: string, destinationPath: string): Promise<string>;
  getFileMetadata(fileId: string): Promise<DriveFileMeta>;
  downloadJsonFile<T>(fileId: string): Promise<T>;
  listFilesInFolder(folderId: string): Promise<DriveFileMeta[]>;
  searchFiles(query: string): Promise<DriveFileMeta[]>;
  renameOrMoveFile(fileId: string, opts: { name?: string; addParentId?: string; removeParentId?: string }): Promise<DriveFileMeta>;
  deleteFile(fileId: string): Promise<void>;
  listRevisions(fileId: string): Promise<DriveRevisionMeta[]>;
  downloadRevisionJson<T>(fileId: string, revisionId: string): Promise<T>;
  refreshQuota(): Promise<{ limit: number | null; usage: number | null }>;
}

async function authHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const token = await getValidAccessToken();
  if (!token) {
    throw new Error('Google Drive is not connected or session expired. Please reconnect your Google account.');
  }
  return {
    Authorization: `Bearer ${token}`,
    ...extra,
  };
}

async function ensureFolder(name: string, parentId?: string): Promise<string> {
  const safeName = name.replace(/'/g, "\\'");
  const parentFilter = parentId ? `'${parentId}' in parents and ` : '';
  const q = `${parentFilter}name = '${safeName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const headers = await authHeaders();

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
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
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

export const googleDriveApi: DriveClient = {
  async ensureFolderStructure(config: DriveFolderConfig = DEFAULT_DRIVE_STRUCTURE): Promise<Record<string, string>> {
    const map: Record<string, string> = {};
    const saveMapping = async (logicalKey: string, folderName: string, parentLogicalKey: string | null, cloudFolderId: string) => {
      map[logicalKey] = cloudFolderId;
      await syncRepo.saveDriveFolder({
        logicalKey,
        folderName,
        parentLogicalKey,
        cloudFolderId,
        updatedAt: nowIso(),
      });
    };

    const rootId = await ensureFolder(config.rootName);
    await saveMapping('root', config.rootName, null, rootId);

    const account = await syncRepo.getDriveAccount();
    if (account && account.rootFolderId !== rootId) {
      await syncRepo.upsertDriveAccount({ ...account, rootFolderId: rootId });
    }

    // Level 1 folders
    const dbId = await ensureFolder(config.database.folder, rootId);
    await saveMapping('database', config.database.folder, 'root', dbId);

    const pdfId = await ensureFolder(config.pdfBooks.folder, rootId);
    await saveMapping('pdfBooks', config.pdfBooks.folder, 'root', pdfId);

    const musicId = await ensureFolder(config.musicLibrary.folder, rootId);
    await saveMapping('musicLibrary', config.musicLibrary.folder, 'root', musicId);

    const postersId = await ensureFolder(config.posters.folder, rootId);
    await saveMapping('posters', config.posters.folder, 'root', postersId);

    const taalKitFolderName = config.taalKit?.folder || 'Taal Kit';
    const taalKitId = await ensureFolder(taalKitFolderName, rootId);
    await saveMapping('taalKit', taalKitFolderName, 'root', taalKitId);

    const topFolders: [string, string][] = [
      ['exports', config.exports],
      ['backups', config.backups],
      ['analytics', config.analytics],
      ['accessLogs', config.accessLogs],
    ];
    for (const [key, folderName] of topFolders) {
      const fId = await ensureFolder(folderName, rootId);
      await saveMapping(key, folderName, 'root', fId);
    }

    // Database subfolders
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
    for (const [key, name] of dbSubs) {
      await saveMapping(key, name, 'database', await ensureFolder(name, dbId));
    }

    // PDF Books subfolders
    const pdfSubs: [string, string][] = [
      ['pdfBooks.bhajanBooks', config.pdfBooks.bhajanBooks],
      ['pdfBooks.santvaniBooks', config.pdfBooks.santvaniBooks],
      ['pdfBooks.raagBooks', config.pdfBooks.raagBooks],
      ['pdfBooks.otherBooks', config.pdfBooks.otherBooks],
    ];
    for (const [key, name] of pdfSubs) {
      await saveMapping(key, name, 'pdfBooks', await ensureFolder(name, pdfId));
    }

    // Music Library subfolders
    const musicSubs: [string, string][] = [
      ['musicLibrary.audio', config.musicLibrary.audio],
      ['musicLibrary.albums', config.musicLibrary.albums],
      ['musicLibrary.instrumentals', config.musicLibrary.instrumentals],
      ['musicLibrary.tanpura', config.musicLibrary.tanpura],
      ['musicLibrary.otherMusic', config.musicLibrary.otherMusic],
    ];
    for (const [key, name] of musicSubs) {
      await saveMapping(key, name, 'musicLibrary', await ensureFolder(name, musicId));
    }

    // Posters subfolders
    const posterSubs: [string, string][] = [
      ['posters.templates', config.posters.templates],
      ['posters.drafts', config.posters.drafts],
      ['posters.exportedPosters', config.posters.exportedPosters],
      ['posters.assets', config.posters.assets || 'Poster Assets'],
    ];
    for (const [key, name] of posterSubs) {
      await saveMapping(key, name, 'posters', await ensureFolder(name, postersId));
    }

    // Taal Kit subfolders
    const taalSubs: [string, string][] = [
      ['taalKit.audio', config.taalKit?.audio || 'Audio'],
      ['taalKit.video', config.taalKit?.video || 'Video'],
    ];
    for (const [key, name] of taalSubs) {
      await saveMapping(key, name, 'taalKit', await ensureFolder(name, taalKitId));
    }

    return map;
  },

  async uploadJsonRecord({ folderId, fileName, data, existingFileId, appProperties }) {
    const boundary = `sur_sangrah_${Date.now()}`;
    const metadata: Record<string, unknown> = {
      name: fileName,
      mimeType: 'application/json',
      ...(existingFileId ? {} : { parents: [folderId] }),
      ...(appProperties ? { appProperties } : {}),
    };
    const body =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(data)}\r\n` +
      `--${boundary}--`;

    const headers = await authHeaders({
      'Content-Type': `multipart/related; boundary=${boundary}`,
    });

    const url = existingFileId
      ? `${DRIVE_UPLOAD_API}/files/${existingFileId}?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,headRevisionId,appProperties`
      : `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,headRevisionId,appProperties`;

    const res = await fetch(url, {
      method: existingFileId ? 'PATCH' : 'POST',
      headers,
      body,
    });

    if (!res.ok) {
      throw new Error(`Drive JSON upload failed (${res.status}): ${await res.text()}`);
    }
    return (await res.json()) as DriveFileMeta;
  },

  async uploadBinaryResumable({
    folderId,
    fileName,
    mimeType,
    localFilePath,
    existingFileId,
    sessionUri,
    onSessionUri,
    onProgress,
  }) {
    if (Platform.OS === 'web') {
      const blobRes = await fetch(localFilePath);
      const blob = await blobRes.blob();
      const totalBytes = blob.size;
      const headers = await authHeaders({
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': String(totalBytes),
      });
      const initUrl = existingFileId
        ? `${DRIVE_UPLOAD_API}/files/${existingFileId}?uploadType=resumable&fields=id,name,mimeType,size,modifiedTime,headRevisionId`
        : `${DRIVE_UPLOAD_API}/files?uploadType=resumable&fields=id,name,mimeType,size,modifiedTime,headRevisionId`;
      const initRes = await fetch(initUrl, {
        method: existingFileId ? 'PATCH' : 'POST',
        headers,
        body: JSON.stringify({ name: fileName, mimeType, ...(existingFileId ? {} : { parents: [folderId] }) }),
      });
      if (!initRes.ok) throw new Error(`Failed to initiate resumable upload (${initRes.status})`);
      const uploadUrl = initRes.headers.get('location') || initRes.headers.get('Location') || '';
      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': mimeType },
        body: blob,
      });
      if (!putRes.ok) throw new Error(`Upload failed (${putRes.status})`);
      if (onProgress) await onProgress(totalBytes, totalBytes);
      return (await putRes.json()) as DriveFileMeta;
    }

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { File } = require('expo-file-system') as typeof import('expo-file-system');
    const localFile = new File(localFilePath);
    if (!localFile.exists) {
      throw new Error(`Local file does not exist for upload: ${localFilePath}`);
    }
    const totalBytes = localFile.size;
    if (totalBytes <= 0) {
      throw new Error(`Cannot upload empty file: ${fileName}`);
    }

    let uploadUrl = sessionUri || '';
    let offset = 0;

    if (!uploadUrl) {
      const headers = await authHeaders({
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': String(totalBytes),
      });
      const initUrl = existingFileId
        ? `${DRIVE_UPLOAD_API}/files/${existingFileId}?uploadType=resumable&fields=id,name,mimeType,size,modifiedTime,headRevisionId`
        : `${DRIVE_UPLOAD_API}/files?uploadType=resumable&fields=id,name,mimeType,size,modifiedTime,headRevisionId`;

      const initRes = await fetch(initUrl, {
        method: existingFileId ? 'PATCH' : 'POST',
        headers,
        body: JSON.stringify({
          name: fileName,
          mimeType,
          ...(existingFileId ? {} : { parents: [folderId] }),
        }),
      });
      if (!initRes.ok) {
        throw new Error(`Failed to initiate resumable upload (${initRes.status})`);
      }
      uploadUrl = initRes.headers.get('location') || initRes.headers.get('Location') || '';
      if (!uploadUrl) {
        throw new Error('Google Drive did not return a resumable upload Location header.');
      }
      if (onSessionUri) {
        await onSessionUri(uploadUrl);
      }
    } else {
      // Query Google Drive for last committed byte range on resumed upload
      const probeRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Range': `bytes */${totalBytes}` },
      });
      if (probeRes.status === 308) {
        const range = probeRes.headers.get('Range');
        if (range) {
          const match = /bytes=0-(\d+)/.exec(range);
          if (match) {
            offset = Number(match[1]) + 1;
          }
        }
      } else if (probeRes.ok) {
        return (await probeRes.json()) as DriveFileMeta;
      }
    }

    const chunkSize = 512 * 1024; // 512 KB (multiple of 256 KB required by Drive API)
    const handle = localFile.open();
    try {
      handle.offset = offset;
      while (offset < totalBytes) {
        const remaining = totalBytes - offset;
        const length = Math.min(chunkSize, remaining);
        const chunk = await handle.readBytes(length);
        const end = offset + chunk.byteLength - 1;

        const chunkRes = await fetch(uploadUrl, {
          method: 'PUT',
          headers: {
            'Content-Type': mimeType,
            'Content-Range': `bytes ${offset}-${end}/${totalBytes}`,
          },
          body: chunk as unknown as BodyInit,
        });

        if (chunkRes.status === 308) {
          offset = end + 1;
          if (onProgress) await onProgress(offset, totalBytes);
        } else if (chunkRes.ok) {
          if (onProgress) await onProgress(totalBytes, totalBytes);
          return (await chunkRes.json()) as DriveFileMeta;
        } else {
          throw new Error(`Resumable chunk upload interrupted (${chunkRes.status})`);
        }
      }
    } finally {
      handle.close();
    }

    throw new Error('Resumable upload ended without completion metadata.');
  },

  async downloadFileToLocal(fileId: string, destinationPath: string): Promise<string> {
    const headers = await authHeaders();
    if (Platform.OS === 'web') {
      const res = await fetch(`${DRIVE_API}/files/${fileId}?alt=media`, { headers });
      if (!res.ok) {
        let detail = `Drive download failed (${res.status})`;
        try {
          const text = await res.text();
          const parsed = JSON.parse(text) as { error?: { message?: string } };
          if (parsed?.error?.message) detail = parsed.error.message;
        } catch {
          // keep fallback detail
        }
        if (res.status === 403 && isDriveReadScopeErrorMessage(detail)) {
          throw new DriveAccessScopeError(
            'Google Drive blocked reading this directly-uploaded file because your current session only has app-created file permission (drive.file). Re-authorize Google Drive once with Read Access (drive.readonly) to open direct Drive uploads.',
            fileId
          );
        }
        throw new Error(detail);
      }
      const blob = await res.blob();
      if (blob.size <= 18 * 1024 * 1024 && typeof FileReader !== 'undefined') {
        const dataUri = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to encode downloaded file'));
          reader.readAsDataURL(blob);
        });
        if (dataUri) return dataUri;
      }
      return URL.createObjectURL(blob);
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { File } = require('expo-file-system') as typeof import('expo-file-system');
    const destFile = new File(destinationPath);
    if (!destFile.parentDirectory.exists) {
      destFile.parentDirectory.create({ intermediates: true, idempotent: true });
    }
    try {
      const downloaded = await File.downloadFileAsync(
        `${DRIVE_API}/files/${fileId}?alt=media`,
        destFile,
        { headers, idempotent: true }
      );
      return downloaded.uri;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Drive download failed';
      if (msg.includes('403') || isDriveReadScopeErrorMessage(msg)) {
        throw new DriveAccessScopeError(
          'Google Drive blocked reading this directly-uploaded file because your current session only has app-created file permission (drive.file). Re-authorize Google Drive once with Read Access (drive.readonly) to open direct Drive uploads.',
          fileId
        );
      }
      throw err;
    }
  },

  async getFileMetadata(fileId: string): Promise<DriveFileMeta> {
    const headers = await authHeaders();
    const res = await fetch(
      `${DRIVE_API}/files/${fileId}?fields=id,name,mimeType,size,modifiedTime,headRevisionId,parents,appProperties`,
      { headers }
    );
    if (!res.ok) throw new Error(`Failed to fetch Drive metadata (${res.status})`);
    return (await res.json()) as DriveFileMeta;
  },

  async downloadJsonFile<T>(fileId: string): Promise<T> {
    const headers = await authHeaders();
    const res = await fetch(`${DRIVE_API}/files/${fileId}?alt=media`, { headers });
    if (!res.ok) throw new Error(`Failed to download JSON (${res.status})`);
    return (await res.json()) as T;
  },

  async listFilesInFolder(folderId: string): Promise<DriveFileMeta[]> {
    const headers = await authHeaders();
    const q = `'${folderId}' in parents and trashed = false`;
    const res = await fetch(
      `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType,size,modifiedTime,headRevisionId,parents,appProperties)&pageSize=200`,
      { headers }
    );
    if (!res.ok) throw new Error(`Failed to list Drive folder (${res.status})`);
    const data = (await res.json()) as { files?: DriveFileMeta[] };
    return data.files ?? [];
  },

  async searchFiles(query: string): Promise<DriveFileMeta[]> {
    const headers = await authHeaders();
    const trimmed = query.trim();
    const lower = trimmed.toLowerCase();
    const safe = trimmed.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

    let q: string;
    if (!trimmed || trimmed === '.' || trimmed === '*') {
      q = "mimeType != 'application/vnd.google-apps.folder' and trashed = false";
    } else if (lower === '.pdf' || lower === 'pdf') {
      q = "(mimeType = 'application/pdf' or name contains '.pdf') and trashed = false";
    } else if (lower === 'audio' || lower === '.mp3') {
      q = "(mimeType contains 'audio/' or name contains '.mp3' or name contains '.wav' or name contains '.m4a' or name contains '.aac') and trashed = false";
    } else {
      q = `name contains '${safe}' and trashed = false`;
    }

    const res = await fetch(
      `${DRIVE_API}/files?q=${encodeURIComponent(q)}&orderBy=modifiedTime desc&fields=files(id,name,mimeType,size,modifiedTime,headRevisionId,parents,appProperties)&pageSize=100`,
      { headers }
    );
    if (!res.ok) throw new Error(`Drive search failed (${res.status})`);
    const data = (await res.json()) as { files?: DriveFileMeta[] };
    return data.files ?? [];
  },

  async renameOrMoveFile(fileId, opts) {
    const headers = await authHeaders({ 'Content-Type': 'application/json' });
    const params = new URLSearchParams({
      fields: 'id,name,mimeType,size,modifiedTime,headRevisionId,parents',
    });
    if (opts.addParentId) params.set('addParents', opts.addParentId);
    if (opts.removeParentId) params.set('removeParents', opts.removeParentId);

    const res = await fetch(`${DRIVE_API}/files/${fileId}?${params.toString()}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(opts.name ? { name: opts.name } : {}),
    });
    if (!res.ok) throw new Error(`Drive rename/move failed (${res.status})`);
    return (await res.json()) as DriveFileMeta;
  },

  async deleteFile(fileId: string): Promise<void> {
    const headers = await authHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`${DRIVE_API}/files/${fileId}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ trashed: true }),
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(`Drive delete failed (${res.status})`);
    }
  },

  async listRevisions(fileId: string): Promise<DriveRevisionMeta[]> {
    const headers = await authHeaders();
    const res = await fetch(
      `${DRIVE_API}/files/${fileId}/revisions?fields=revisions(id,modifiedTime,size,keepForever)`,
      { headers }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { revisions?: DriveRevisionMeta[] };
    return data.revisions ?? [];
  },

  async downloadRevisionJson<T>(fileId: string, revisionId: string): Promise<T> {
    const headers = await authHeaders();
    const res = await fetch(`${DRIVE_API}/files/${fileId}/revisions/${revisionId}?alt=media`, { headers });
    if (!res.ok) throw new Error(`Failed to fetch revision (${res.status})`);
    return (await res.json()) as T;
  },

  async refreshQuota(): Promise<{ limit: number | null; usage: number | null }> {
    const headers = await authHeaders();
    const res = await fetch(`${DRIVE_API}/about?fields=storageQuota`, { headers });
    if (!res.ok) return { limit: null, usage: null };
    const data = (await res.json()) as { storageQuota?: { limit?: string; usage?: string } };
    const limit = data.storageQuota?.limit ? Number(data.storageQuota.limit) : null;
    const usage = data.storageQuota?.usage ? Number(data.storageQuota.usage) : null;
    const acc = await syncRepo.getDriveAccount();
    if (acc) {
      await syncRepo.upsertDriveAccount({ ...acc, quotaLimitBytes: limit, quotaUsedBytes: usage });
    }
    return { limit, usage };
  },
};
