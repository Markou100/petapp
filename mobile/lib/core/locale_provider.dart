import 'dart:ui' show PlatformDispatcher;

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

const _supported = ['el', 'en'];

/// Picks the app's language: a saved choice wins; otherwise an English phone
/// gets English and every other phone gets Greek.
Locale resolveLocale(String? saved, Locale device) {
  if (saved != null && _supported.contains(saved)) return Locale(saved);
  return device.languageCode == 'en' ? const Locale('en') : const Locale('el');
}

/// Holds the chosen language and remembers it on the phone.
class LocaleProvider extends ChangeNotifier {
  static const _storage = FlutterSecureStorage();
  static const _key = 'locale';

  final Locale _device;
  Locale _locale;

  LocaleProvider({Locale? device})
      : _device = device ?? PlatformDispatcher.instance.locale,
        _locale = resolveLocale(null, device ?? PlatformDispatcher.instance.locale);

  Locale get locale => _locale;

  Future<void> load() async {
    try {
      final saved = await _storage.read(key: _key);
      _locale = resolveLocale(saved, _device);
    } catch (_) {
      // The phone's secure storage is unavailable; keep the phone's own language.
    }
    notifyListeners();
  }

  Future<void> setLocale(Locale locale) async {
    if (!_supported.contains(locale.languageCode)) return;
    _locale = Locale(locale.languageCode);
    notifyListeners();
    try {
      await _storage.write(key: _key, value: _locale.languageCode);
    } catch (_) {
      // The choice applies now but cannot be remembered on this phone.
    }
  }
}
