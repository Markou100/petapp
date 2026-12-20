import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/features/qr/collar_code_screen.dart';
import 'package:petapp/features/qr/qr_api.dart';
import 'package:petapp/features/qr/vet_code_screen.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:qr_flutter/qr_flutter.dart';

Widget app(Widget home) => MaterialApp(
      locale: const Locale('el'),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: home,
    );

http.Response json(Object body, [int status = 200]) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8'});

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => FlutterSecureStorage.setMockInitialValues({'token': 'abc'}));

  final inAnHour = DateTime.now().toUtc().add(const Duration(hours: 1)).toIso8601String();
  Map<String, dynamic> active({int opens = 0}) => {
        'id': 'c1',
        'status': 'active',
        'url': 'https://petapp.example/v/tok',
        'expires_at': inAnHour,
        'open_count': opens,
        'first_opened_at': opens > 0 ? '2026-12-20T09:00:00Z' : null,
        'last_opened_at': opens > 0 ? '2026-12-20T09:30:00Z' : null,
      };

  test('VetCode reads the server answer; only an active code has a link', () {
    final code = VetCode.fromJson(active(opens: 2));
    expect(code.isActive, isTrue);
    expect(code.url, 'https://petapp.example/v/tok');
    expect(code.openCount, 2);
    expect(code.firstOpenedAt, isNotNull);
    final old = VetCode.fromJson({'id': 'c0', 'status': 'expired', 'expires_at': inAnHour, 'open_count': 0});
    expect(old.isActive, isFalse);
    expect(old.url, isNull);
  });

  test('an active code past its time is no longer treated as active', () {
    final late = VetCode.fromJson({...active(), 'expires_at': '2020-01-01T00:00:00Z'});
    expect(late.isActive, isFalse);
  });

  testWidgets('with no active code, the vet screen explains and offers to make one', (tester) async {
    final calls = <String>[];
    ApiClient.httpClient = MockClient((request) async {
      calls.add('${request.method} ${request.url.path}');
      if (request.method == 'POST') return json(active(), 201);
      return json(calls.where((c) => c.startsWith('POST')).isEmpty ? [] : [active()]);
    });
    await tester.pumpWidget(app(const VetCodeScreen(petId: 'p1', petName: 'Rex')));
    await tester.pumpAndSettle();
    expect(find.byType(QrImageView), findsNothing);
    expect(find.text('Δημιουργία κωδικού'), findsOneWidget);

    await tester.tap(find.text('Δημιουργία κωδικού'));
    await tester.pumpAndSettle();
    expect(calls, contains('POST /api/pets/p1/vet-codes'));
    expect(find.byType(QrImageView), findsOneWidget);
    expect(find.text('Δεν έχει ανοιχτεί ακόμη'), findsOneWidget);
  });

  testWidgets('an opened code says so, and cancelling asks the server and removes the QR', (tester) async {
    var cancelled = false;
    ApiClient.httpClient = MockClient((request) async {
      if (request.method == 'DELETE') {
        cancelled = true;
        return http.Response('', 204);
      }
      return json(cancelled ? [] : [active(opens: 3)]);
    });
    await tester.pumpWidget(app(const VetCodeScreen(petId: 'p1', petName: 'Rex')));
    await tester.pumpAndSettle();
    expect(find.byType(QrImageView), findsOneWidget);
    expect(find.textContaining('Ανοίχτηκε 3 φορές'), findsOneWidget);

    await tester.ensureVisible(find.text('Ακύρωση κωδικού'));
    await tester.tap(find.text('Ακύρωση κωδικού'));
    await tester.pumpAndSettle();
    expect(cancelled, isTrue);
    expect(find.byType(QrImageView), findsNothing);
  });

  group('collar screen', () {
    final calls = <String>[];
    Map<String, dynamic> collar = {};
    setUp(() {
      calls.clear();
      collar = {'code': 'ABCDEFGHJK', 'url': 'https://petapp.example/c/ABCDEFGHJK', 'phone': null};
      ApiClient.httpClient = MockClient((request) async {
        calls.add('${request.method} ${request.url.path} ${request.body}');
        if (request.url.path.endsWith('/found-reports')) {
          return json([
            {'id': 'r1', 'message': 'Στο περίπτερο', 'contact': '6911111111', 'lat': 37.97, 'lng': 23.73, 'created_at': '2026-12-20T09:00:00Z'}
          ]);
        }
        if (request.url.path.endsWith('/replace')) collar = {...collar, 'code': 'ZZZZZZZZZZ', 'url': 'https://petapp.example/c/ZZZZZZZZZZ'};
        if (request.url.path.endsWith('/phone')) collar = {...collar, 'phone': (jsonDecode(request.body) as Map)['phone']};
        return json(collar);
      });
    });

    testWidgets('an owner sees the QR, the code, the reports, and the owner-only actions', (tester) async {
      await tester.pumpWidget(app(const CollarCodeScreen(petId: 'p1', petName: 'Rex', isOwner: true)));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.byType(QrImageView), findsOneWidget);
      expect(find.text('ABCDEFGHJK'), findsOneWidget);
      expect(find.text('Στο περίπτερο'), findsOneWidget);
      expect(find.textContaining('6911111111'), findsOneWidget);
      expect(find.text('Αντικατάσταση κωδικού'), findsOneWidget);
      expect(find.byType(SwitchListTile), findsOneWidget);
    });

    testWidgets('a carer sees the QR and reports but not the owner-only actions', (tester) async {
      await tester.pumpWidget(app(const CollarCodeScreen(petId: 'p1', petName: 'Rex', isOwner: false)));
      await tester.pumpAndSettle();
      expect(find.byType(QrImageView), findsOneWidget);
      expect(find.text('Αντικατάσταση κωδικού'), findsNothing);
      expect(find.byType(SwitchListTile), findsNothing);
    });

    testWidgets('replacing asks first, and does nothing if the owner backs out', (tester) async {
      await tester.pumpWidget(app(const CollarCodeScreen(petId: 'p1', petName: 'Rex', isOwner: true)));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Αντικατάσταση κωδικού'));
      await tester.tap(find.text('Αντικατάσταση κωδικού'));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsOneWidget);
      await tester.tap(find.text('Άκυρο'));
      await tester.pumpAndSettle();
      expect(calls.where((c) => c.contains('/replace')), isEmpty);

      await tester.tap(find.text('Αντικατάσταση κωδικού'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Αντικατάσταση'));
      await tester.pumpAndSettle();
      expect(calls.where((c) => c.contains('/replace')).length, 1);
      expect(find.text('ZZZZZZZZZZ'), findsOneWidget);
    });

    testWidgets('showing a phone number asks for it and sends it; switching off clears it', (tester) async {
      await tester.pumpWidget(app(const CollarCodeScreen(petId: 'p1', petName: 'Rex', isOwner: true)));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byType(SwitchListTile));
      await tester.tap(find.byType(SwitchListTile));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), '6900000000');
      await tester.tap(find.widgetWithText(FilledButton, 'Αποθήκευση'));
      await tester.pumpAndSettle();
      expect(calls.last, contains('"phone":"6900000000"'));
      expect(tester.widget<SwitchListTile>(find.byType(SwitchListTile)).value, isTrue);

      await tester.tap(find.byType(SwitchListTile));
      await tester.pumpAndSettle();
      expect(calls.last, contains('"phone":null'));
      expect(tester.widget<SwitchListTile>(find.byType(SwitchListTile)).value, isFalse);
    });
  });
}
