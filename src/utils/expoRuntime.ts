import { NativeModules, Platform, TurboModuleRegistry, UIManager } from 'react-native';

type ExpoConstantsLike = {
  appOwnership?: string | null;
  executionEnvironment?: string | null;
  default?: {
    appOwnership?: string | null;
    executionEnvironment?: string | null;
  };
  ExecutionEnvironment?: {
    StoreClient?: string;
  };
};

function getExpoConstants(): ExpoConstantsLike | null {
  try {
    // Lazy require avoids ESM import failures in Node/Jest while staying bundled in Metro
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-constants') as ExpoConstantsLike;
  } catch {
    return null;
  }
}

/**
 * True when running inside the store-distributed Expo Go client, where custom
 * native modules (like react-native-pdf) are not compiled into the binary.
 */
export function isRunningInExpoGo(): boolean {
  if (Platform.OS === 'web') return false;
  const mod = getExpoConstants();
  if (!mod) return false;
  const constants = mod.default ?? mod;
  const storeClient = mod.ExecutionEnvironment?.StoreClient ?? 'storeClient';
  return constants.executionEnvironment === storeClient || constants.appOwnership === 'expo';
}

/** Checks whether a Fabric/Paper native view manager is registered in the runtime. */
export function hasNativeViewManager(viewName: string): boolean {
  if (Platform.OS === 'web') return false;
  try {
    return Boolean(UIManager.getViewManagerConfig?.(viewName));
  } catch {
    return false;
  }
}

/** Checks whether a TurboModule or legacy NativeModule is registered in the runtime. */
export function hasNativeModule(moduleName: string): boolean {
  if (Platform.OS === 'web') return false;
  try {
    if (TurboModuleRegistry.get?.(moduleName)) return true;
  } catch {
    // Fallback to legacy NativeModules lookup
  }
  return Boolean((NativeModules as Record<string, unknown>)[moduleName]);
}
