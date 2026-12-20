import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/features/lost/lost_api.dart';
import 'package:petapp/features/lost/lost_screen.dart';
import 'package:petapp/features/lost/nearby_lost_screen.dart';
import 'package:petapp/l10n/app_localizations.dart';

Widget app(Widget home) => MaterialApp(
      locale: const Locale('el'),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: home,
    );

http.Response json(Object? body, [int status = 200]) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8'});

final report = {
  'id': 'r1', 'status': 'missing', 'url': 'https://petapp.example/l/tok', 'poster_url': 'https://petapp.example/l/tok/poster',
  'last_seen_at': '2026-12-20T08:00:00Z', 'lat': 37.97, 'lng': 23.73, 'description': 'Κόκκινο κολάρο',
  'sightings': [
    {'id': 's2', 'source': 'link', 'message': 'Στην πλατεία', 'contact': '6911111111', 'lat': 37.98, 'lng': 23.73, 'created_at': '2026-12-20T10:00:00Z'},
    {'id': 's1', 'source': 'collar', 'message': null, 'contact': null, 'lat': null, 'lng': null, 'created_at': '2026-12-20T09:00:00Z'},
  ],
};

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => FlutterSecureStorage.setMockInitialValues({'token': 'abc'}));

  test('LostReport reads the server answer', () {
    final r = LostReport.fromJson(report);
    expect(r.url, 'https://petapp.example/l/tok');
    expect(r.sightings.length, 2);
    expect(r.sightings.first.hasPlace, isTrue);
    expect(r.sightings.last.hasPlace, isFalse);
    final n = NearbyLost.fromJson({'id': 'r1', 'pet_name': 'Rex', 'distance_km': 1.2, 'url': 'https://x/l/t', 'last_seen_at': '2026-12-20T08:00:00Z'});
    expect(n.distanceKm, 1.2);
  });

  group('a pet that is not missing', () {
    final sent = <Map<String, dynamic>>[];
    setUp(() {
      sent.clear();
      ApiClient.httpClient = MockClient((request) async {
        if (request.method == 'POST') {
          sent.add(jsonDecode(request.body) as Map<String, dynamic>);
          return json(report, 201);
        }
        return json(sent.isEmpty ? null : report);
      });
    });

    testWidgets('an owner can mark it missing from where the phone is, and is reminded about pet.gov.gr', (tester) async {
      await tester.pumpWidget(app(LostScreen(petId: 'p1', petName: 'Rex', isOwner: true, locate: () async => (lat: 37.97, lng: 23.73))));
      await tester.pumpAndSettle();
      expect(find.textContaining('pet.gov.gr'), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'Κόκκινο κολάρο');
      await tester.ensureVisible(find.widgetWithText(FilledButton, 'Δήλωση απώλειας'));
      await tester.tap(find.widgetWithText(FilledButton, 'Δήλωση απώλειας'));
      await tester.pumpAndSettle();
      expect(sent.single['lat'], 37.97);
      expect(sent.single['description'], 'Κόκκινο κολάρο');
      expect(DateTime.parse(sent.single['last_seen_at'] as String).isBefore(DateTime.now().add(const Duration(minutes: 1))), isTrue);
      expect(find.text('Στην πλατεία'), findsOneWidget);
    });

    testWidgets('without the phone’s location nothing is sent and the reason is shown', (tester) async {
      await tester.pumpWidget(app(LostScreen(petId: 'p1', petName: 'Rex', isOwner: true, locate: () async => null)));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.widgetWithText(FilledButton, 'Δήλωση απώλειας'));
      await tester.tap(find.widgetWithText(FilledButton, 'Δήλωση απώλειας'));
      await tester.pumpAndSettle();
      expect(sent, isEmpty);
      expect(find.byType(SnackBar), findsOneWidget);
    });

    testWidgets('a carer sees that it is not missing and has no button', (tester) async {
      await tester.pumpWidget(app(LostScreen(petId: 'p1', petName: 'Rex', isOwner: false, locate: () async => null)));
      await tester.pumpAndSettle();
      expect(find.widgetWithText(FilledButton, 'Δήλωση απώλειας'), findsNothing);
    });
  });

  group('a missing pet', () {
    final calls = <String>[];
    var found = false;
    setUp(() {
      calls.clear();
      found = false;
      ApiClient.httpClient = MockClient((request) async {
        calls.add('${request.method} ${request.url.path}');
        if (request.url.path.endsWith('/found')) {
          found = true;
          return json({'status': 'found'});
        }
        return json(found ? null : report);
      });
    });

    testWidgets('shows sightings newest first, with where they came from and how to reach the person', (tester) async {
      await tester.pumpWidget(app(LostScreen(petId: 'p1', petName: 'Rex', isOwner: true, locate: () async => null)));
      await tester.pumpAndSettle();
      expect(find.text('Στην πλατεία'), findsOneWidget);
      expect(find.textContaining('6911111111'), findsOneWidget);
      expect(find.textContaining('Από το κολάρο'), findsOneWidget);
      expect(find.byIcon(Icons.map_outlined), findsOneWidget);
      expect(tester.getTopLeft(find.text('Στην πλατεία')).dy, lessThan(tester.getTopLeft(find.textContaining('Από το κολάρο')).dy));
      expect(find.text('Κοινοποίηση συνδέσμου'), findsOneWidget);
      expect(find.text('Αφίσα για εκτύπωση'), findsOneWidget);
    });

    testWidgets('marking it found asks first, then says so', (tester) async {
      await tester.pumpWidget(app(LostScreen(petId: 'p1', petName: 'Rex', isOwner: true, locate: () async => null)));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Βρέθηκε'));
      await tester.tap(find.text('Βρέθηκε'));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsOneWidget);
      await tester.tap(find.text('Άκυρο'));
      await tester.pumpAndSettle();
      expect(calls.where((c) => c.endsWith('/found')), isEmpty);

      await tester.tap(find.text('Βρέθηκε'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Ναι, βρέθηκε'));
      await tester.pumpAndSettle();
      expect(calls.where((c) => c.endsWith('/found')).length, 1);
      expect(find.text('Στην πλατεία'), findsNothing);
    });

    testWidgets('a carer sees the sightings but cannot mark it found', (tester) async {
      await tester.pumpWidget(app(LostScreen(petId: 'p1', petName: 'Rex', isOwner: false, locate: () async => null)));
      await tester.pumpAndSettle();
      expect(find.text('Στην πλατεία'), findsOneWidget);
      expect(find.text('Βρέθηκε'), findsNothing);
    });
  });

  group('helping nearby', () {
    final calls = <String>[];
    var enabled = false;
    setUp(() {
      calls.clear();
      enabled = false;
      ApiClient.httpClient = MockClient((request) async {
        calls.add('${request.method} ${request.url.path} ${request.body}');
        if (request.url.path.endsWith('/help')) {
          if (request.method == 'PUT') enabled = (jsonDecode(request.body) as Map)['enabled'] == true;
          return json({'enabled': enabled, 'has_place': enabled});
        }
        if (request.url.path.endsWith('/sightings')) return json({'sent': true}, 201);
        return json(enabled
            ? [
                {'id': 'r9', 'pet_name': 'Μπέλα', 'distance_km': 1.2, 'url': 'https://petapp.example/l/t9', 'description': 'Μικρή, άσπρη', 'last_seen_at': '2026-12-20T08:00:00Z'}
              ]
            : []);
      });
    });

    testWidgets('switching it on sends where the phone is, and missing pets nearby appear', (tester) async {
      await tester.pumpWidget(app(NearbyLostScreen(locate: () async => (lat: 37.97, lng: 23.73))));
      await tester.pumpAndSettle();
      expect(tester.widget<SwitchListTile>(find.byType(SwitchListTile)).value, isFalse);
      await tester.tap(find.byType(SwitchListTile));
      await tester.pumpAndSettle();
      expect(calls.any((c) => c.startsWith('PUT /api/users/me/help') && c.contains('"enabled":true') && c.contains('"lat":37.97')), isTrue);
      expect(find.text('Μπέλα'), findsOneWidget);
      expect(find.textContaining('1.2 km'), findsOneWidget);
    });

    testWidgets('without a location it stays off and says why', (tester) async {
      await tester.pumpWidget(app(NearbyLostScreen(locate: () async => null)));
      await tester.pumpAndSettle();
      await tester.tap(find.byType(SwitchListTile));
      await tester.pumpAndSettle();
      expect(calls.where((c) => c.startsWith('PUT')), isEmpty);
      expect(find.byType(SnackBar), findsOneWidget);
    });

    testWidgets('"I saw it" sends a sighting with the message and, if ticked, the place', (tester) async {
      enabled = true;
      await tester.pumpWidget(app(NearbyLostScreen(locate: () async => (lat: 37.98, lng: 23.74))));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Το είδα'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'Στο πάρκο');
      await tester.tap(find.widgetWithText(FilledButton, 'Αποστολή'));
      await tester.pumpAndSettle();
      final sent = calls.firstWhere((c) => c.startsWith('POST /api/lost/r9/sightings'));
      expect(sent, contains('Στο πάρκο'));
      expect(sent, contains('"lat":37.98'));
      expect(find.byType(SnackBar), findsOneWidget);
    });
  });
}
