import { Platform } from 'react-native';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { APP_CONFIG } from '@/config/appConfig';
import { syncRepo } from '@/db/repositories/syncRepo';
import type { DriveAccount } from '@/types/models';
import { isRunningInExpoGo } from '@/utils/expoRuntime';
import { nowIso } from '@/utils/id';
import { deleteSecureItem, getSecureItem, setSecureItem } from '@/utils/secureStorage';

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

export function getReversedGoogleClientScheme(clientId: string): string | null {
  const trimmed = clientId.trim();
  const suffix = '.apps.googleusercontent.com';
  if (!trimmed.endsWith(suffix)) return null;
  const prefix = trimmed.slice(0, -suffix.length);
  return prefix ? `com.googleusercontent.apps.${prefix}` : null;
}

export function getGoogleClientId(): string {
  if (Platform.OS === 'ios') return APP_CONFIG.oauth.iosClientId;
  if (Platform.OS === 'android') return APP_CONFIG.oauth.androidClientId;
  return APP_CONFIG.oauth.webClientId;
}

export function getGoogleOAuthRuntimeConfig(): {
  clientId: string;
  redirectUri: string;
  canUseBrowserOAuth: boolean;
  blockReason: string | null;
} {
  const explicitRedirect = (process.env.EXPO_PUBLIC_GOOGLE_REDIRECT_URI || '').trim();
  const webId = APP_CONFIG.oauth.webClientId;

  if (Platform.OS === 'web') {
    const redirectUri = explicitRedirect || AuthSession.makeRedirectUri();
    const configured = Boolean(webId && !webId.startsWith('your-'));
    return {
      clientId: webId,
      redirectUri,
      canUseBrowserOAuth: configured,
      blockReason: configured
        ? null
        : 'Add EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID and whitelist this Web Redirect URI in Google Cloud Console.',
    };
  }

  if (isRunningInExpoGo()) {
    const webConfigured = Boolean(webId && !webId.startsWith('your-') && explicitRedirect.startsWith('https://'));
    if (webConfigured) {
      return {
        clientId: webId,
        redirectUri: explicitRedirect,
        canUseBrowserOAuth: true,
        blockReason: null,
      };
    }
    return {
      clientId: webId || getGoogleClientId(),
      redirectUri: AuthSession.makeRedirectUri({ scheme: 'sursangrah' }),
      canUseBrowserOAuth: false,
      blockReason:
        'Google blocks exp:// redirect URIs in Expo Go with Error 400 (invalid_request). Use Quick Connect with Access Token below, sign in from the Web app, or install the IPA/APK build.',
    };
  }

  const nativeClientId = getGoogleClientId();
  const reversedScheme = getReversedGoogleClientScheme(nativeClientId);
  const redirectUri =
    explicitRedirect ||
    (reversedScheme
      ? `${reversedScheme}:/oauth2redirect/google`
      : AuthSession.makeRedirectUri({ scheme: 'sursangrah' }));

  const configured = Boolean(nativeClientId && !nativeClientId.startsWith('your-'));
  return {
    clientId: nativeClientId,
    redirectUri,
    canUseBrowserOAuth: configured,
    blockReason: configured
      ? null
      : 'Google OAuth Client ID is not configured in .env / build secrets.',
  };
}

export function isOAuthConfigured(): boolean {
  const { clientId } = getGoogleOAuthRuntimeConfig();
  return Boolean(clientId && !clientId.startsWith('your-'));
}

export async function getStoredTokens(): Promise<StoredOAuthTokens | null> {
  try {
    const raw = await getSecureItem(SECURE_KEY_TOKENS, 'session');
    if (!raw) return null;
    return JSON.parse(raw) as StoredOAuthTokens;
  } catch {
    return null;
  }
}

export async function saveStoredTokens(tokens: StoredOAuthTokens): Promise<void> {
  await setSecureItem(SECURE_KEY_TOKENS, JSON.stringify(tokens), 'session');
}

export async function clearStoredTokens(): Promise<void> {
  await deleteSecureItem(SECURE_KEY_TOKENS, 'session');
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

export async function connectWithAccessToken(accessToken: string): Promise<DriveAccount> {
  const clean = accessToken.trim();
  if (!clean) {
    throw new Error('Paste a valid Google OAuth access token.');
  }
  const tokens: StoredOAuthTokens = {
    accessToken: clean,
    refreshToken: null,
    expiresAtMs: Date.now() + 55 * 60 * 1000,
    scope: APP_CONFIG.oauth.scopes.join(' '),
  };
  await saveStoredTokens(tokens);
  return await fetchAndSaveGoogleProfile(clean);
}

async function fetchAndSaveGoogleProfile(accessToken: string): Promise<DriveAccount> {
  // Fetch Google user profile & Drive quota
  const [userRes, aboutRes] = await Promise.all([
    fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
    fetch('https://www.googleapis.com/drive/v3/about?fields=storageQuota,user', {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
  ]);

  if (!userRes.ok && !aboutRes.ok) {
    await clearStoredTokens();
    throw new Error('Google rejected this OAuth token. Ensure drive.file and userinfo scopes are enabled.');
  }

  const userJson = userRes.ok
    ? ((await userRes.json()) as {
        sub?: string;
        email?: string;
        name?: string;
        picture?: string;
      })
    : {};
  const aboutJson = aboutRes.ok
    ? ((await aboutRes.json()) as {
        storageQuota?: { limit?: string; usage?: string };
        user?: { displayName?: string; emailAddress?: string; photoLink?: string };
      })
    : {};

  const email = userJson.email || aboutJson.user?.emailAddress || '';
  const displayName = userJson.name || aboutJson.user?.displayName || email || 'Google Drive User';
  const account: DriveAccount = {
    id: userJson.sub || email || 'google-drive-user',
    email,
    displayName,
    photoUrl: userJson.picture ?? aboutJson.user?.photoLink ?? null,
    connectedAt: nowIso(),
    rootFolderId: null,
    quotaLimitBytes: aboutJson.storageQuota?.limit ? Number(aboutJson.storageQuota.limit) : null,
    quotaUsedBytes: aboutJson.storageQuota?.usage ? Number(aboutJson.storageQuota.usage) : null,
    lastSyncedAt: null,
  };

  await syncRepo.upsertDriveAccount(account);
  return account;
}

export async function completeGoogleSignIn(params: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  clientId?: string;
}): Promise<DriveAccount> {
  const clientId = params.clientId || getGoogleOAuthRuntimeConfig().clientId;
  if (!clientId || clientId.startsWith('your-')) {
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

  return await fetchAndSaveGoogleProfile(tokens.accessToken);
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
