/* eslint-disable @typescript-eslint/no-require-imports */
// Initialize Gesture Handler and Global Crash Stack Logger BEFORE expo-router evaluates any route modules
require('react-native-gesture-handler');

try {
  const { installGlobalCrashHandlers } = require('./src/services/crashLogger');
  installGlobalCrashHandlers();
} catch (err) {
  console.warn('Early crash handler bootstrap warning:', err);
}

require('expo-router/entry');
