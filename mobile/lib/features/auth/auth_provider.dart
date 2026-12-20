import 'dart:convert';

import 'package:flutter/foundation.dart';
import '../../core/api_client.dart';

class AuthProvider extends ChangeNotifier {
  bool _isAuthenticated = false;
  bool _isLoading = true;
  Map<String, dynamic>? _user;

  bool get isAuthenticated => _isAuthenticated;
  bool get isLoading => _isLoading;
  Map<String, dynamic>? get user => _user;

  // Role-based navigation
  String get userRole => _user?['role'] ?? 'owner';
  bool get isOwner => userRole == 'owner';
  bool get isAdmin => userRole == 'admin';

  AuthProvider() {
    _checkAuth();
  }

  Future<void> _checkAuth() async {
    final token = await ApiClient.getToken();
    if (token != null) {
      try {
        _user = await ApiClient.get('/users/me');
        _isAuthenticated = true;
      } on ApiException catch (e) {
        if (e.statusCode == 401) {
          // The server no longer accepts this sign-in.
          await ApiClient.clearToken();
        } else {
          // A server problem is not a reason to sign the owner out.
          _isAuthenticated = true;
        }
      } catch (_) {
        // No connection: keep the sign-in and let the next request report it.
        _isAuthenticated = true;
      }
    }
    _isLoading = false;
    notifyListeners();
  }

  Future<void> login(String email, String password) async {
    final response = await ApiClient.post('/auth/login', {
      'email': email,
      'password': password,
    });
    await ApiClient.setToken(response['token']);
    _user = response['user'];
    _isAuthenticated = true;
    notifyListeners();
  }

  Future<void> _startSession(dynamic response) async {
    await ApiClient.setToken(response['token']);
    _user = response['user'];
    _isAuthenticated = true;
    notifyListeners();
  }

  Future<void> register(
    String email,
    String password, {
    required bool acceptedTerms,
    String? locale,
  }) async {
    final response = await ApiClient.post('/auth/register', {
      'email': email,
      'password': password,
      'accepted_terms': acceptedTerms,
      if (locale != null) 'locale': locale,
    });
    await _startSession(response);
  }

  Future<void> signInWithGoogle(String idToken, {bool acceptedTerms = false, String? locale}) =>
      _signInWithToken('/auth/google', 'id_token', idToken, acceptedTerms, locale);

  Future<void> signInWithApple(String identityToken, {bool acceptedTerms = false, String? locale}) =>
      _signInWithToken('/auth/apple', 'identity_token', identityToken, acceptedTerms, locale);

  Future<void> _signInWithToken(String path, String field, String token, bool acceptedTerms, String? locale) async {
    final response = await ApiClient.post(path, {
      field: token,
      'accepted_terms': acceptedTerms,
      if (locale != null) 'locale': locale,
    });
    await _startSession(response);
    // The profile says whether this account has a password, which the account screen needs.
    await refreshUser();
  }

  /// Asks for a reset code by email. Returns the id of this request, which the
  /// code must be sent back with.
  Future<String> requestPasswordReset(String email) async {
    final response = await ApiClient.post('/auth/forgot-password', {'email': email});
    return response['reset_id'] as String;
  }

  Future<void> resetPassword(String resetId, String code, String password) async {
    final response = await ApiClient.post('/auth/reset-password', {
      'reset_id': resetId,
      'code': code,
      'password': password,
    });
    await _startSession(response);
  }

  /// Deletes the account for good. Accounts with a password confirm with it;
  /// accounts created through Google or Apple confirm with their email.
  Future<void> deleteAccount({String? password, String? confirmEmail}) async {
    await ApiClient.delete('/users/me', {
      if (password != null) 'password': password,
      if (confirmEmail != null) 'confirm_email': confirmEmail,
    });
    await logout();
  }

  /// Everything the app holds about the owner, as JSON text.
  Future<String> exportAccount() async {
    final data = await ApiClient.get('/users/me/export');
    return const JsonEncoder.withIndent('  ').convert(data);
  }

  /// Run just before the session ends, while the server will still listen:
  /// used to tell it to stop sending notifications to this phone.
  static Future<void> Function()? beforeSignOut;

  Future<void> logout() async {
    try {
      await beforeSignOut?.call();
    } catch (_) {
      // Signing out must always work.
    }
    await ApiClient.clearToken();
    _user = null;
    _isAuthenticated = false;
    notifyListeners();
  }

  // Refresh user data from server
  Future<void> refreshUser() async {
    try {
      _user = await ApiClient.get('/users/me');
      notifyListeners();
    } catch (_) {
      // Keep what we have; the next screen that needs the profile asks again.
    }
  }
}
