export interface DriveFolderConfig {
  rootName: string;
  database: {
    folder: string;
    categories: string;
    bhajans: string;
    songs: string;
    raags: string;
    prahars: string;
    playlists: string;
    performanceLists: string;
    favorites: string;
    taalKit: string;
    events: string;
    settings: string;
  };
  pdfBooks: {
    folder: string;
    bhajanBooks: string;
    santvaniBooks: string;
    raagBooks: string;
    otherBooks: string;
  };
  musicLibrary: {
    folder: string;
    audio: string;
    albums: string;
    instrumentals: string;
    tanpura: string;
    otherMusic: string;
  };
  taalKit: {
    folder: string;
    audio: string;
    video: string;
  };
  posters: {
    folder: string;
    templates: string;
    drafts: string;
    exportedPosters: string;
    assets?: string;
  };
  exports: string;
  backups: string;
  analytics: string;
  accessLogs: string;
}

export const DEFAULT_DRIVE_STRUCTURE: DriveFolderConfig = {
  rootName: process.env.EXPO_PUBLIC_DRIVE_ROOT_FOLDER || 'Sur Sangrah',
  database: {
    folder: 'Database',
    categories: 'Categories',
    bhajans: 'Bhajans',
    songs: 'Songs',
    raags: 'Raags',
    prahars: 'Prahars',
    playlists: 'Playlists',
    performanceLists: 'Performance Lists',
    favorites: 'Favorites',
    taalKit: 'Taal Kit',
    events: 'Events',
    settings: 'Settings',
  },
  pdfBooks: {
    folder: 'PDF Books',
    bhajanBooks: 'Bhajan Books',
    santvaniBooks: 'Santvani Books',
    raagBooks: 'Raag Books',
    otherBooks: 'Other Books',
  },
  musicLibrary: {
    folder: 'Music Library',
    audio: 'Audio',
    albums: 'Albums',
    instrumentals: 'Instrumentals',
    tanpura: 'Tanpura',
    otherMusic: 'Other Music',
  },
  taalKit: {
    folder: 'Taal Kit',
    audio: 'Audio',
    video: 'Video',
  },
  posters: {
    folder: 'Posters',
    templates: 'Templates',
    drafts: 'Drafts',
    exportedPosters: 'Exported Posters',
    assets: 'Poster Assets',
  },
  exports: 'Exports',
  backups: 'Backups',
  analytics: 'Analytics',
  accessLogs: 'Access Logs',
};

export const DEFAULT_CLOUD_BASE_URL =
  process.env.EXPO_PUBLIC_CLOUD_API_URL ||
  (typeof window !== 'undefined' && window.location?.origin?.startsWith('http')
    ? window.location.origin
    : 'https://sur-sangrah.patadiya-rajesh2013.workers.dev');

export const APP_CONFIG = {
  defaultAppName: process.env.EXPO_PUBLIC_APP_NAME || 'Sur Sangrah',
  defaultTimezone: 'Asia/Kolkata',
  cloudApiUrl: DEFAULT_CLOUD_BASE_URL,
  appVersion: '1.0.0',
  buildVersion: '100',
  oauth: {
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || '',
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || '',
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '',
    scopes: [
      'openid',
      'profile',
      'email',
      'https://www.googleapis.com/auth/drive.file',
      'https://www.googleapis.com/auth/drive.readonly',
    ],
  },
  posterAiEndpoint: process.env.EXPO_PUBLIC_POSTER_AI_ENDPOINT || '',
} as const;
