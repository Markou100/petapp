import 'dart:ui';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/core/api_errors.dart';
import 'package:petapp/l10n/app_localizations.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final el = lookupAppLocalizations(const Locale('el'));
  final en = lookupAppLocalizations(const Locale('en'));

  ApiException coded(String code, [int status = 400]) => ApiException(status, 'server text', code: code);

  test('known codes are translated in both languages', () {
    expect(errorText(el, coded('invalid_credentials', 401)), 'Λάθος email ή κωδικός πρόσβασης');
    expect(errorText(en, coded('invalid_credentials', 401)), 'Wrong email or password');
    expect(errorText(el, coded('rate_limited', 429)), 'Πάρα πολλές προσπάθειες. Δοκιμάστε ξανά σε λίγα λεπτά.');
    expect(errorText(en, coded('rate_limited', 429)), 'Too many attempts. Try again in a few minutes.');
    expect(errorText(el, coded('terms_required')), 'Πρέπει να αποδεχτείτε τους όρους απορρήτου');
    expect(errorText(en, coded('terms_required')), 'You need to accept the privacy terms');
    expect(errorText(el, coded('invalid_code')), 'Ο κωδικός δεν είναι σωστός. Ζητήστε νέο αν χρειάζεται.');
    expect(errorText(en, coded('invalid_code')), 'The code is not correct. Request a new one if needed.');
  });

  test('every code the server sends has its own text, never the server text', () {
    const codes = [
      'validation_failed', 'invalid_credentials', 'email_taken', 'rate_limited', 'terms_required',
      'invalid_code', 'code_expired', 'weak_password', 'invalid_token', 'email_unverified',
      'provider_not_configured', 'forbidden',
    ];
    final seen = <String>{};
    for (final code in codes) {
      final text = errorText(en, coded(code));
      expect(text, isNot(contains('server text')), reason: code);
      expect(text, isNot(contains('400')), reason: code);
      seen.add(text);
    }
    expect(seen.length, codes.length);
  });

  test('an unknown code falls back to the generic message with the status', () {
    expect(errorText(en, coded('something_new', 418)), 'Something went wrong (418). Try again.');
    expect(errorText(el, const ApiException(502, 'Request failed (502)')), 'Κάτι πήγε στραβά (502). Δοκιμάστε ξανά.');
  });

  test('a network error gives the no-connection message', () {
    expect(errorText(en, http.ClientException('offline')), 'No connection to the server. Check your internet.');
    expect(errorText(el, Exception('anything')), 'Δεν υπάρχει σύνδεση με τον διακομιστή. Ελέγξτε το internet σας.');
  });

  test('ApiException carries the code from the body', () async {
    FlutterSecureStorage.setMockInitialValues({});
    ApiClient.httpClient = MockClient(
      (_) async => http.Response('{"error":"Invalid credentials","code":"invalid_credentials"}', 401),
    );
    await expectLater(
      ApiClient.get('/x'),
      throwsA(isA<ApiException>().having((e) => e.code, 'code', 'invalid_credentials')),
    );
  });
}
