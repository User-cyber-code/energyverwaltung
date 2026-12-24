# LORE Energieportal – mobile app (Android & iPhone)

The app is a native Flutter shell around the web portal. It shows exactly the
same interface as the browser, so every change to the portal is in the app
immediately – no second code base, no app update needed for new features.

What the app adds on top of the website:

| Feature | Where |
|---|---|
| App icon, splash screen, store listing | `assets/`, `pubspec.yaml` |
| Invitation links from the e-mail open **in the app** | `lib/services/deep_link_service.dart`, server `/.well-known/*` |
| Mail / phone / foreign links open outside the app | `lib/services/link_policy.dart` |
| Upload invoices from camera or photos | WebView file chooser + iOS texts from `tool/setup.dart` |
| PDF/CSV downloads | `PortalScreen._onDownload` |
| Offline screen and Android back button | `lib/screens/` |
| Hides the web "App installieren" button | `html.in-native-app` CSS class |

## Three ways a customer can use the portal

1. **Browser only** – open the link from the invitation e-mail. Nothing to install.
2. **Installed from the browser (PWA)** – the 📱 button in the top bar or `/app`.
   Android: one tap. iPhone: Safari → Share → "Zum Home-Bildschirm". Works today, no store needed.
3. **Store app** – this Flutter project, published to Google Play and the App Store.
   Once published, put the store links into `PLAY_STORE_URL` / `APP_STORE_URL`; `/app`
   then shows them automatically.

## Build it yourself

Requirements (install on drive **G**, not C):

- Flutter SDK (stable) – e.g. `G:\dev\flutter`
- Android Studio is already on `D:\Program Files\Android\Android Studio`; set its SDK path to `G:\dev\android-sdk`
- iPhone builds need macOS + Xcode **or** the cloud build in `codemagic.yaml` (no Mac needed)

```powershell
cd G:\LORE-Energieportal\mobile
dart run tool/setup.dart --domain portal.lore-energy.de
flutter test
flutter run --dart-define=PORTAL_URL=http://10.0.2.2:3000        # emulator → portal on this PC
flutter build appbundle --dart-define=PORTAL_URL=https://portal.lore-energy.de   # Google Play
flutter build apk --dart-define=PORTAL_URL=https://portal.lore-energy.de         # direct download
```

## Publishing checklist

### Google Play (one-time 25 USD)
1. Create a developer account at play.google.com/console (identity check takes a few days).
2. Create an upload key once and keep it safe (never commit it):
   `keytool -genkey -v -keystore G:\keys\lore-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload`
3. Upload the `.aab` to "Internal testing", then "Production".
4. Copy the SHA-256 of the app signing key (App integrity) into `ANDROID_CERT_SHA256` on the server.
5. New personal developer accounts must run a closed test with testers for 14 days before production.

### Apple App Store (99 USD per year)
1. Apple Developer Program membership (as a company you need a D-U-N-S number).
2. Build with Codemagic (`codemagic.yaml`) or Xcode → upload to TestFlight → submit for review.
3. Put `<TeamID>.de.loreenergy.loreEnergieportal` into `IOS_APP_ID` on the server.
4. **Review note (guideline 4.2 "minimum functionality")**: Apple rejects apps that are only a
   website. Point the reviewer to the native parts (camera upload of invoices, offline screen,
   invitation links) and give them a demo login. Push notifications for contract deadlines are
   the recommended next native feature to make approval safe.

### Data protection (both stores)
- Privacy policy URL (Datenschutzerklärung) is mandatory.
- Data-safety / privacy labels: e-mail, name, uploaded documents; no tracking, no ads.
- Apple requires that users can delete their account – planned as "Konto löschen" in Settings.
