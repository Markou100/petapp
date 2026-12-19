/// Where the app finds the server.
///
/// Set at build time with `--dart-define=API_BASE_URL=https://.../api`.
/// The default reaches a server on the development computer from the Android emulator.
String normaliseBaseUrl(String raw) => raw.trim().replaceAll(RegExp(r'/+$'), '');

String serverBaseUrlOf(String apiUrl) =>
    apiUrl.endsWith('/api') ? apiUrl.substring(0, apiUrl.length - '/api'.length) : apiUrl;

final String apiBaseUrl = normaliseBaseUrl(
  const String.fromEnvironment('API_BASE_URL', defaultValue: 'http://10.0.2.2:3000/api'),
);

final String serverBaseUrl = serverBaseUrlOf(apiBaseUrl);

/// Where the privacy terms can be read. Set with `--dart-define=PRIVACY_URL=...`.
const String privacyUrl = String.fromEnvironment('PRIVACY_URL', defaultValue: 'https://petapp.example/privacy');

/// The "web" OAuth client ID from the Google Cloud console. Android only returns a
/// sign-in token when this is set. Pass with `--dart-define=GOOGLE_SERVER_CLIENT_ID=...`.
const String googleServerClientId = String.fromEnvironment('GOOGLE_SERVER_CLIENT_ID');
