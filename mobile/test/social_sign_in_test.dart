import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/features/auth/auth_provider.dart';
import 'package:petapp/features/auth/login_screen.dart';
import 'package:petapp/features/auth/social_sign_in.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:provider/provider.dart';

const _session = '{"user":{"id":"u1","email":"maria@example.com","role":"owner"},"token":"new-token"}';
const _profile = '{"id":"u1","email":"maria@example.com","role":"owner","has_password":false}';
const _termsRequired = '{"error":"The privacy terms must be accepted","code":"terms_required"}';

class FakeTokens implements IdentityTokenSource {
  final String? google;
  final String? apple;
  FakeTokens({this.google, this.apple});

  @override
  Future<String?> googleIdToken() async => google;

  @override
  Future<String?> appleIdentityToken() async => apple;
}

Future<AuthProvider> _provider() async {
  final auth = AuthProvider();
  for (var i = 0; i < 100 && auth.isLoading; i++) {
    await Future<void>.delayed(const Duration(milliseconds: 5));
  }
  return auth;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late List<http.Request> authRequests;

  /// Answers sign-in calls from [answers] in order, and profile reads with a profile.
  void serve(List<http.Response> answers) {
    authRequests = [];
    ApiClient.httpClient = MockClient((request) async {
      if (request.url.path.endsWith('/users/me')) return http.Response(_profile, 200);
      authRequests.add(request);
      return answers[authRequests.length - 1];
    });
  }

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
  });

  test('a Google token is exchanged for a session', () async {
    serve([http.Response(_session, 200)]);
    final auth = await _provider();
    final signedIn = await signInWith(
      SocialProvider.google,
      source: FakeTokens(google: 'google-token'),
      auth: auth,
      askTerms: () async => fail('terms must not be asked'),
      locale: 'el',
    );
    expect(signedIn, isTrue);
    expect(authRequests.single.url.path, endsWith('/auth/google'));
    expect(jsonDecode(authRequests.single.body), {'id_token': 'google-token', 'accepted_terms': false, 'locale': 'el'});
    expect(auth.isAuthenticated, isTrue);
    expect(await ApiClient.getToken(), 'new-token');
    expect(auth.user?['has_password'], isFalse);
  });

  test('an Apple token goes to the apple endpoint as identity_token', () async {
    serve([http.Response(_session, 200)]);
    final auth = await _provider();
    await signInWith(
      SocialProvider.apple,
      source: FakeTokens(apple: 'apple-token'),
      auth: auth,
      askTerms: () async => true,
    );
    expect(authRequests.single.url.path, endsWith('/auth/apple'));
    expect(jsonDecode(authRequests.single.body)['identity_token'], 'apple-token');
  });

  test('terms_required leads to a second call with accepted_terms true after the owner accepts', () async {
    serve([http.Response(_termsRequired, 409), http.Response(_session, 200)]);
    final auth = await _provider();
    var asked = 0;
    final signedIn = await signInWith(
      SocialProvider.google,
      source: FakeTokens(google: 'google-token'),
      auth: auth,
      askTerms: () async {
        asked += 1;
        return true;
      },
    );
    expect(signedIn, isTrue);
    expect(asked, 1);
    expect(authRequests.length, 2);
    expect(jsonDecode(authRequests[1].body)['accepted_terms'], isTrue);
    expect(jsonDecode(authRequests[1].body)['id_token'], 'google-token');
    expect(auth.isAuthenticated, isTrue);
  });

  test('declining the terms makes no second call and stays signed out', () async {
    serve([http.Response(_termsRequired, 409)]);
    final auth = await _provider();
    final signedIn = await signInWith(
      SocialProvider.google,
      source: FakeTokens(google: 'google-token'),
      auth: auth,
      askTerms: () async => false,
    );
    expect(signedIn, isFalse);
    expect(authRequests.length, 1);
    expect(auth.isAuthenticated, isFalse);
    expect(await ApiClient.getToken(), isNull);
  });

  test('cancelling Google makes no request', () async {
    serve([]);
    final auth = await _provider();
    final signedIn = await signInWith(
      SocialProvider.google,
      source: FakeTokens(),
      auth: auth,
      askTerms: () async => true,
    );
    expect(signedIn, isFalse);
    expect(authRequests, isEmpty);
  });

  test('another refusal from the server is passed on, not swallowed', () async {
    serve([http.Response('{"error":"x","code":"email_unverified"}', 409)]);
    final auth = await _provider();
    await expectLater(
      signInWith(
        SocialProvider.google,
        source: FakeTokens(google: 'google-token'),
        auth: auth,
        askTerms: () async => true,
      ),
      throwsA(isA<ApiException>().having((e) => e.code, 'code', 'email_unverified')),
    );
  });

  test('a chosen Google account without a token is reported as not set up, not as a cancel', () {
    expect(requireIdToken('abc'), 'abc');
    expect(
      () => requireIdToken(null),
      throwsA(isA<ApiException>().having((e) => e.code, 'code', 'provider_not_configured')),
    );
    expect(() => requireIdToken(''), throwsA(isA<ApiException>()));
  });

  Widget loginApp(AuthProvider auth) => ChangeNotifierProvider.value(
        value: auth,
        child: MaterialApp(
          locale: const Locale('el'),
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: LoginScreen(tokenSource: FakeTokens()),
        ),
      );

  testWidgets('the Apple button is absent on Android and Google is present', (tester) async {
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    serve([]);
    await tester.pumpWidget(loginApp(AuthProvider()));
    await tester.pumpAndSettle();
    expect(find.text('Google'), findsOneWidget);
    expect(find.text('Apple'), findsNothing);
    debugDefaultTargetPlatformOverride = null;
  });

  testWidgets('the Apple button is present on iPhone', (tester) async {
    debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
    serve([]);
    await tester.pumpWidget(loginApp(AuthProvider()));
    await tester.pumpAndSettle();
    expect(find.text('Apple'), findsOneWidget);
    debugDefaultTargetPlatformOverride = null;
  });
}
