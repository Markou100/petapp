import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/core/config.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
  });

  test('normaliseBaseUrl trims slashes and spaces', () {
    expect(normaliseBaseUrl(' https://api.example.gr/api/ '), 'https://api.example.gr/api');
  });

  test('serverBaseUrlOf drops a trailing /api', () {
    expect(serverBaseUrlOf('https://api.example.gr/api'), 'https://api.example.gr');
    expect(serverBaseUrlOf('https://api.example.gr'), 'https://api.example.gr');
  });

  test('a JSON error body becomes its error message', () async {
    ApiClient.httpClient = MockClient((_) async => http.Response('{"error":"Pet not found"}', 404));
    await expectLater(
      ApiClient.get('/pets/x'),
      throwsA(isA<ApiException>()
          .having((e) => e.message, 'message', 'Pet not found')
          .having((e) => e.statusCode, 'statusCode', 404)),
    );
  });

  test('an HTML error page does not crash parsing', () async {
    ApiClient.httpClient = MockClient((_) async => http.Response('<html>Bad Gateway</html>', 502));
    await expectLater(
      ApiClient.get('/pets'),
      throwsA(isA<ApiException>().having((e) => e.message, 'message', 'Request failed (502)')),
    );
  });

  test('a JSON error body without an error field gets the generic message', () async {
    ApiClient.httpClient = MockClient((_) async => http.Response('["unexpected"]', 500));
    await expectLater(
      ApiClient.get('/pets'),
      throwsA(isA<ApiException>().having((e) => e.message, 'message', 'Request failed (500)')),
    );
  });

  test('an empty 204 body returns null', () async {
    ApiClient.httpClient = MockClient((_) async => http.Response('', 204));
    expect(await ApiClient.delete('/pets/x'), isNull);
  });

  test('a successful response that is not JSON throws ApiException', () async {
    ApiClient.httpClient = MockClient((_) async => http.Response('<html>login page</html>', 200));
    await expectLater(ApiClient.get('/pets'), throwsA(isA<ApiException>()));
  });

  test('a successful JSON response is decoded', () async {
    ApiClient.httpClient = MockClient((_) async => http.Response('[{"name":"Rex"}]', 200));
    expect(await ApiClient.get('/pets'), [
      {'name': 'Rex'}
    ]);
  });

  test('requests go to the configured address and carry the token', () async {
    FlutterSecureStorage.setMockInitialValues({'token': 'abc'});
    late http.Request seen;
    ApiClient.httpClient = MockClient((request) async {
      seen = request;
      return http.Response('{}', 200);
    });
    await ApiClient.get('/pets');
    expect(seen.url.toString(), '$apiBaseUrl/pets');
    expect(seen.headers['Authorization'], 'Bearer abc');
  });
}
