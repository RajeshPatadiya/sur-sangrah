# Free Personal Mobile Builds & Physical Device Installation Guide

Sur Sangrah is configured for **100% free personal mobile builds** using **GitHub Actions** on this public repository (`RajeshPatadiya/sur-sangrah`), with **zero App Store or Play Store publishing required** and **zero secrets stored in Git**.

> [!IMPORTANT]
> Never commit `.env`, Google OAuth `.plist`/`.json` credential files, Android `.keystore`/`.jks` files, or Apple `.p12`/`.mobileprovision` files to this public repository. All sensitive build assets belong exclusively in **GitHub Repository Secrets**.

---

## 1. Security & Secrets Hygiene Checklist

Before triggering any cloud build, verify your secrets live only in **GitHub → Repository → Settings → Secrets and variables → Actions**:

| Platform | Secret Name | Required? | Purpose |
|---|---|---|---|
| Shared | `EXPO_PUBLIC_APP_NAME` | Optional | Custom app display name (defaults to `Sur Sangrah`) |
| Shared | `EXPO_PUBLIC_DRIVE_ROOT_FOLDER` | Optional | Custom Google Drive root folder (defaults to `Sur Sangrah`) |
| Shared | `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | Optional | Google OAuth iOS Client ID (embedded in public app binary at build time) |
| Shared | `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` | Optional | Google OAuth Android Client ID |
| Shared | `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | Optional | Google OAuth Web Client ID |
| Android | `ANDROID_KEYSTORE_BASE64` | Optional (Recommended) | Permanent release keystore so app updates keep data & fixed SHA-1 |
| Android | `ANDROID_KEYSTORE_PASSWORD` | With keystore | Keystore password |
| Android | `ANDROID_KEY_ALIAS` | With keystore | Key alias (e.g. `sursangrah`) |
| Android | `ANDROID_KEY_PASSWORD` | Optional | Key password (defaults to keystore password) |
| iOS | `IOS_BUILD_CERTIFICATE_BASE64` | Optional | Base64-encoded Apple `.p12` signing certificate |
| iOS | `IOS_P12_PASSWORD` | With cert | Password for `.p12` certificate (can be empty if exported blank) |
| iOS | `IOS_BUILD_PROVISION_PROFILE_BASE64` | Optional | Base64-encoded `.mobileprovision` profile containing your iPhone/iPad UDID |
| iOS | `IOS_KEYCHAIN_PASSWORD` | Optional | Temporary CI keychain password |

---

## 2. Free Permanent Android Build (`.apk`)

The workflow [build-android.yml](../.github/workflows/build-android.yml) runs on free `ubuntu-latest` GitHub runners and compiles a standalone offline `.apk` (no Metro server needed).

### Step A (One-Time Recommended): Generate a Permanent Personal Keystore

Using your own keystore ensures:
1. A fixed **SHA-1 certificate fingerprint** for Google OAuth (so Google Drive login keeps working across updates).
2. Smooth **in-place APK upgrades** on your Android phone/tablet without uninstalling or losing your local SQLite database.

Run on your computer:

```bash
keytool -genkeypair -v -storetype PKCS12 \
  -keystore sursangrah-personal.keystore \
  -alias sursangrah -keyalg RSA -keysize 2048 -validity 10000
```

Print the SHA-1 fingerprint (for Google Cloud Console Android OAuth Client ID):

```bash
keytool -list -v -keystore sursangrah-personal.keystore -alias sursangrah
```

Convert the keystore to Base64 (keep the `.keystore` file private and **never** commit it):

- **PowerShell (Windows)**:
  ```powershell
  [Convert]::ToBase64String([IO.File]::ReadAllBytes("sursangrah-personal.keystore")) | Set-Clipboard
  ```
- **macOS / Linux**:
  ```bash
  base64 -w 0 sursangrah-personal.keystore   # Linux
  base64 -i sursangrah-personal.keystore | pbcopy   # macOS
  ```

Add `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` to GitHub Actions Secrets.

> If you skip setting keystore secrets, the workflow still builds an offline standalone APK (`SurSangrah-Android-Standalone.apk`) signed with the generated debug keystore.

### Step B: Trigger & Install on Android Phone/Tablet

1. Go to **GitHub → Actions → Build Android APK (Free Personal Install) → Run workflow** (or push a tag like `v1.0.0`).
2. Download the `SurSangrah-Android-APK` zip artifact once finished.
3. Transfer the `.apk` to your Android phone/tablet and tap to install (**Allow from this source** when prompted). It works permanently offline with no expiry.

---

## 3. Free iOS Build (`.ipa`) & Verified Signature Installation

Because Apple's iOS enforces code signing on every physical iPhone/iPad, [build-ios.yml](../.github/workflows/build-ios.yml) runs for free on GitHub's `macos-15` public-repo runner and supports **two paths**:

### Path A: Verified Signed IPA (Recommended if you have an Apple Signing Certificate + Provisioning Profile)

When `IOS_BUILD_CERTIFICATE_BASE64` and `IOS_BUILD_PROVISION_PROFILE_BASE64` are set in GitHub Secrets:
- CI injects manual signing **only on the main `com.sursangrah.app` target** (preserving CocoaPods resource bundles cleanly).
- CI archives, exports `SurSangrah-iOS-Signed.ipa` using `ExportOptions.plist` (`development` or `ad-hoc`), and runs:
  - `codesign --verify --deep --strict --verbose=2`
  - `codesign -dv --verbose=2`
- Because the signature is strictly verified inside CI and embedded with your device's provisioning profile, installing via Apple Configurator / Xcode (`Window → Devices and Simulators`) / `ios-deploy` succeeds without signature errors.
- Paid Apple Developer accounts give a **1-year** provisioning profile with zero 7-day re-signing needed.

#### Preparing iOS Secrets (macOS / Keychain Access)

1. Register your physical iPhone/iPad **UDID** in Apple Developer portal and create a **Development** or **Ad Hoc** Provisioning Profile for Bundle ID `com.sursangrah.app`.
2. Export your signing certificate from macOS **Keychain Access** (Certificate + Private Key together) as `cert.p12`.
3. Encode both files to Base64:
   ```bash
   base64 -i cert.p12 | pbcopy
   base64 -i profile.mobileprovision | pbcopy
   ```
4. Save `IOS_BUILD_CERTIFICATE_BASE64`, `IOS_P12_PASSWORD`, and `IOS_BUILD_PROVISION_PROFILE_BASE64` in GitHub Secrets.

### Path B: Free Apple ID Sideload (`SurSangrah-iOS-Unsigned.ipa`) — Zero Paid Apple Account

If you do **not** configure paid Apple Developer secrets, the workflow automatically archives an unsigned `SurSangrah-iOS-Unsigned.ipa` built cleanly with Expo CNG + CocoaPods.

Install it for free on your physical iPhone/iPad using your normal free Apple ID:
1. Download the `SurSangrah-iOS-IPA` artifact from GitHub Actions (`SurSangrah-iOS-Unsigned.ipa`).
2. Use **AltStore / SideStore** (on-device wireless auto-refresh!) or **Sideloadly** (Windows/macOS USB/Wi-Fi) to sign with your free personal Apple ID and install onto your iPhone/iPad.
3. On your iPhone/iPad: open **Settings → General → VPN & Device Management** and **Trust** your Apple ID developer certificate (and enable **Developer Mode** under **Privacy & Security** if prompted on iOS 16+).

> [!NOTE]
> Apple enforces a **7-day certificate limit** for free Apple IDs. Using **SideStore** on your iPhone lets you refresh the app automatically over Wi-Fi directly from your phone without a PC, or use a paid Apple Developer profile in Path A for 1-year validity.
