import 'dart:convert';
import 'dart:io';
import 'package:http/http.dart' as http;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'config.dart';

/// A request the server refused or answered in a way the app cannot read.
class ApiException implements Exception {
  final int statusCode;
  final String message;

  /// The server's stable name for the problem, when it sent one.
  final String? code;

  const ApiException(this.statusCode, this.message, {this.code});

  @override
  String toString() => message;
}

class ApiClient {
  static const _storage = FlutterSecureStorage();

  /// Replaced in tests.
  static http.Client httpClient = http.Client();

  /// How long a request may take before the app gives up on it. A connection that
  /// stalls must not leave a screen waiting for ever.
  static Duration requestTimeout = const Duration(seconds: 15);
  static Duration uploadTimeout = const Duration(seconds: 60);

  /// The sign-in as last read or set, for places that cannot wait for storage (showing a
  /// picture in the first frame). Requests still read storage, which is the truth.
  static String? get tokenNow => _tokenNow;
  static String? _tokenNow;

  static Future<String?> getToken() async => _tokenNow = await _storage.read(key: 'token');

  static Future<void> setToken(String token) async {
    _tokenNow = token;
    await _storage.write(key: 'token', value: token);
  }

  static Future<void> clearToken() async {
    _tokenNow = null;
    await _storage.delete(key: 'token');
  }

  static Future<Map<String, String>> _headers() async {
    final token = await getToken();
    return {
      'Content-Type': 'application/json',
      if (token != null) 'Authorization': 'Bearer $token',
    };
  }

  static Future<dynamic> get(String path) async {
    final response = await httpClient.get(
      Uri.parse('$apiBaseUrl$path'),
      headers: await _headers(),
    ).timeout(requestTimeout);
    return handleResponse(response);
  }

  static Future<dynamic> post(String path, Map<String, dynamic> body) async {
    final response = await httpClient.post(
      Uri.parse('$apiBaseUrl$path'),
      headers: await _headers(),
      body: jsonEncode(body),
    ).timeout(requestTimeout);
    return handleResponse(response);
  }

  static Future<dynamic> put(String path, Map<String, dynamic> body) async {
    final response = await httpClient.put(
      Uri.parse('$apiBaseUrl$path'),
      headers: await _headers(),
      body: jsonEncode(body),
    ).timeout(requestTimeout);
    return handleResponse(response);
  }

  static Future<dynamic> delete(String path, [Map<String, dynamic>? body]) async {
    final response = await httpClient.delete(
      Uri.parse('$apiBaseUrl$path'),
      headers: await _headers(),
      body: body == null ? null : jsonEncode(body),
    ).timeout(requestTimeout);
    return handleResponse(response);
  }

  /// Turns a response into its decoded body, or throws [ApiException].
  static dynamic handleResponse(http.Response response) {
    final status = response.statusCode;
    final ok = status >= 200 && status < 300;

    if (ok && response.body.isEmpty) return null;

    dynamic decoded;
    var isJson = true;
    try {
      decoded = jsonDecode(response.body);
    } on FormatException {
      isJson = false;
    }

    if (ok) {
      if (!isJson) throw ApiException(status, 'Request failed ($status)');
      return decoded;
    }

    if (isJson && decoded is Map && decoded['error'] is String) {
      final code = decoded['code'];
      throw ApiException(status, decoded['error'] as String, code: code is String ? code : null);
    }
    throw ApiException(status, 'Request failed ($status)');
  }

  static Future<Map<String, dynamic>> uploadFile(
    String path,
    File file,
    String fieldName,
  ) async {
    final token = await getToken();
    final request = http.MultipartRequest('POST', Uri.parse('$apiBaseUrl$path'));

    if (token != null) {
      request.headers['Authorization'] = 'Bearer $token';
    }

    request.files.add(await http.MultipartFile.fromPath(fieldName, file.path));

    final streamedResponse = await httpClient.send(request).timeout(uploadTimeout);
    final response = await http.Response.fromStream(streamedResponse).timeout(uploadTimeout);

    return handleResponse(response) as Map<String, dynamic>;
  }

  /// Fetches a private file's bytes with the owner's session.
  static Future<List<int>> download(String path) async {
    final token = await getToken();
    final response = await httpClient.get(
      Uri.parse(getImageUrl(path)),
      headers: {if (token != null) 'Authorization': 'Bearer $token'},
    ).timeout(uploadTimeout);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(response.statusCode, 'Request failed (${response.statusCode})');
    }
    return response.bodyBytes;
  }

  /// Full address of an image the server stored under a relative path.
  static String getImageUrl(String path) {
    if (path.startsWith('http')) return path;
    return '$serverBaseUrl$path';
  }
}
