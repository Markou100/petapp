# PetApp mobile

Flutter app for pet owners.

## Running

```bash
flutter pub get
flutter run
```

By default the app talks to a server on the development computer, as seen from the Android emulator (`http://10.0.2.2:3000/api`).

To use another server, pass its address when running or building:

```bash
# iOS simulator, server on this computer
flutter run --dart-define=API_BASE_URL=http://localhost:3000/api

# a real server
flutter build apk --dart-define=API_BASE_URL=https://api.example.gr/api
```

## Checks

```bash
flutter analyze
flutter test
```

## Sign-in with Google and Apple

The buttons are in the app, but each needs a one-time setup by whoever owns the project's Google and Apple accounts. Until then, tapping them shows "This sign-in method is not available yet".

**Google**

1. In the Google Cloud console, create three OAuth client IDs in one project: a "Web application" one, an Android one (package name and signing certificate), and an iOS one (bundle identifier).
2. Android: build the app with `--dart-define=GOOGLE_SERVER_CLIENT_ID=<the web client ID>`. Without it Android returns no sign-in token and the button reports "not available yet".
3. iOS: add the reversed iOS client ID as a URL scheme in `ios/Runner/Info.plist`, as the `google_sign_in` package describes.
4. Server: set `GOOGLE_CLIENT_IDS` to the web client ID and the iOS client ID, comma-separated. Tokens from Android are issued for the web client ID.

**Apple**

1. A paid Apple Developer account is required.
2. In Xcode, add the "Sign in with Apple" capability to the Runner target.
3. Server: put the iOS bundle identifier in `APPLE_CLIENT_IDS`.

The Apple button appears on iPhones only. Apple requires it there whenever Google sign-in is offered.

## Privacy terms

The sign-up screen links to the privacy terms. Pass their address when building: `--dart-define=PRIVACY_URL=https://.../privacy`.

## Biometric unlock

Owners can turn on fingerprint or face unlock in Settings. The app then asks when it is opened, and again after five minutes in the background.

## Notifications from the server

The server tells phones when someone joins a pet you own, and quietly when a shared reminder changes. This needs a Firebase project, which only the project's owner can create. Until the app is built with its settings, everything else works and reminders still fire on the phone.

1. Create a Firebase project and add an Android app (the package name) and an iOS app (the bundle identifier).
2. iOS only: upload an Apple Push Notifications key in the Firebase console, and add the "Push Notifications" capability and the "Remote notifications" background mode to the Runner target in Xcode.
3. Build with the four values from the Firebase console:

```bash
flutter build apk \
  --dart-define=FIREBASE_PROJECT_ID=... \
  --dart-define=FIREBASE_APP_ID=... \
  --dart-define=FIREBASE_API_KEY=... \
  --dart-define=FIREBASE_SENDER_ID=...
```

`FIREBASE_APP_ID` differs between the Android and iOS apps. On the server, set `FIREBASE_SERVICE_ACCOUNT` (see `backend/README.md`).
