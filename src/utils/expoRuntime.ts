import { NativeModules, Platform, TurboModuleRegistry, UIManager } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';

/**
 * True when running inside the store-distributed Expo Go client, where custom
 * native modules (like react-native-pdf) are not compiled into the binary.
 */
export function isRunningInExpoGo(): boolean {
  if (Platform.OS === 'web') return false;
  return (
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
    Constants.appOwnership === 'expo'
  );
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
