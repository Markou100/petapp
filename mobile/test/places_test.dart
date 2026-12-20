import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/features/map/map_screen.dart';
import 'package:petapp/features/map/places_api.dart';
import 'package:petapp/features/map/scan_screen.dart';
import 'package:petapp/l10n/app_localizations.dart';

Widget app(Widget home) => MaterialApp(
      locale: const Locale('el'),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: home,
    );

http.Response json(Object body, [int status = 200]) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8'});

final cafe = {
  'type': 'place', 'id': 'p1', 'name': 'Καφέ Πλατεία', 'kind': 'cafe', 'address': 'Πλατεία 1', 'city': 'Αθήνα',
  'lat': 37.9757, 'lng': 23.734, 'pets_allowed': 'inside', 'water_bowl': true, 'size_limit': 'Έως 20 κιλά', 'visited': false,
};
final shop = {
  'type': 'shop', 'id': 's1', 'name': 'Pet Corner', 'city': 'Θεσσαλονίκη', 'lat': 40.64, 'lng': 22.94, 'brands': ['Acana'], 'visited': true, 'phone': '2101234567',
};

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => FlutterSecureStorage.setMockInitialValues({'token': 'abc'}));

  test('Listing reads the server answer and knows how far it is', () {
    final place = Listing.fromJson(cafe);
    expect(place.isPlace, isTrue);
    expect(place.waterBowl, isTrue);
    expect(place.petsInside, isTrue);
    expect(place.hasPosition, isTrue);
    final metres = place.metresFrom((lat: 37.9765, lng: 23.7345));
    expect(metres, inInclusiveRange(80, 120));
    expect(Listing.fromJson({'type': 'shop', 'id': 'x', 'name': 'No pin'}).metresFrom((lat: 1, lng: 1)), isNull);
    expect(formatDistance(95), '95 m');
    expect(formatDistance(1540), '1.5 km');
  });

  test('stickerCode reads a bare code or the whole link, and refuses anything else', () {
    expect(stickerCode('ABCDEFGHJK'), 'ABCDEFGHJK');
    expect(stickerCode('https://petapp.example/p/ABCDEFGHJK'), 'ABCDEFGHJK');
    expect(stickerCode('https://evil.example/login'), isNull);
    expect(stickerCode('https://petapp.example/c/ABCDEFGHJK'), isNull);
    expect(stickerCode(''), isNull);
  });

  group('map screen', () {
    void serve(List<Map<String, dynamic>> listings) {
      ApiClient.httpClient = MockClient((request) async {
        if (request.url.path.endsWith('/points')) return json({'total': 10, 'visits': 1});
        return json(listings);
      });
    }

    Widget screen({Place? at}) => app(MapScreen(locate: () async => at, mapBuilder: (_, __, ___) => const SizedBox(key: Key('map'))));

    testWidgets('lists shops and places, nearest first, with points and what was visited', (tester) async {
      serve([shop, cafe]);
      await tester.pumpWidget(screen(at: (lat: 37.9765, lng: 23.7345)));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('map')), findsOneWidget);
      expect(find.textContaining('10'), findsWidgets);
      final cafeTop = tester.getTopLeft(find.text('Καφέ Πλατεία')).dy;
      final shopTop = tester.getTopLeft(find.text('Pet Corner')).dy;
      expect(cafeTop, lessThan(shopTop));
      // The café is about 100 m away, the shop hundreds of kilometres.
      expect(find.textContaining(RegExp(r'^\d+ m ·')), findsOneWidget);
      expect(find.textContaining(RegExp(r'^\d+\.\d km ·')), findsOneWidget);
      expect(find.byIcon(Icons.check_circle), findsOneWidget);
    });

    testWidgets('the filter keeps only places or only shops', (tester) async {
      serve([shop, cafe]);
      await tester.pumpWidget(screen());
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(ChoiceChip, 'Φιλικοί χώροι'));
      await tester.pumpAndSettle();
      expect(find.text('Καφέ Πλατεία'), findsOneWidget);
      expect(find.text('Pet Corner'), findsNothing);
      await tester.tap(find.widgetWithText(ChoiceChip, 'Καταστήματα'));
      await tester.pumpAndSettle();
      expect(find.text('Pet Corner'), findsOneWidget);
      expect(find.text('Καφέ Πλατεία'), findsNothing);
    });

    testWidgets('with nothing listed it says so, and works without a location', (tester) async {
      serve([]);
      await tester.pumpWidget(screen());
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.textContaining('Δεν υπάρχουν ακόμη'), findsOneWidget);
    });

    testWidgets("a place's details say what it declares, and a report goes to the server", (tester) async {
      final sent = <String>[];
      ApiClient.httpClient = MockClient((request) async {
        if (request.method == 'POST') {
          sent.add('${request.url.path} ${request.body}');
          return json({'reported': true}, 201);
        }
        if (request.url.path.endsWith('/points')) return json({'total': 0, 'visits': 0});
        return json([cafe]);
      });
      await tester.pumpWidget(screen());
      await tester.pumpAndSettle();
      await tester.tap(find.text('Καφέ Πλατεία'));
      await tester.pumpAndSettle();
      expect(find.textContaining('και μέσα'), findsOneWidget);
      expect(find.textContaining('Μπολ με νερό'), findsOneWidget);
      expect(find.textContaining('Έως 20 κιλά'), findsOneWidget);

      await tester.ensureVisible(find.text('Αναφορά προβλήματος'));
      await tester.tap(find.text('Αναφορά προβλήματος'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'Δεν δέχονται σκύλους');
      await tester.tap(find.widgetWithText(FilledButton, 'Αποστολή'));
      await tester.pumpAndSettle();
      expect(sent.single, contains('/api/listings/place/p1/reports'));
      expect(sent.single, contains('Δεν δέχονται σκύλους'));
    });
  });

  group('scanning a sticker', () {
    final calls = <String>[];
    late Map<String, dynamic> answer;
    int status = 200;

    setUp(() {
      calls.clear();
      status = 200;
      answer = {'awarded': true, 'points': 10, 'total': 20, 'checkin_id': 'c1', 'ask_feedback': true, 'listing': {'type': 'place', 'id': 'p1', 'name': 'Καφέ Πλατεία'}};
      ApiClient.httpClient = MockClient((request) async {
        calls.add('${request.method} ${request.url.path} ${request.body}');
        if (request.url.path.endsWith('/feedback')) return http.Response('', 204);
        return json(status == 200 ? answer : {'error': 'x', 'code': 'too_far'}, status);
      });
    });

    Widget screen(String scanned, {Place? at = (lat: 37.9757, lng: 23.734)}) => app(ScanScreen(
          locate: () async => at,
          scannerBuilder: (onCode) => TextButton(onPressed: () => onCode(scanned), child: const Text('scan')),
        ));

    testWidgets('a first visit shows the points and asks whether the place was as described', (tester) async {
      await tester.pumpWidget(screen('https://petapp.example/p/ABCDEFGHJK'));
      await tester.tap(find.text('scan'));
      await tester.pumpAndSettle();
      expect(calls.first, contains('POST /api/checkins'));
      expect(calls.first, contains('"code":"ABCDEFGHJK"'));
      expect(calls.first, contains('"lat":37.9757'));
      expect(find.textContaining('+10'), findsOneWidget);
      expect(find.textContaining('Καφέ Πλατεία'), findsOneWidget);
      expect(find.textContaining('όπως περιγράφεται'), findsOneWidget);

      await tester.tap(find.widgetWithText(OutlinedButton, 'Όχι'));
      await tester.pumpAndSettle();
      expect(calls.last, contains('/api/checkins/c1/feedback'));
      expect(calls.last, contains('"as_described":false'));
      expect(find.textContaining('όπως περιγράφεται'), findsNothing);
    });

    testWidgets('a repeat visit says no points this time and asks nothing', (tester) async {
      answer = {...answer, 'awarded': false, 'points': 0, 'ask_feedback': false};
      await tester.pumpWidget(screen('ABCDEFGHJK'));
      await tester.tap(find.text('scan'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Έχετε ήδη'), findsOneWidget);
      expect(find.textContaining('όπως περιγράφεται'), findsNothing);
    });

    testWidgets('being too far away is explained', (tester) async {
      status = 400;
      await tester.pumpWidget(screen('ABCDEFGHJK'));
      await tester.tap(find.text('scan'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Πρέπει να βρίσκεστε'), findsOneWidget);
    });

    testWidgets('a code that is not a PetApp sticker never reaches the server', (tester) async {
      await tester.pumpWidget(screen('https://evil.example/login'));
      await tester.tap(find.text('scan'));
      await tester.pumpAndSettle();
      expect(calls, isEmpty);
      expect(find.textContaining('δεν είναι αυτοκόλλητο'), findsOneWidget);
    });

    testWidgets('without the phone’s location nothing is sent and the reason is shown', (tester) async {
      await tester.pumpWidget(screen('ABCDEFGHJK', at: null));
      await tester.tap(find.text('scan'));
      await tester.pumpAndSettle();
      expect(calls, isEmpty);
      expect(find.textContaining('τοποθεσία'), findsOneWidget);
    });

    testWidgets('after a failed scan the camera reading it again does nothing until "try again" is tapped', (tester) async {
      status = 400;
      await tester.pumpWidget(screen('ABCDEFGHJK'));
      await tester.tap(find.text('scan'));
      await tester.pumpAndSettle();
      expect(calls.length, 1);
      // The camera keeps seeing the same sticker.
      await tester.tap(find.text('scan'), warnIfMissed: false);
      await tester.pumpAndSettle();
      await tester.tap(find.text('scan'), warnIfMissed: false);
      await tester.pumpAndSettle();
      expect(calls.length, 1);
      expect(find.textContaining('Πρέπει να βρίσκεστε'), findsOneWidget);

      await tester.tap(find.text('Δοκιμάστε ξανά'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('scan'));
      await tester.pumpAndSettle();
      expect(calls.length, 2);
    });

    testWidgets('one sticker read many times by the camera is sent once', (tester) async {
      await tester.pumpWidget(app(ScanScreen(
        locate: () async => (lat: 37.9757, lng: 23.734),
        scannerBuilder: (onCode) => TextButton(
          onPressed: () {
            onCode('ABCDEFGHJK');
            onCode('ABCDEFGHJK');
            onCode('ABCDEFGHJK');
          },
          child: const Text('scan'),
        ),
      )));
      await tester.tap(find.text('scan'));
      await tester.pumpAndSettle();
      expect(calls.where((c) => c.startsWith('POST /api/checkins ')).length, 1);
    });
  });
}
