import type {
  AdminAboutDeveloperConfig,
  AdminIosDistributionConfig,
} from '../types/models';

export const DEFAULT_ABOUT_DEVELOPER_CONFIG: AdminAboutDeveloperConfig = {
  masterDescription:
    'Sur Sangrah is an offline-first, cross-platform devotional and classical music studio for Bhajan, Santvani, Saakhi/Doha, 8-Prahar & Raag study, Harmonium tuner, Riyaz practice, PDF Books reader, Event calendar, Taal Kit, and Poster Studio.',
  developerTapCount: 7,
  allowDeveloperInfoReveal: true,
  showDeveloperName: true,
  showDeveloperEmail: true,
  showDeveloperDonate: true,
  developerName: 'RAJESH PATADIYA',
  developerEmail: 'job.rajeshpatadiya@gmail.com',
  donateUpiId: '7359061343@apl',
  donateLabel: 'Support Sur Sangrah Development (UPI)',
  donateNote: 'Scan QR or tap Pay with UPI (GPay, PhonePe, Paytm, BHIM, Amazon Pay)',
};

export const ANISETTE_SERVER_PRESETS: { label: string; url: string }[] = [
  { label: 'SideStore Official (ani.sidestore.io)', url: 'https://ani.sidestore.io' },
  { label: 'Anisette v3 Mirror (ani.845.network)', url: 'https://ani.845.network' },
  { label: 'Public Anisette (anisette.000.pe)', url: 'https://anisette.000.pe' },
];

export const SELF_HOSTED_ANISETTE_DOCKER_CMD =
  'docker run -d --restart=always -p 6969:6969 --name anisette-v3 ghcr.io/dadoum/anisette-v3-server';

export const DEFAULT_IOS_DISTRIBUTION_CONFIG: AdminIosDistributionConfig = {
  anisetteServerUrl: 'https://ani.sidestore.io',
  backupAnisetteUrls: ['https://ani.845.network', 'https://anisette.000.pe'],
  altStoreSourceEnabled: true,
  preferredSideloadApp: 'sidestore',
  directOtaHint:
    'For permanent zero-expiry iPhone usage: use TrollStore (iOS 14–17.0), SideStore + LiveContainer with Anisette v3 (auto-refreshes over Wi-Fi with free Apple ID), or Safari "Add to Home Screen" (works on all iOS versions with zero expiry).',
};

export interface PublicAboutAndIosPayload {
  aboutApp: AdminAboutDeveloperConfig;
  iosDistribution: AdminIosDistributionConfig;
}

/**
 * Extracts and normalizes About App, Developer Info, and iOS Anisette configuration from developerConfigJson.
 */
export function parseAboutAndIosFromDeveloperJson(
  rawJson?: string | null
): PublicAboutAndIosPayload {
  let parsed: {
    aboutApp?: Partial<AdminAboutDeveloperConfig>;
    iosDistribution?: Partial<AdminIosDistributionConfig>;
  } = {};

  if (rawJson && typeof rawJson === 'string') {
    try {
      const obj = JSON.parse(rawJson);
      if (obj && typeof obj === 'object') {
        parsed = obj as typeof parsed;
      }
    } catch {
      parsed = {};
    }
  }

  const aboutIn = parsed.aboutApp || {};
  const iosIn = parsed.iosDistribution || {};

  return {
    aboutApp: {
      masterDescription:
        (aboutIn.masterDescription ?? DEFAULT_ABOUT_DEVELOPER_CONFIG.masterDescription).trim() ||
        DEFAULT_ABOUT_DEVELOPER_CONFIG.masterDescription,
      developerTapCount: Math.max(
        3,
        Math.min(15, Number(aboutIn.developerTapCount || DEFAULT_ABOUT_DEVELOPER_CONFIG.developerTapCount))
      ),
      allowDeveloperInfoReveal:
        aboutIn.allowDeveloperInfoReveal ?? DEFAULT_ABOUT_DEVELOPER_CONFIG.allowDeveloperInfoReveal,
      showDeveloperName: aboutIn.showDeveloperName ?? DEFAULT_ABOUT_DEVELOPER_CONFIG.showDeveloperName,
      showDeveloperEmail: aboutIn.showDeveloperEmail ?? DEFAULT_ABOUT_DEVELOPER_CONFIG.showDeveloperEmail,
      showDeveloperDonate:
        aboutIn.showDeveloperDonate ?? DEFAULT_ABOUT_DEVELOPER_CONFIG.showDeveloperDonate,
      developerName: (aboutIn.developerName ?? DEFAULT_ABOUT_DEVELOPER_CONFIG.developerName).trim(),
      developerEmail: (aboutIn.developerEmail ?? DEFAULT_ABOUT_DEVELOPER_CONFIG.developerEmail).trim(),
      donateUpiId: (aboutIn.donateUpiId ?? DEFAULT_ABOUT_DEVELOPER_CONFIG.donateUpiId).trim(),
      donateLabel:
        (aboutIn.donateLabel ?? DEFAULT_ABOUT_DEVELOPER_CONFIG.donateLabel).trim() ||
        DEFAULT_ABOUT_DEVELOPER_CONFIG.donateLabel,
      donateNote: (aboutIn.donateNote ?? DEFAULT_ABOUT_DEVELOPER_CONFIG.donateNote ?? '').trim(),
    },
    iosDistribution: {
      anisetteServerUrl:
        (iosIn.anisetteServerUrl ?? DEFAULT_IOS_DISTRIBUTION_CONFIG.anisetteServerUrl).trim() ||
        DEFAULT_IOS_DISTRIBUTION_CONFIG.anisetteServerUrl,
      backupAnisetteUrls: Array.isArray(iosIn.backupAnisetteUrls) && iosIn.backupAnisetteUrls.length > 0
        ? iosIn.backupAnisetteUrls.map((u) => String(u || '').trim()).filter(Boolean)
        : DEFAULT_IOS_DISTRIBUTION_CONFIG.backupAnisetteUrls,
      altStoreSourceEnabled:
        iosIn.altStoreSourceEnabled ?? DEFAULT_IOS_DISTRIBUTION_CONFIG.altStoreSourceEnabled,
      preferredSideloadApp:
        iosIn.preferredSideloadApp === 'altstore' ? 'altstore' : 'sidestore',
      directOtaHint:
        (iosIn.directOtaHint ?? DEFAULT_IOS_DISTRIBUTION_CONFIG.directOtaHint).trim() ||
        DEFAULT_IOS_DISTRIBUTION_CONFIG.directOtaHint,
    },
  };
}

/**
 * Redacts hidden developer fields for unauthenticated public endpoints (respecting Admin visibility toggles).
 */
export function buildPublicSafeAboutPayload(
  rawJson?: string | null
): PublicAboutAndIosPayload {
  const { aboutApp, iosDistribution } = parseAboutAndIosFromDeveloperJson(rawJson);
  const revealAllowed = Boolean(aboutApp.allowDeveloperInfoReveal);
  return {
    aboutApp: {
      ...aboutApp,
      developerName: revealAllowed && aboutApp.showDeveloperName ? aboutApp.developerName : '',
      developerEmail: revealAllowed && aboutApp.showDeveloperEmail ? aboutApp.developerEmail : '',
      donateUpiId: revealAllowed && aboutApp.showDeveloperDonate ? aboutApp.donateUpiId : '',
      donateLabel: revealAllowed && aboutApp.showDeveloperDonate ? aboutApp.donateLabel : '',
      donateNote: revealAllowed && aboutApp.showDeveloperDonate ? aboutApp.donateNote : '',
    },
    iosDistribution,
  };
}

/**
 * Builds an NPCI-standard UPI payment deep link suitable for both QR code encoding and UPI intent apps.
 */
export function buildUpiPaymentUri(params: {
  upiId: string;
  payeeName?: string;
  note?: string;
}): string {
  const pa = params.upiId.trim();
  const pn = (params.payeeName || 'Sur Sangrah').trim();
  const tn = (params.note || 'Support Sur Sangrah').trim();
  const qs = new URLSearchParams({
    pa,
    pn,
    tn,
    cu: 'INR',
  });
  return `upi://pay?${qs.toString()}`;
}
