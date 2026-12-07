import { Platform } from 'react-native';
import * as AuthSession from 'expo-auth-session';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { APP_CONFIG } from '@/config/appConfig';
import { syncRepo } from '@/db/repositories/syncRepo';
import type { DriveAccount } from '@/types/models';
import { nowIso } from '@/utils/id';

WebBrowser.maybeCompleteAuthSession();

const SECURE_KEY_TOKENS = 'sur_sangrah_google_oauth_tokens';

export interface StoredOAuthTokens {
  accessToken: string;
  refreshToken: string | null;
  expiresAtMs: number;
  scope: string;
}

export const GOOGLE_DISCOVERY: AuthSession.DiscoveryDocument = {
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
  revocationEndpoint: 'https://oauth2.googleapis.com/revoke',
};

export function getGoogleClientId(): string {
  if (Platform.OS === 'ios') return APP_CONFIG.oauth.iosClientId;
  if (Platform.OS === 'android') return APP_CONFIG.oauth.androidClientId;
  return APP_CONFIG.oauth.webClientId;
}

export function isOAuthConfigured(): boolean {
  const id = getGoogleClientId();
  return Boolean(id && !id.startsWith('your-'));
}

export async function getStoredTokens(): Promise<StoredOAuthTokens | null> {
  try {
    const raw = await SecureStore.getItemAsync(SECURE_KEY_TOKENS);
    if (!raw) return null;
    return JSON.parse(raw) as StoredOAuthTokens;
  } catch {
    return null;
  }
}

export async function saveStoredTokens(tokens: StoredOAuthTokens): Promise<void> {
  await SecureStore.setItemAsync(SECURE_KEY_TOKENS, JSON.stringify(tokens));
}

export async function clearStoredTokens(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(SECURE_KEY_TOKENS);
  } catch {
    // Ignore when unavailable in test env
  }
}

export async function getValidAccessToken(): Promise<string | null> {
  const tokens = await getStoredTokens();
  if (!tokens) return null;

  if (Date.now() < tokens.expiresAtMs - 60_000) {
    return tokens.accessToken;
  }

  if (!tokens.refreshToken) {
    return null;
  }

  const clientId = getGoogleClientId();
  if (!clientId) return null;

  try {
    const body = new URLSearchParams({
      client_id: clientId,
      grant_type: 'refresh_token',
      refresh_token: tokens.refreshToken,
    });
    const res = await fetch(GOOGLE_DISCOVERY.tokenEndpoint!, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      access_token: string;
      expires_in?: number;
      scope?: string;
    };
    const next: StoredOAuthTokens = {
      accessToken: data.access_token,
      refreshToken: tokens.refreshToken,
      expiresAtMs: Date.now() + (data.expires_in ?? 3600) * 1000,
      scope: data.scope ?? tokens.scope,
    };
    await saveStoredTokens(next);
    return next.accessToken;
  } catch {
    return null;
  }
}

export async function completeGoogleSignIn(params: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
}): Promise<DriveAccount> {
  const clientId = getGoogleClientId();
  if (!clientId || !isOAuthConfigured()) {
    throw new Error(
      'Google OAuth Client ID is not configured. Copy .env.example to .env and add your Google Cloud Console OAuth Client IDs.'
    );
  }

  const tokenResult = await AuthSession.exchangeCodeAsync(
    {
      clientId,
      code: params.code,
      redirectUri: params.redirectUri,
      extraParams: { code_verifier: params.codeVerifier },
    },
    GOOGLE_DISCOVERY
  );

  const tokens: StoredOAuthTokens = {
    accessToken: tokenResult.accessToken,
    refreshToken: tokenResult.refreshToken ?? null,
    expiresAtMs: Date.now() + (tokenResult.expiresIn ?? 3600) * 1000,
    scope: tokenResult.scope ?? APP_CONFIG.oauth.scopes.join(' '),
  };
  await saveStoredTokens(tokens);

  // Fetch Google user profile & Drive quota
  const [userRes, aboutRes] = await Promise.all([
    fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokens.accessToken}` },
    }),
    fetch('https://www.googleapis.com/drive/v3/about?fields=storageQuota,user', {
      headers: { Authorization: `Bearer ${tokens.accessToken}` },
    }),
  ]);

  if (!userRes.ok) {
    throw new Error('Failed to fetch Google user profile.');
  }

  const userJson = (await userRes.json()) as {
    sub?: string;
    email?: string;
    name?: string;
    picture?: string;
  };
  const aboutJson = aboutRes.ok
    ? ((await aboutRes.json()) as {
        storageQuota?: { limit?: string; usage?: string };
      })
    : {};

  const account: DriveAccount = {
    id: userJson.sub || userJson.email || 'google-drive-user',
    email: userJson.email || '',
    displayName: userJson.name || userJson.email || 'Google Drive User',
    photoUrl: userJson.picture ?? null,
    connectedAt: nowIso(),
    rootFolderId: null,
    quotaLimitBytes: aboutJson.storageQuota?.limit ? Number(aboutJson.storageQuota.limit) : null,
    quotaUsedBytes: aboutJson.storageQuota?.usage ? Number(aboutJson.storageQuota.usage) : null,
    lastSyncedAt: null,
  };

  await syncRepo.upsertDriveAccount(account);
  return account;
}

export async function disconnectGoogleDrive(): Promise<void> {
  const tokens = await getStoredTokens();
  if (tokens?.accessToken) {
    try {
      await fetch(
        `${GOOGLE_DISCOVERY.revocationEndpoint}?token=${encodeURIComponent(tokens.accessToken)}`,
        { method: 'POST' }
      );
    } catch {
      // Best-effort revocation when offline
    }
  }
  await clearStoredTokens();
  await syncRepo.disconnectDriveAccount();
}
