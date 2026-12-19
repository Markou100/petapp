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
