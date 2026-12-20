import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/features/offers/offer_detail_screen.dart';
import 'package:petapp/features/offers/offers_api.dart';
import 'package:petapp/features/offers/offers_screen.dart';
import 'package:petapp/features/offers/wish_list_screen.dart';
import 'package:petapp/l10n/app_localizations.dart';

Widget app(Widget home) => MaterialApp(
      locale: const Locale('el'),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: home,
    );

http.Response json(Object body, [int status = 200]) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8'});

Map<String, dynamic> offer({String how = 'in_shop', Map<String, dynamic> extra = const {}}) => {
      'id': 'o1',
      'title': 'Maxi Adult 15kg',
      'discount': '-20%',
      'brand': 'Royal Canin',
      'starts_on': '2026-12-20',
      'ends_on': '2026-12-27',
      'how': how,
      'for_pets': ['Rex'],
      'shop': {'id': 's1', 'name': 'Pet Corner', 'city': 'Athens', 'address': 'Ermou 10', 'phone': '2101234567'},
      ...extra,
    };

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => FlutterSecureStorage.setMockInitialValues({'token': 'abc'}));

  test('Offer reads the server answer', () {
    final o = Offer.fromJson(offer(how: 'delivery', extra: {'link_url': 'https://wolt.example/x', 'coupon_code': 'REX20'}));
    expect(o.shop.name, 'Pet Corner');
    expect(o.forPets, ['Rex']);
    expect(o.linkUrl, 'https://wolt.example/x');
    expect(o.couponCode, 'REX20');
    expect(o.code, isNull);
    expect(WishItem.fromJson({'id': 'w1', 'kind': 'brand', 'text': 'Acana', 'source': 'food'}).fromFood, isTrue);
  });

  group('wish list', () {
    final calls = <String>[];
    var wishes = <Map<String, dynamic>>[];
    setUp(() {
      calls.clear();
      wishes = [
        {'id': 'w1', 'kind': 'product', 'text': 'Royal Canin Maxi Adult', 'source': 'food'}
      ];
      ApiClient.httpClient = MockClient((request) async {
        calls.add('${request.method} ${request.url.path} ${request.body}');
        if (request.method == 'POST') {
          final body = jsonDecode(request.body) as Map<String, dynamic>;
          final made = {'id': 'w2', 'source': 'manual', ...body};
          wishes.add(made);
          return json(made, 201);
        }
        if (request.method == 'DELETE') {
          wishes.removeWhere((w) => request.url.path.endsWith(w['id'] as String));
          return http.Response('', 204);
        }
        return json(wishes);
      });
    });

    testWidgets('an owner sees the wishes, where the food one came from, and can add one', (tester) async {
      await tester.pumpWidget(app(const WishListScreen(petId: 'p1', petName: 'Rex', isOwner: true)));
      await tester.pumpAndSettle();
      expect(find.text('Royal Canin Maxi Adult'), findsOneWidget);
      expect(find.textContaining('Από την υπενθύμιση τροφής'), findsOneWidget);

      await tester.enterText(find.byType(TextField), 'Acana');
      await tester.tap(find.byIcon(Icons.add));
      await tester.pumpAndSettle();
      expect(calls.any((c) => c.startsWith('POST /api/pets/p1/wishes') && c.contains('"kind":"brand"') && c.contains('"text":"Acana"')), isTrue);
      expect(find.text('Acana'), findsOneWidget);
    });

    testWidgets('an owner can remove a wish', (tester) async {
      await tester.pumpWidget(app(const WishListScreen(petId: 'p1', petName: 'Rex', isOwner: true)));
      await tester.pumpAndSettle();
      await tester.tap(find.byIcon(Icons.close));
      await tester.pumpAndSettle();
      expect(calls.any((c) => c.startsWith('DELETE /api/wishes/w1')), isTrue);
      expect(find.text('Royal Canin Maxi Adult'), findsNothing);
    });

    testWidgets('a carer can read the list but not change it', (tester) async {
      await tester.pumpWidget(app(const WishListScreen(petId: 'p1', petName: 'Rex', isOwner: false)));
      await tester.pumpAndSettle();
      expect(find.text('Royal Canin Maxi Adult'), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
      expect(find.byIcon(Icons.close), findsNothing);
    });
  });

  group('offers screen', () {
    testWidgets('with no matching offers it says why and how to get some', (tester) async {
      ApiClient.httpClient = MockClient((request) async =>
          request.url.path.endsWith('/offer-reach') ? json({'reach': 'anywhere', 'has_place': false}) : json([]));
      await tester.pumpWidget(app(OffersScreen(locate: () async => null)));
      await tester.pumpAndSettle();
      expect(find.textContaining('λίστα επιθυμιών'), findsOneWidget);
    });

    testWidgets('lists offers with the shop and the pet they are for', (tester) async {
      ApiClient.httpClient = MockClient((request) async =>
          request.url.path.endsWith('/offer-reach') ? json({'reach': 'anywhere', 'has_place': false}) : json([offer()]));
      await tester.pumpWidget(app(OffersScreen(locate: () async => null)));
      await tester.pumpAndSettle();
      expect(find.text('-20%'), findsOneWidget);
      expect(find.text('Maxi Adult 15kg'), findsOneWidget);
      expect(find.textContaining('Pet Corner'), findsOneWidget);
      expect(find.textContaining('Rex'), findsOneWidget);
    });

    testWidgets('choosing nearby sends this place; without a place it stays on anywhere and says so', (tester) async {
      final sent = <Map<String, dynamic>>[];
      ApiClient.httpClient = MockClient((request) async {
        if (request.method == 'PUT') {
          sent.add(jsonDecode(request.body) as Map<String, dynamic>);
          return json({'reach': 'nearby', 'has_place': true});
        }
        return request.url.path.endsWith('/offer-reach') ? json({'reach': 'anywhere', 'has_place': false}) : json([]);
      });
      ({double lat, double lng})? place;
      await tester.pumpWidget(app(OffersScreen(locate: () async => place)));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Μόνο κοντά μου'));
      await tester.pumpAndSettle();
      expect(sent, isEmpty);
      expect(find.byType(SnackBar), findsOneWidget);

      place = (lat: 37.98, lng: 23.72);
      await tester.tap(find.text('Μόνο κοντά μου'));
      await tester.pumpAndSettle();
      expect(sent, [
        {'reach': 'nearby', 'lat': 37.98, 'lng': 23.72}
      ]);
    });
  });

  group('offer detail', () {
    testWidgets('an in-shop offer shows the code to show at the till', (tester) async {
      ApiClient.httpClient = MockClient((request) async => json(offer(extra: {'code': 'K7M2QX', 'code_used': false})));
      await tester.pumpWidget(app(const OfferDetailScreen(offerId: 'o1')));
      await tester.pumpAndSettle();
      expect(find.text('K7M2QX'), findsOneWidget);
      expect(find.textContaining('Δείξτε'), findsOneWidget);
    });

    testWidgets('a used code says so', (tester) async {
      ApiClient.httpClient = MockClient((request) async => json(offer(extra: {'code': 'K7M2QX', 'code_used': true})));
      await tester.pumpWidget(app(const OfferDetailScreen(offerId: 'o1')));
      await tester.pumpAndSettle();
      expect(find.textContaining('έχει χρησιμοποιηθεί'), findsOneWidget);
    });

    testWidgets('a delivery offer shows the coupon and counts the tap on its link before opening it', (tester) async {
      final calls = <String>[];
      final opened = <Uri>[];
      ApiClient.httpClient = MockClient((request) async {
        calls.add('${request.method} ${request.url.path}');
        if (request.method == 'POST') return http.Response('', 204);
        return json(offer(how: 'delivery', extra: {'link_url': 'https://wolt.example/petcorner', 'coupon_code': 'REX20'}));
      });
      await tester.pumpWidget(app(OfferDetailScreen(offerId: 'o1', open: (uri) async => opened.add(uri))));
      await tester.pumpAndSettle();
      expect(find.text('REX20'), findsOneWidget);
      await tester.tap(find.text('Παραγγελία'));
      await tester.pumpAndSettle();
      expect(calls, contains('POST /api/offers/o1/tap'));
      expect(opened, [Uri.parse('https://wolt.example/petcorner')]);
    });

    testWidgets('a link that is not https is never opened', (tester) async {
      final opened = <Uri>[];
      ApiClient.httpClient = MockClient((request) async =>
          request.method == 'POST' ? http.Response('', 204) : json(offer(how: 'delivery', extra: {'link_url': 'javascript:alert(1)'})));
      await tester.pumpWidget(app(OfferDetailScreen(offerId: 'o1', open: (uri) async => opened.add(uri))));
      await tester.pumpAndSettle();
      expect(find.text('Παραγγελία'), findsNothing);
      expect(opened, isEmpty);
    });

    testWidgets('an offer that is gone says so', (tester) async {
      ApiClient.httpClient = MockClient((request) async => http.Response('{"error":"x","code":"not_found"}', 404));
      await tester.pumpWidget(app(const OfferDetailScreen(offerId: 'o1')));
      await tester.pumpAndSettle();
      expect(find.textContaining('Δεν βρέθηκε'), findsOneWidget);
    });
  });
}
