import { Platform } from 'react-native';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { APP_CONFIG } from '@/config/appConfig';
import { settingsRepo } from '@/db/repositories/settingsRepo';
import { syncRepo } from '@/db/repositories/syncRepo';
import { cloudApi } from '@/services/cloudApi';
import { SECURE_KEY_CLOUD_AUTH_TOKEN } from '@/services/storageBackends/centralCloudAdapter';
import type { DriveAccount } from '@/types/models';
import { getActiveGlobalSettings, getActiveUser } from '@/utils/activeUserContext';
import { isRunningInExpoGo } from '@/utils/expoRuntime';
import { nowIso } from '@/utils/id';
import { deleteSecureItem, getSecureItem, setSecureItem } from '@/utils/secureStorage';

try {
  WebBrowser.maybeCompleteAuthSession();
} catch {
  // Ignore COOP popup restrictions on web; same-tab redirect handles web OAuth.
}

const SECURE_KEY_TOKENS = 'sur_sangrah_google_oauth_tokens';
const WEB_OAUTH_STATE_KEY = 'sur_sangrah_web_oauth_state';
const WEB_OAUTH_RETURN_TO_KEY = 'sur_sangrah_web_oauth_return_to';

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
    const origin =
      typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
    const redirectUri =
      explicitRedirect || (origin ? `${origin}/drive` : AuthSession.makeRedirectUri({ path: 'drive' }));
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
  const missingKey =
    Platform.OS === 'ios' ? 'EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID' : 'EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID';
  return {
    clientId: nativeClientId,
    redirectUri,
    canUseBrowserOAuth: configured,
    blockReason: configured
      ? null
      : `Add ${missingKey} in GitHub Secrets/Variables (or .env) and rebuild the app, or use Token Connect right now.`,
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

export function tokenScopeIncludesDirectDriveRead(scope: string | null | undefined): boolean {
  if (!scope) return false;
  const parts = scope.trim().split(/\s+/);
  return (
    parts.includes('https://www.googleapis.com/auth/drive.readonly') ||
    parts.includes('https://www.googleapis.com/auth/drive')
  );
}

export async function hasDirectDriveReadScope(): Promise<boolean> {
  const tokens = await getStoredTokens();
  if (tokens) {
    return tokenScopeIncludesDirectDriveRead(tokens.scope);
  }
  const md = getActiveGlobalSettings()?.masterDrive;
  if (md?.connected) {
    return Boolean(md.hasDirectReadScope);
  }
  return false;
}

export async function canUseCloudMasterDriveRelay(): Promise<boolean> {
  const cloudToken = await getSecureItem(SECURE_KEY_CLOUD_AUTH_TOKEN, 'session');
  if (!cloudToken) return false;
  if (getActiveGlobalSettings()?.masterDrive?.connected) return true;
  const acc = await syncRepo.getDriveAccount().catch(() => null);
  return acc?.id === 'master-cloud-drive';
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
  return await fetchAndSaveGoogleProfile(clean, tokens);
}

async function publishAdminMasterDriveIfApplicable(
  account: DriveAccount,
  tokens: StoredOAuthTokens
): Promise<void> {
  const user = getActiveUser();
  if (user?.role !== 'admin') return;
  try {
    const appSettings = await settingsRepo.getSettings().catch(() => null);
    await cloudApi.adminConnectMasterDrive({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAtMs: tokens.expiresAtMs,
      scope: tokens.scope,
      email: account.email,
      displayName: account.displayName,
      photoUrl: account.photoUrl,
      rootFolderName: appSettings?.driveRootFolderName || 'Sur Sangrah',
      quotaLimitBytes: account.quotaLimitBytes,
      quotaUsedBytes: account.quotaUsedBytes,
    });
  } catch {
    // Offline or non-cloud mode; local Drive connection still succeeds
  }
}

async function fetchAndSaveGoogleProfile(
  accessToken: string,
  tokensForCloud?: StoredOAuthTokens
): Promise<DriveAccount> {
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
    throw new Error('Google rejected this OAuth token. Ensure drive.file, drive.readonly, and userinfo scopes are enabled.');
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
  if (tokensForCloud) {
    await publishAdminMasterDriveIfApplicable(account, tokensForCloud);
  }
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

  return await fetchAndSaveGoogleProfile(tokens.accessToken, tokens);
}

export function generateWebOAuthState(): string {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Web SPAs with COOP same-origin headers cannot safely use popup window.opener
 * or confidential Web Client code exchange without exposing client_secret.
 * Same-tab OAuth 2.0 token flow avoids both issues cleanly on static web hosts.
 */
export function buildWebGoogleImplicitAuthUrl(
  redirectUri?: string,
  options?: { promptConsent?: boolean }
): {
  authUrl: string;
  state: string;
  redirectUri: string;
} {
  const cfg = getGoogleOAuthRuntimeConfig();
  const targetRedirect = redirectUri || cfg.redirectUri;
  if (!cfg.clientId || cfg.clientId.startsWith('your-')) {
    throw new Error(
      'Google Web OAuth Client ID is not configured. Set EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID in Cloudflare Build variables.'
    );
  }
  const state = generateWebOAuthState();
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: targetRedirect,
    response_type: 'token',
    scope: APP_CONFIG.oauth.scopes.join(' '),
    include_granted_scopes: 'true',
    prompt: options?.promptConsent ? 'consent select_account' : 'select_account',
    state,
  });
  return {
    authUrl: `${GOOGLE_DISCOVERY.authorizationEndpoint}?${params.toString()}`,
    state,
    redirectUri: targetRedirect,
  };
}

export function startWebGoogleImplicitSignIn(
  redirectUri?: string,
  options?: { promptConsent?: boolean; returnToPath?: string }
): void {
  if (typeof window === 'undefined') {
    throw new Error('Web OAuth redirect is only available in a browser.');
  }
  const { authUrl, state } = buildWebGoogleImplicitAuthUrl(redirectUri, {
    promptConsent: options?.promptConsent,
  });
  window.sessionStorage.setItem(WEB_OAUTH_STATE_KEY, state);
  if (options?.returnToPath) {
    window.sessionStorage.setItem(WEB_OAUTH_RETURN_TO_KEY, options.returnToPath);
  } else {
    window.sessionStorage.removeItem(WEB_OAUTH_RETURN_TO_KEY);
  }
  window.location.assign(authUrl);
}

export async function consumeWebOAuthHashCallback(): Promise<{
  handled: boolean;
  account?: DriveAccount;
  error?: string;
  returnToPath?: string;
}> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return { handled: false };
  }
  const rawHash = window.location.hash;
  if (!rawHash || rawHash.length < 2) {
    return { handled: false };
  }

  const params = new URLSearchParams(rawHash.slice(1));
  const accessToken = params.get('access_token');
  const oauthError = params.get('error');
  const expectedState = window.sessionStorage.getItem(WEB_OAUTH_STATE_KEY);

  if (!accessToken && !(oauthError && expectedState)) {
    return { handled: false };
  }

  const returnToPath = window.sessionStorage.getItem(WEB_OAUTH_RETURN_TO_KEY) || undefined;
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  window.sessionStorage.removeItem(WEB_OAUTH_STATE_KEY);
  window.sessionStorage.removeItem(WEB_OAUTH_RETURN_TO_KEY);

  const returnedState = params.get('state');
  if (expectedState && returnedState !== expectedState) {
    return { handled: true, error: 'OAuth state verification failed. Please try connecting again.' };
  }

  if (oauthError || !accessToken) {
    return {
      handled: true,
      error: params.get('error_description') || oauthError || 'Google authorization was cancelled.',
    };
  }

  const expiresInSec = Math.max(60, Number(params.get('expires_in') || 3600));
  const tokens: StoredOAuthTokens = {
    accessToken,
    refreshToken: null,
    expiresAtMs: Date.now() + expiresInSec * 1000,
    scope: params.get('scope') || APP_CONFIG.oauth.scopes.join(' '),
  };
  await saveStoredTokens(tokens);
  const account = await fetchAndSaveGoogleProfile(accessToken, tokens);
  return { handled: true, account, returnToPath };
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
  if (getActiveUser()?.role === 'admin') {
    await cloudApi.adminDisconnectMasterDrive().catch(() => undefined);
  }
}
