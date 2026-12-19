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
  bool get isVet => userRole == 'vet';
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
      } catch (_) {
        await ApiClient.clearToken();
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

  Future<void> register(String email, String password) async {
    final response = await ApiClient.post('/auth/register', {
      'email': email,
      'password': password,
    });
    await ApiClient.setToken(response['token']);
    _user = response['user'];
    _isAuthenticated = true;
    notifyListeners();
  }

  // Vet registration with license and office info
  Future<void> registerVet({
    required String email,
    required String password,
    required String name,
    required String licenseNumber,
    String? clinicName,
    String? specialization,
    String? officeAddress,
    required String officeCity,
    required String officePostalCode,
    String? phone,
  }) async {
    final response = await ApiClient.post('/auth/register/vet', {
      'email': email,
      'password': password,
      'name': name,
      'license_number': licenseNumber,
      'clinic_name': clinicName,
      'specialization': specialization,
      'office_address': officeAddress,
      'office_city': officeCity,
      'office_postal_code': officePostalCode,
      'phone': phone,
    });
    await ApiClient.setToken(response['token']);
    _user = response['user'];
    _isAuthenticated = true;
    notifyListeners();
  }

  Future<void> logout() async {
    await ApiClient.clearToken();
    _user = null;
    _isAuthenticated = false;
    notifyListeners();
  }

  Future<void> forgotPassword(String email) async {
    await ApiClient.post('/auth/forgot-password', {'email': email});
  }

  // Refresh user data from server
  Future<void> refreshUser() async {
    try {
      _user = await ApiClient.get('/users/me');
      notifyListeners();
    } catch (e) {
      debugPrint('Error refreshing user: $e');
    }
  }
}
