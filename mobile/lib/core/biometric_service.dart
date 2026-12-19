import 'package:flutter/services.dart';
import 'package:local_auth/local_auth.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class BiometricService {
  static final _auth = LocalAuthentication();
  static const _storage = FlutterSecureStorage();
  static const _biometricEnabledKey = 'biometric_enabled';

  static Future<bool> isAvailable() async {
    try {
      final canCheck = await _auth.canCheckBiometrics;
      final isSupported = await _auth.isDeviceSupported();
      if (!canCheck || !isSupported) return false;

      // Check if any biometrics are actually enrolled
      final availableBiometrics = await _auth.getAvailableBiometrics();
      return availableBiometrics.isNotEmpty;
    } on PlatformException {
      return false;
    }
  }

  static Future<bool> isEnabled() async {
    final value = await _storage.read(key: _biometricEnabledKey);
    return value == 'true';
  }

  static Future<void> setEnabled(bool enabled) async {
    await _storage.write(key: _biometricEnabledKey, value: enabled.toString());
  }

  static Future<bool> authenticate({String reason = 'Unlock PetApp'}) async {
    try {
      return await _auth.authenticate(
        localizedReason: reason,
        options: const AuthenticationOptions(
          stickyAuth: true,
          biometricOnly: true,
        ),
      );
    } on PlatformException {
      return false;
    }
  }
}

/// How long the app may sit in the background before it asks to be unlocked again.
const lockAfter = Duration(minutes: 5);

/// Whether to ask for a fingerprint or face before showing the app.
/// [backgroundedAt] is null when the app has just been opened.
bool shouldLock({
  required bool enabled,
  required bool available,
  required DateTime? backgroundedAt,
  required DateTime now,
}) {
  if (!enabled || !available) return false;
  if (backgroundedAt == null) return true;
  return now.difference(backgroundedAt) >= lockAfter;
}
