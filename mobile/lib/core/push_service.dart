import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

import 'api_client.dart';

/// What the app needs to know about the Firebase project. Given at build time with
/// `--dart-define`; without all four, the app runs with no server notifications.
class FirebaseSettings {
  final String projectId;
  final String appId;
  final String apiKey;
  final String senderId;

  const FirebaseSettings({required this.projectId, required this.appId, required this.apiKey, required this.senderId});
}

FirebaseSettings? firebaseSettingsFrom(Map<String, String> values) {
  String? get(String key) {
    final value = values[key]?.trim() ?? '';
    return value.isEmpty ? null : value;
  }

  final projectId = get('projectId'), appId = get('appId'), apiKey = get('apiKey'), senderId = get('senderId');
  if (projectId == null || appId == null || apiKey == null || senderId == null) return null;
  return FirebaseSettings(projectId: projectId, appId: appId, apiKey: apiKey, senderId: senderId);
}

FirebaseSettings? firebaseSettingsFromEnvironment() => firebaseSettingsFrom(const {
      'projectId': String.fromEnvironment('FIREBASE_PROJECT_ID'),
      'appId': String.fromEnvironment('FIREBASE_APP_ID'),
      'apiKey': String.fromEnvironment('FIREBASE_API_KEY'),
      'senderId': String.fromEnvironment('FIREBASE_SENDER_ID'),
    });

/// Keeps the server informed of this phone's address for notifications, and acts on
/// what arrives. It knows nothing about Firebase itself: everything it needs is
/// passed in, which is what lets it be tested.
class PushCoordinator {
  final Future<String?> Function() _getToken;
  final Future<void> Function(String token, String platform, String locale) _register;
  final Future<void> Function(String token) _unregister;
  final Future<void> Function() _reloadReminders;
  final String _platform;
  final String Function() _locale;

  PushCoordinator({
    required Future<String?> Function() getToken,
    required Future<void> Function(String token, String platform, String locale) register,
    required Future<void> Function(String token) unregister,
    required Future<void> Function() reloadReminders,
    required String platform,
    required String Function() locale,
  })  : _getToken = getToken,
        _register = register,
        _unregister = unregister,
        _reloadReminders = reloadReminders,
        _platform = platform,
        _locale = locale;

  bool _signedIn = false;

  /// The token the server currently holds for this phone, if any.
  String? _registered;

  Future<void> _send(String token) async {
    try {
      await _register(token, _platform, _locale());
      _registered = token;
    } catch (_) {
      // Tried again at the next sign-in or token change; the app works without it.
    }
  }

  Future<void> onSignedIn() async {
    _signedIn = true;
    String? token;
    try {
      token = await _getToken();
    } catch (_) {
      token = null;
    }
    if (token != null && token.isNotEmpty) await _send(token);
  }

  /// The phone's address changed. Passed on only while someone is signed in.
  Future<void> onTokenRefresh(String token) async {
    if (_signedIn && token.isNotEmpty) await _send(token);
  }

  /// Call before the session ends, so the server can still be told.
  Future<void> onSignedOut() async {
    _signedIn = false;
    final token = _registered;
    _registered = null;
    if (token == null) return;
    try {
      await _unregister(token);
    } catch (_) {
      // The next person to sign in on this phone takes the address over anyway.
    }
  }

  /// A message from the server arrived while the app was running.
  Future<void> onMessage(Map<String, dynamic> data) async {
    if (data['kind'] == 'reminders_changed') await _reloadReminders();
  }
}

/// Where the rest of the app finds the coordinator; null when notifications are not set up.
class PushHolder {
  static PushCoordinator? coordinator;
}

/// Connects the coordinator to Firebase. Returns null, and does nothing, when the app
/// was built without Firebase settings or Firebase cannot start.
Future<PushCoordinator?> startPush({
  required Future<void> Function() reloadReminders,
  required String Function() locale,
}) async {
  final settings = firebaseSettingsFromEnvironment();
  if (settings == null) return null;

  try {
    await Firebase.initializeApp(
      options: FirebaseOptions(
        apiKey: settings.apiKey,
        appId: settings.appId,
        messagingSenderId: settings.senderId,
        projectId: settings.projectId,
      ),
    );
    final messaging = FirebaseMessaging.instance;

    final coordinator = PushCoordinator(
      getToken: () async {
        await messaging.requestPermission();
        // The package now also offers register() with an installation id. The server sends
        // to registration tokens, which is what getToken returns, so this stays until the
        // sending side is moved over as well.
        // ignore: deprecated_member_use
        return messaging.getToken();
      },
      register: (token, platform, locale) =>
          ApiClient.post('/devices', {'token': token, 'platform': platform, 'locale': locale}),
      unregister: (token) => ApiClient.delete('/devices', {'token': token}),
      reloadReminders: reloadReminders,
      platform: defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android',
      locale: locale,
    );

    // ignore: deprecated_member_use
    messaging.onTokenRefresh.listen(coordinator.onTokenRefresh);
    FirebaseMessaging.onMessage.listen((message) => coordinator.onMessage(message.data));
    return coordinator;
  } catch (_) {
    return null;
  }
}
