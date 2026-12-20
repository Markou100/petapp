import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/features/auth/auth_provider.dart';
import 'package:petapp/features/profile/notification_settings_screen.dart';
import 'package:petapp/features/profile/profile_screen.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:provider/provider.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  Future<void> open(WidgetTester tester) async {
    FlutterSecureStorage.setMockInitialValues({'token': 'abc', 'user': jsonEncode({'id': 'u1', 'email': 'maria@example.com', 'name': 'Maria'})});
    ApiClient.httpClient = MockClient((request) async => http.Response(
        jsonEncode(request.url.path.endsWith('/notification-settings') ? {'kinds': {}, 'quiet_start': '22:00', 'quiet_end': '08:00'} : {'id': 'u1', 'email': 'maria@example.com', 'name': 'Maria'}),
        200,
        headers: {'content-type': 'application/json; charset=utf-8'}));
    await tester.pumpWidget(ChangeNotifierProvider(
      create: (_) => AuthProvider(),
      child: const MaterialApp(
        locale: Locale('el'),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: ProfileScreen(),
      ),
    ));
    await tester.pumpAndSettle();
  }

  testWidgets('every row on the profile does something, and none is left in English', (tester) async {
    await open(tester);
    for (final dead in ['Edit Profile', 'Help & Support', 'Notifications', 'Logout', 'Profile']) {
      expect(find.text(dead), findsNothing, reason: dead);
    }
    expect(find.text('Ειδοποιήσεις'), findsOneWidget);
    expect(find.text('Αποσύνδεση'), findsOneWidget);
  });

  testWidgets('"Notifications" opens the notification settings', (tester) async {
    await open(tester);
    await tester.tap(find.text('Ειδοποιήσεις'));
    await tester.pumpAndSettle();
    expect(find.byType(NotificationSettingsScreen), findsOneWidget);
  });
}
