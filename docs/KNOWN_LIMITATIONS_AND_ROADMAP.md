# Known Limitations & Future Enhancements

## Known Limitations

1. **Development Build Required for Native Modules**:
   - `react-native-pdf` and `react-native-blob-util` require native Android/iOS binaries. They do not run inside standard Expo Go; use an **Expo Development Build** (`npx expo run:android`, `npx expo run:ios`, or `eas build --profile development`).
2. **Google Drive Credentials**:
   - Live Google OAuth 2.0 and Drive API sync require configuring valid OAuth Client IDs in `.env` (`EXPO_PUBLIC_GOOGLE_*_CLIENT_ID`). Without those external credentials, the app operates fully offline.
3. **Background Sync Constraints**:
   - Android and iOS restrict unrestricted background execution. Sur Sangrah registers `expo-background-task` as a best-effort periodic sync and always preserves pending operations in SQLite for the next foreground session.
4. **Pitch Estimation Scope**:
   - The autocorrelation pitch helper (`src/services/pitchEstimator.ts`) is designed for lightweight monophonic Riyaz practice feedback only and is not a substitute for polyphonic or studio-grade frequency analysis.
5. **PDF Text Search**:
   - `react-native-pdf` provides fast native rendering, zoom, and direct page navigation; full-text PDF indexing across scanned Gujarati PDFs would require a native OCR/text-extraction plugin in a future release.

## Future Enhancements

- Native real-time microphone PCM streaming bridge (`react-native-audio-api`) for live on-screen Swara tuner needle during Riyaz.
- Optional configurable AI poster background generation endpoint (`EXPO_PUBLIC_POSTER_AI_ENDPOINT`).
- Multi-device real-time stage cue sync over local Wi-Fi for harmonium & tabla accompanists.
