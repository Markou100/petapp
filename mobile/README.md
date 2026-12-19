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

1. In the Google Cloud console, create OAuth client IDs for the Android app (package name and signing certificate) and for the iOS app (bundle identifier).
2. iOS: add the reversed client ID as a URL scheme in `ios/Runner/Info.plist`, as the `google_sign_in` package describes.
3. Server: put every client ID in `GOOGLE_CLIENT_IDS`, comma-separated.

**Apple**

1. A paid Apple Developer account is required.
2. In Xcode, add the "Sign in with Apple" capability to the Runner target.
3. Server: put the iOS bundle identifier in `APPLE_CLIENT_IDS`.

The Apple button appears on iPhones only. Apple requires it there whenever Google sign-in is offered.

## Privacy terms

The sign-up screen links to the privacy terms. Pass their address when building: `--dart-define=PRIVACY_URL=https://.../privacy`.

## Biometric unlock

Owners can turn on fingerprint or face unlock in Settings. The app then asks when it is opened, and again after five minutes in the background.
