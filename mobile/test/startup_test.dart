import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/core/locale_provider.dart';
import 'package:petapp/features/auth/auth_provider.dart';

const _storageChannel = MethodChannel('plugins.it_nomads.com/flutter_secure_storage');

Future<void> _untilLoaded(AuthProvider auth) async {
  for (var i = 0; i < 100 && auth.isLoading; i++) {
    await Future<void>.delayed(const Duration(milliseconds: 10));
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('when the phone cannot read its secure storage', () {
    setUp(() {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
        _storageChannel,
        (call) async => throw PlatformException(code: 'keystore', message: 'unavailable'),
      );
    });

    tearDown(() {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(_storageChannel, null);
    });

    test('loading the language keeps the phone default instead of failing', () async {
      final provider = LocaleProvider(device: const Locale('en'));
      await provider.load();
      expect(provider.locale, const Locale('en'));
    });

    test('choosing a language still takes effect', () async {
      final provider = LocaleProvider(device: const Locale('el'));
      await provider.setLocale(const Locale('en'));
      expect(provider.locale, const Locale('en'));
    });
  });

  group('checking the saved sign-in at start', () {
    test('a server error keeps the owner signed in', () async {
      FlutterSecureStorage.setMockInitialValues({'token': 'abc'});
      ApiClient.httpClient = MockClient((_) async => http.Response('<html>Bad Gateway</html>', 502));
      final auth = AuthProvider();
      await _untilLoaded(auth);
      expect(auth.isAuthenticated, isTrue);
      expect(await ApiClient.getToken(), 'abc');
    });

    test('a network failure keeps the owner signed in', () async {
      FlutterSecureStorage.setMockInitialValues({'token': 'abc'});
      ApiClient.httpClient = MockClient((_) async => throw http.ClientException('offline'));
      final auth = AuthProvider();
      await _untilLoaded(auth);
      expect(auth.isAuthenticated, isTrue);
      expect(await ApiClient.getToken(), 'abc');
    });

    test('a rejected token signs the owner out', () async {
      FlutterSecureStorage.setMockInitialValues({'token': 'abc'});
      ApiClient.httpClient = MockClient((_) async => http.Response('{"error":"Invalid token"}', 401));
      final auth = AuthProvider();
      await _untilLoaded(auth);
      expect(auth.isAuthenticated, isFalse);
      expect(await ApiClient.getToken(), isNull);
    });

    test('with no saved token the owner is signed out and nothing is requested', () async {
      FlutterSecureStorage.setMockInitialValues({});
      var requests = 0;
      ApiClient.httpClient = MockClient((_) async {
        requests += 1;
        return http.Response('{}', 200);
      });
      final auth = AuthProvider();
      await _untilLoaded(auth);
      expect(auth.isAuthenticated, isFalse);
      expect(requests, 0);
    });
  });
}
