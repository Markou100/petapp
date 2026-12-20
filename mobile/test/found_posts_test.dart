import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/features/lost/found_posts_api.dart';
import 'package:petapp/features/lost/found_posts_screen.dart';
import 'package:petapp/l10n/app_localizations.dart';

Widget app(Widget home) => MaterialApp(
      locale: const Locale('el'),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: home,
    );

http.Response json(Object? body, [int status = 200]) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8'});

Map<String, dynamic> post({String id = 'f1', bool mine = false}) => {
      'id': id, 'description': 'Μικρός καφέ σκύλος', 'contact': '6911111111', 'species': 'dog', 'lat': 37.98, 'lng': 23.73,
      'distance_km': 2, 'mine': mine, 'photo_url': null, 'created_at': '2026-12-20T08:00:00Z',
    };

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => FlutterSecureStorage.setMockInitialValues({'token': 'abc'}));

  test('FoundPost reads the server answer', () {
    final p = FoundPost.fromJson(post(mine: true));
    expect(p.mine, isTrue);
    expect(p.distanceKm, 2);
    expect(p.contact, '6911111111');
  });

  testWidgets('lists found pets near the phone, with how far and how to reach the finder', (tester) async {
    final asked = <String>[];
    ApiClient.httpClient = MockClient((request) async {
      asked.add(request.url.toString());
      return request.url.path.endsWith('/mine') ? json([post(id: 'f2', mine: true)]) : json([post(), post(id: 'f2', mine: true)]);
    });
    await tester.pumpWidget(app(FoundPostsScreen(locate: () async => (lat: 37.97, lng: 23.73), pickPhoto: () async => null)));
    await tester.pumpAndSettle();
    expect(asked.where((u) => u.contains('lat=')).single, contains('lat=37.97'));
    expect(find.text('Μικρός καφέ σκύλος'), findsNWidgets(2));
    expect(find.textContaining('2 km'), findsNWidgets(2));
    expect(find.textContaining('6911111111'), findsNWidgets(2));
    // Only the person's own post can be closed.
    expect(find.text('Κλείσιμο ανάρτησης'), findsOneWidget);
  });

  testWidgets('without the phone’s location it says why instead of asking the server', (tester) async {
    var asked = 0;
    ApiClient.httpClient = MockClient((request) async {
      if (!request.url.path.endsWith('/mine')) asked += 1;
      return json([]);
    });
    await tester.pumpWidget(app(FoundPostsScreen(locate: () async => null, pickPhoto: () async => null)));
    await tester.pumpAndSettle();
    expect(asked, 0);
    expect(find.textContaining('τοποθεσία'), findsOneWidget);
  });

  testWidgets('closing one’s own post asks the server and removes it', (tester) async {
    var closed = false;
    ApiClient.httpClient = MockClient((request) async {
      if (request.method == 'POST') {
        closed = true;
        return http.Response('', 204);
      }
      return json(closed || request.url.path.endsWith('/mine') ? [] : [post(mine: true)]);
    });
    await tester.pumpWidget(app(FoundPostsScreen(locate: () async => (lat: 37.97, lng: 23.73), pickPhoto: () async => null)));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Κλείσιμο ανάρτησης'));
    await tester.pumpAndSettle();
    expect(closed, isTrue);
    expect(find.text('Μικρός καφέ σκύλος'), findsNothing);
  });

  testWidgets('a camera that cannot be used is explained, not a silent dead end', (tester) async {
    ApiClient.httpClient = MockClient((request) async => json([]));
    await tester.pumpWidget(app(FoundPostsScreen(locate: () async => (lat: 37.97, lng: 23.73), pickPhoto: () async => throw Exception('camera_access_denied'))));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Βρήκα ένα κατοικίδιο'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.byType(SnackBar), findsOneWidget);
  });

  testWidgets('the person’s own posts are shown even when they are far from them or have no location', (tester) async {
    ApiClient.httpClient = MockClient((request) async => request.url.path.endsWith('/mine') ? json([post(id: 'far', mine: true)]) : json([]));
    await tester.pumpWidget(app(FoundPostsScreen(locate: () async => null, pickPhoto: () async => null)));
    await tester.pumpAndSettle();
    expect(find.text('Μικρός καφέ σκύλος'), findsOneWidget);
    expect(find.text('Κλείσιμο ανάρτησης'), findsOneWidget);
  });

  testWidgets('opened from a missing pet, it lists found pets around where that pet was last seen', (tester) async {
    final asked = <String>[];
    ApiClient.httpClient = MockClient((request) async {
      asked.add(request.url.toString());
      return json([]);
    });
    await tester.pumpWidget(app(FoundPostsScreen(around: (lat: 40.64, lng: 22.94), locate: () async => (lat: 37.97, lng: 23.73), pickPhoto: () async => null)));
    await tester.pumpAndSettle();
    expect(asked.any((u) => u.contains('lat=40.64')), isTrue);
    expect(asked.any((u) => u.contains('lat=37.97')), isFalse);
  });

  testWidgets('someone else’s post can be reported with a reason; one’s own cannot', (tester) async {
    final sent = <String>[];
    ApiClient.httpClient = MockClient((request) async {
      if (request.method == 'POST') {
        sent.add('${request.url.path} ${request.body}');
        return json({'reported': true}, 201);
      }
      return request.url.path.endsWith('/mine') ? json([]) : json([post(), post(id: 'f2', mine: true)]);
    });
    await tester.pumpWidget(app(FoundPostsScreen(locate: () async => (lat: 37.97, lng: 23.73), pickPhoto: () async => null)));
    await tester.pumpAndSettle();
    expect(find.text('Αναφορά προβλήματος'), findsOneWidget);
    await tester.tap(find.text('Αναφορά προβλήματος'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'Δεν είναι κατοικίδιο');
    await tester.tap(find.widgetWithText(FilledButton, 'Αποστολή'));
    await tester.pumpAndSettle();
    expect(sent.single, contains('/api/found-posts/f1/report'));
    expect(sent.single, contains('Δεν είναι κατοικίδιο'));
  });

  testWidgets('posting needs a photo: without one nothing is sent', (tester) async {
    var sent = 0;
    ApiClient.httpClient = MockClient((request) async {
      if (request.method == 'POST') sent += 1;
      return json([]);
    });
    await tester.pumpWidget(app(FoundPostsScreen(locate: () async => (lat: 37.97, lng: 23.73), pickPhoto: () async => null)));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Βρήκα ένα κατοικίδιο'));
    await tester.pumpAndSettle();
    expect(sent, 0);
    expect(find.byType(SnackBar), findsOneWidget);
  });

  testWidgets('with a photo, the form sends the place, the description and the contact', (tester) async {
    final sent = <http.BaseRequest>[];
    ApiClient.httpClient = MockClient.streaming((request, body) async {
      await body.drain<void>();
      if (request.method == 'POST') {
        sent.add(request);
        return http.StreamedResponse(Stream.value(utf8.encode(jsonEncode(post(mine: true)))), 201, headers: {'content-type': 'application/json'});
      }
      return http.StreamedResponse(Stream.value(utf8.encode('[]')), 200, headers: {'content-type': 'application/json'});
    });
    await tester.pumpWidget(app(FoundPostsScreen(
      locate: () async => (lat: 37.97, lng: 23.73),
      pickPhoto: () async => (bytes: [0xff, 0xd8, 0xff], name: 'found.jpg'),
    )));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Βρήκα ένα κατοικίδιο'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('found-description')), 'Καφέ, χωρίς κολάρο');
    await tester.enterText(find.byKey(const Key('found-contact')), '6900000000');
    await tester.tap(find.widgetWithText(FilledButton, 'Ανάρτηση'));
    await tester.pumpAndSettle();
    final request = sent.single as http.MultipartRequest;
    expect(request.url.path, '/api/found-posts');
    expect(request.fields, containsPair('lat', '37.97'));
    expect(request.fields, containsPair('description', 'Καφέ, χωρίς κολάρο'));
    expect(request.fields, containsPair('contact', '6900000000'));
    expect(request.files.single.field, 'photo');
  });
}
