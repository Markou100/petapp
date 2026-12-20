import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/core/push_service.dart';
import 'package:petapp/features/profile/notification_settings_screen.dart';
import 'package:petapp/l10n/app_localizations.dart';

class Fake {
  String? token = 'tok-1';
  bool registerFails = false;
  final registered = <String>[];
  final unregistered = <String>[];
  int reloads = 0;

  late final coordinator = PushCoordinator(
    getToken: () async => token,
    register: (token, platform, locale) async {
      if (registerFails) throw Exception('offline');
      registered.add('$token $platform $locale');
    },
    unregister: (token) async => unregistered.add(token),
    reloadReminders: () async => reloads += 1,
    platform: 'android',
    locale: () => 'el',
  );
}

const settingsJson =
    '{"kinds":{"pet_shared":true,"offer":false,"lost_pet_nearby":true,"own_pet_alert":true},"quiet_start":"22:00","quiet_end":"08:00"}';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({'token': 'abc'});
  });

  test('Firebase settings are null unless all four values are given', () {
    const all = {'projectId': 'p', 'appId': 'a', 'apiKey': 'k', 'senderId': 's'};
    expect(firebaseSettingsFrom(all)?.projectId, 'p');
    for (final missing in all.keys) {
      expect(firebaseSettingsFrom({...all, missing: ''}), isNull, reason: missing);
      expect(firebaseSettingsFrom({...all}..remove(missing)), isNull, reason: missing);
    }
    expect(firebaseSettingsFrom(const {}), isNull);
  });

  test('signing in registers the token with the platform and the app language', () async {
    final f = Fake();
    await f.coordinator.onSignedIn();
    expect(f.registered, ['tok-1 android el']);
  });

  test('a phone that gives no token registers nothing and does not fail', () async {
    final f = Fake()..token = null;
    await f.coordinator.onSignedIn();
    expect(f.registered, isEmpty);
  });

  test('a refreshed token is registered again, but only while signed in', () async {
    final f = Fake();
    await f.coordinator.onTokenRefresh('tok-early');
    expect(f.registered, isEmpty);
    await f.coordinator.onSignedIn();
    await f.coordinator.onTokenRefresh('tok-2');
    expect(f.registered, ['tok-1 android el', 'tok-2 android el']);
  });

  test('signing out unregisters the token that was registered, and does nothing when none was', () async {
    final none = Fake();
    await none.coordinator.onSignedOut();
    expect(none.unregistered, isEmpty);

    final f = Fake();
    await f.coordinator.onSignedIn();
    await f.coordinator.onTokenRefresh('tok-2');
    await f.coordinator.onSignedOut();
    expect(f.unregistered, ['tok-2']);
    // After signing out, a refreshed token is not registered for nobody.
    await f.coordinator.onTokenRefresh('tok-3');
    expect(f.registered.length, 2);
  });

  test('a failed registration does not throw and is tried again on the next sign-in', () async {
    final f = Fake()..registerFails = true;
    await f.coordinator.onSignedIn();
    expect(f.registered, isEmpty);
    await f.coordinator.onSignedOut();
    expect(f.unregistered, isEmpty);
    f.registerFails = false;
    await f.coordinator.onSignedIn();
    expect(f.registered, ['tok-1 android el']);
  });

  test('a reminders_changed message reloads the reminders; anything else does not', () async {
    final f = Fake();
    await f.coordinator.onMessage({'kind': 'reminders_changed', 'pet_id': 'p1'});
    expect(f.reloads, 1);
    await f.coordinator.onMessage({'kind': 'pet_shared'});
    await f.coordinator.onMessage({});
    expect(f.reloads, 1);
  });

  test('NotificationSettings reads and writes the switches and quiet hours', () {
    final settings = NotificationSettings.fromJson(jsonDecode(settingsJson) as Map<String, dynamic>);
    expect(settings.kinds['offer'], isFalse);
    expect(settings.kinds['pet_shared'], isTrue);
    expect(settings.quietStart, const TimeOfDay(hour: 22, minute: 0));
    expect(settings.quietEnd, const TimeOfDay(hour: 8, minute: 0));
    expect(timeBody(const TimeOfDay(hour: 7, minute: 5)), '07:05');
  });

  testWidgets('the settings screen shows a switch per kind in Greek, and switching one off sends just that', (tester) async {
    final sent = <Map<String, dynamic>>[];
    ApiClient.httpClient = MockClient((request) async {
      if (request.method == 'PUT') sent.add(jsonDecode(request.body) as Map<String, dynamic>);
      return http.Response(settingsJson, 200, headers: {'content-type': 'application/json; charset=utf-8'});
    });
    await tester.pumpWidget(MaterialApp(
      locale: const Locale('el'),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: const NotificationSettingsScreen(),
    ));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.byType(SwitchListTile), findsNWidgets(4));
    expect(find.text('Ώρες ησυχίας'), findsOneWidget);
    expect(find.text('Κάποιος μπαίνει σε κατοικίδιό σας'), findsOneWidget);

    final offer = tester.widget<SwitchListTile>(find.widgetWithText(SwitchListTile, 'Προσφορές που ταιριάζουν στη λίστα σας'));
    expect(offer.value, isFalse);

    await tester.tap(find.widgetWithText(SwitchListTile, 'Κάποιος μπαίνει σε κατοικίδιό σας'));
    await tester.pumpAndSettle();
    expect(sent, [
      {
        'kinds': {'pet_shared': false}
      }
    ]);
  });

  testWidgets('a refused change is shown and the switch goes back', (tester) async {
    ApiClient.httpClient = MockClient((request) async {
      if (request.method == 'PUT') return http.Response('{"error":"x","code":"validation_failed"}', 400);
      return http.Response(settingsJson, 200);
    });
    await tester.pumpWidget(MaterialApp(
      locale: const Locale('el'),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: const NotificationSettingsScreen(),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(SwitchListTile, 'Κάποιος μπαίνει σε κατοικίδιό σας'));
    await tester.pumpAndSettle();
    final tile = tester.widget<SwitchListTile>(find.widgetWithText(SwitchListTile, 'Κάποιος μπαίνει σε κατοικίδιό σας'));
    expect(tile.value, isTrue);
    expect(find.byType(SnackBar), findsOneWidget);
  });
}
