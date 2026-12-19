import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/features/auth/auth_provider.dart';
import 'package:petapp/features/auth/login_screen.dart';
import 'package:petapp/features/auth/register_screen.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:provider/provider.dart';

const _session = '{"user":{"id":"u1","email":"maria@example.com","role":"owner"},"token":"new-token"}';

Future<AuthProvider> _provider() async {
  final auth = AuthProvider();
  for (var i = 0; i < 100 && auth.isLoading; i++) {
    await Future<void>.delayed(const Duration(milliseconds: 5));
  }
  return auth;
}

Widget _app(Widget home, AuthProvider auth, {Locale locale = const Locale('el')}) => ChangeNotifierProvider.value(
      value: auth,
      child: MaterialApp(
        locale: locale,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: home,
      ),
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
  });

  test('register sends accepted_terms and the app language', () async {
    late Map<String, dynamic> sent;
    ApiClient.httpClient = MockClient((request) async {
      sent = jsonDecode(request.body) as Map<String, dynamic>;
      expect(request.url.path, endsWith('/auth/register'));
      return http.Response(_session, 201);
    });
    final auth = await _provider();
    await auth.register('maria@example.com', 'correct-horse-9', acceptedTerms: true, locale: 'el');
    expect(sent, {'email': 'maria@example.com', 'password': 'correct-horse-9', 'accepted_terms': true, 'locale': 'el'});
    expect(auth.isAuthenticated, isTrue);
    expect(await ApiClient.getToken(), 'new-token');
  });

  test('requestPasswordReset posts the email and returns the id of the request', () async {
    late http.Request seen;
    ApiClient.httpClient = MockClient((request) async {
      seen = request;
      return http.Response('{"message":"ok","reset_id":"11111111-2222-4333-8444-555555555555"}', 200);
    });
    final auth = await _provider();
    final resetId = await auth.requestPasswordReset('maria@example.com');
    expect(seen.url.path, endsWith('/auth/forgot-password'));
    expect(jsonDecode(seen.body), {'email': 'maria@example.com'});
    expect(resetId, '11111111-2222-4333-8444-555555555555');
  });

  test('resetPassword sends the request id with the code, stores the token and signs in', () async {
    late Map<String, dynamic> sent;
    ApiClient.httpClient = MockClient((request) async {
      sent = jsonDecode(request.body) as Map<String, dynamic>;
      expect(request.url.path, endsWith('/auth/reset-password'));
      return http.Response(_session, 200);
    });
    final auth = await _provider();
    await auth.resetPassword('11111111-2222-4333-8444-555555555555', '482913', 'brand-new-password');
    expect(sent, {
      'reset_id': '11111111-2222-4333-8444-555555555555',
      'code': '482913',
      'password': 'brand-new-password',
    });
    expect(auth.isAuthenticated, isTrue);
    expect(await ApiClient.getToken(), 'new-token');
  });

  test('deleteAccount sends the password, clears the token and signs out', () async {
    FlutterSecureStorage.setMockInitialValues({'token': 'abc'});
    final requests = <http.Request>[];
    ApiClient.httpClient = MockClient((request) async {
      requests.add(request);
      if (request.method == 'DELETE') return http.Response('', 204);
      return http.Response('{"id":"u1","email":"maria@example.com","role":"owner"}', 200);
    });
    final auth = await _provider();
    expect(auth.isAuthenticated, isTrue);
    await auth.deleteAccount(password: 'correct-horse-9');
    final delete = requests.last;
    expect(delete.method, 'DELETE');
    expect(delete.url.path, endsWith('/users/me'));
    expect(jsonDecode(delete.body), {'password': 'correct-horse-9'});
    expect(auth.isAuthenticated, isFalse);
    expect(await ApiClient.getToken(), isNull);
  });

  test('a refused deletion keeps the owner signed in', () async {
    FlutterSecureStorage.setMockInitialValues({'token': 'abc'});
    ApiClient.httpClient = MockClient((request) async {
      if (request.method == 'DELETE') {
        return http.Response('{"error":"Invalid credentials","code":"invalid_credentials"}', 401);
      }
      return http.Response('{"id":"u1","email":"maria@example.com","role":"owner"}', 200);
    });
    final auth = await _provider();
    await expectLater(auth.deleteAccount(password: 'wrong'), throwsA(isA<ApiException>()));
    expect(auth.isAuthenticated, isTrue);
    expect(await ApiClient.getToken(), 'abc');
  });

  test('exportAccount returns the data as readable JSON text', () async {
    FlutterSecureStorage.setMockInitialValues({'token': 'abc'});
    ApiClient.httpClient = MockClient((request) async {
      if (request.url.path.endsWith('/users/me/export')) {
        return http.Response('{"user":{"email":"maria@example.com"},"pets":[]}', 200);
      }
      return http.Response('{"id":"u1","email":"maria@example.com","role":"owner"}', 200);
    });
    final auth = await _provider();
    final text = await auth.exportAccount();
    expect(jsonDecode(text), {'user': {'email': 'maria@example.com'}, 'pets': []});
    expect(text, contains('\n'));
  });

  testWidgets('the register button is disabled until the terms are accepted', (tester) async {
    ApiClient.httpClient = MockClient((_) async => http.Response(_session, 201));
    final auth = AuthProvider();
    await tester.pumpWidget(_app(const RegisterScreen(), auth));
    await tester.pumpAndSettle();

    FilledButton button() => tester.widget<FilledButton>(find.widgetWithText(FilledButton, 'Εγγραφή'));
    expect(button().onPressed, isNull);

    await tester.tap(find.byType(Checkbox));
    await tester.pumpAndSettle();
    expect(button().onPressed, isNotNull);
  });

  testWidgets('a short password is refused on the phone with the 8-character message', (tester) async {
    var requests = 0;
    ApiClient.httpClient = MockClient((_) async {
      requests += 1;
      return http.Response(_session, 201);
    });
    final auth = AuthProvider();
    await tester.pumpWidget(_app(const RegisterScreen(), auth));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextFormField).at(0), 'maria@example.com');
    await tester.enterText(find.byType(TextFormField).at(1), '1234567');
    await tester.enterText(find.byType(TextFormField).at(2), '1234567');
    await tester.tap(find.byType(Checkbox));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Εγγραφή'));
    await tester.pumpAndSettle();
    expect(find.text('Τουλάχιστον 8 χαρακτήρες'), findsOneWidget);
    expect(requests, 0);
  });

  testWidgets('a refused sign-in shows the Greek invalid-credentials text', (tester) async {
    ApiClient.httpClient = MockClient(
      (_) async => http.Response('{"error":"Invalid credentials","code":"invalid_credentials"}', 401),
    );
    final auth = AuthProvider();
    await tester.pumpWidget(_app(const LoginScreen(), auth));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextFormField).at(0), 'maria@example.com');
    await tester.enterText(find.byType(TextFormField).at(1), 'wrong-password');
    await tester.tap(find.text('Σύνδεση'));
    await tester.pumpAndSettle();
    expect(find.text('Λάθος email ή κωδικός πρόσβασης'), findsOneWidget);
    expect(find.textContaining('Invalid credentials'), findsNothing);
  });
}
