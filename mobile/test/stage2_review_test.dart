import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/core/authed_image.dart';
import 'package:petapp/features/pets/add_pet_screen.dart';
import 'package:petapp/features/pets/join_pet_screen.dart';
import 'package:petapp/features/pets/pet_model.dart';
import 'package:petapp/features/pets/pets_screen.dart';
import 'package:petapp/l10n/app_localizations.dart';

Widget app(Widget home) => MaterialApp(
      locale: const Locale('el'),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: home,
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({'token': 'abc'});
  });

  testWidgets('the pets list opens and shows owned and shared pets', (tester) async {
    ApiClient.httpClient = MockClient((_) async => http.Response(
          '[{"id":"p1","name":"Rex","species":"dog","role":"owner","members_count":1},'
          '{"id":"p2","name":"Bella","species":"cat","role":"carer","members_count":2}]',
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        ));
    await tester.pumpWidget(app(const PetsScreen()));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text('Rex'), findsOneWidget);
    expect(find.textContaining('Κοινόχρηστο με εσάς'), findsOneWidget);
  });

  testWidgets('the pets list shows a translated message when the server cannot be reached', (tester) async {
    ApiClient.httpClient = MockClient((_) async => throw http.ClientException('offline'));
    await tester.pumpWidget(app(const PetsScreen()));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.textContaining('Δεν υπάρχει σύνδεση'), findsOneWidget);
  });

  test('a weight is a positive number or empty', () {
    expect(weightIsValid(''), isTrue);
    expect(weightIsValid('12.5'), isTrue);
    expect(weightIsValid('12,5'), isTrue);
    expect(weightIsValid('1,2,3'), isFalse);
    expect(weightIsValid('abc'), isFalse);
    expect(weightIsValid('0'), isFalse);
    expect(weightIsValid('-3'), isFalse);
    expect(weightIsValid('900'), isFalse);
  });

  testWidgets('a malformed weight is refused instead of erasing the stored one', (tester) async {
    var requests = 0;
    ApiClient.httpClient = MockClient((_) async {
      requests += 1;
      return http.Response('{}', 200);
    });
    final pet = Pet.fromJson({'id': 'p1', 'name': 'Rex', 'species': 'dog', 'weight_kg': '12.5'});
    await tester.pumpWidget(app(AddPetScreen(pet: pet)));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('pet-weight')), '1,2,3');
    await tester.ensureVisible(find.text('Αποθήκευση'));
    await tester.tap(find.text('Αποθήκευση'));
    await tester.pumpAndSettle();
    expect(requests, 0);
    expect(find.text('Το βάρος είναι ένας αριθμός, π.χ. 12,5'), findsOneWidget);
  });

  testWidgets('leaving the form before the save finishes does not close another screen', (tester) async {
    ApiClient.httpClient = MockClient((_) async {
      await Future<void>.delayed(const Duration(milliseconds: 300));
      return http.Response('{"id":"p9","name":"Luna","species":"dog","role":"owner"}', 201);
    });
    await tester.pumpWidget(app(Builder(
      builder: (context) => Scaffold(
        body: Column(
          children: [
            const Text('Home'),
            TextButton(
              onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const AddPetScreen())),
              child: const Text('Open form'),
            ),
          ],
        ),
      ),
    )));
    await tester.tap(find.text('Open form'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('pet-name')), 'Luna');
    await tester.ensureVisible(find.text('Αποθήκευση'));
    await tester.tap(find.text('Αποθήκευση'));
    await tester.pump(const Duration(milliseconds: 50));

    // The owner goes back while the request is still running.
    Navigator.of(tester.element(find.byType(AddPetScreen))).pop();
    await tester.pumpAndSettle(const Duration(milliseconds: 500));

    expect(tester.takeException(), isNull);
    expect(find.text('Home'), findsOneWidget);
  });

  testWidgets('the join screen fits a small landscape phone with the keyboard open', (tester) async {
    tester.view.physicalSize = const Size(640, 320);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    ApiClient.httpClient = MockClient((_) async => http.Response('{"error":"x","code":"invalid_invitation"}', 400));
    await tester.pumpWidget(MediaQuery(
      data: const MediaQueryData(size: Size(640, 320), viewInsets: EdgeInsets.only(bottom: 180)),
      child: app(const JoinPetScreen()),
    ));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'abcdefgh2345');
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });

  test('the session is only ever sent to our own server', () {
    expect(isOwnServerPath('/api/files/123'), isTrue);
    expect(isOwnServerPath('https://evil.example/steal'), isFalse);
    expect(isOwnServerPath('http://evil.example/steal'), isFalse);
    expect(isOwnServerPath('//evil.example/steal'), isFalse);
    expect(isOwnServerPath('api/files/123'), isFalse);
    expect(isOwnServerPath(''), isFalse);
  });
}
