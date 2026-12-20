import 'dart:async';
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
  bool unregisterFails = false;
  Completer<void>? registerGate;
  final invalidated = <String>[];
  final registered = <String>[];
  final unregistered = <String>[];
  int reloads = 0;

  late final coordinator = PushCoordinator(
    getToken: () async => token,
    register: (token, platform, locale) async {
      if (registerGate != null) await registerGate!.future;
      if (registerFails) throw Exception('offline');
      registered.add('$token $platform $locale');
    },
    unregister: (token) async {
      if (unregisterFails) throw Exception('offline');
      unregistered.add(token);
    },
    invalidate: () async => invalidated.add('yes'),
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
    f.registerFails = false;
    await f.coordinator.onSignedIn();
    expect(f.registered, ['tok-1 android el']);
  });

  test('signing out tells the server even when this run never managed to register', () async {
    // The server may still hold the address from an earlier run of the app.
    final f = Fake()..registerFails = true;
    await f.coordinator.onSignedIn();
    await f.coordinator.onSignedOut();
    expect(f.unregistered, ['tok-1']);
  });

  test('signing out while a registration is still on its way leaves nothing registered', () async {
    final f = Fake()..registerGate = Completer<void>();
    final signingIn = f.coordinator.onSignedIn();
    await Future<void>.delayed(Duration.zero);
    final signingOut = f.coordinator.onSignedOut();
    f.registerGate!.complete();
    await signingIn;
    await signingOut;
    // The registration landed, and was then taken back.
    expect(f.registered, ['tok-1 android el']);
    expect(f.unregistered, ['tok-1']);
  });

  test('if the server cannot be told at sign-out, the address itself is thrown away', () async {
    final f = Fake();
    await f.coordinator.onSignedIn();
    f.unregisterFails = true;
    await f.coordinator.onSignedOut();
    expect(f.invalidated, ['yes']);

    final fine = Fake();
    await fine.coordinator.onSignedIn();
    await fine.coordinator.onSignedOut();
    expect(fine.invalidated, isEmpty);
  });

  test('a server that never answers does not hold up signing out', () async {
    final f = Fake();
    await f.coordinator.onSignedIn();
    final never = PushCoordinator(
      getToken: () async => 'tok-1',
      register: (t, p, l) async {},
      unregister: (t) => Completer<void>().future,
      invalidate: () async => f.invalidated.add('timed-out'),
      reloadReminders: () async {},
      platform: 'android',
      locale: () => 'el',
      patience: const Duration(milliseconds: 50),
    );
    await never.onSignedIn();
    await never.onSignedOut().timeout(const Duration(seconds: 2));
    expect(f.invalidated, ['timed-out']);
  });

  test('changing the app language registers again in the new language', () async {
    var language = 'el';
    final seen = <String>[];
    final c = PushCoordinator(
      getToken: () async => 'tok-1',
      register: (t, p, l) async => seen.add(l),
      unregister: (t) async {},
      invalidate: () async {},
      reloadReminders: () async {},
      platform: 'ios',
      locale: () => language,
    );
    await c.onSignedIn();
    language = 'en';
    await c.onLocaleChanged();
    expect(seen, ['el', 'en']);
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
