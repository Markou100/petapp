import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:petapp/core/locale_provider.dart';
import 'package:petapp/features/auth/auth_provider.dart';
import 'package:petapp/features/auth/login_screen.dart';
import 'package:petapp/features/profile/settings_screen.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:provider/provider.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
  });

  test('saved choice wins over device language', () {
    expect(resolveLocale('en', const Locale('el')), const Locale('en'));
    expect(resolveLocale('el', const Locale('en')), const Locale('el'));
  });

  test('english device gets English, everything else gets Greek', () {
    expect(resolveLocale(null, const Locale('en', 'GB')), const Locale('en'));
    expect(resolveLocale(null, const Locale('el')), const Locale('el'));
    expect(resolveLocale(null, const Locale('de')), const Locale('el'));
  });

  test('an unknown saved value is ignored', () {
    expect(resolveLocale('xx', const Locale('en')), const Locale('en'));
    expect(resolveLocale('', const Locale('de')), const Locale('el'));
  });

  test('a chosen language is saved and loaded again', () async {
    final first = LocaleProvider(device: const Locale('el'));
    await first.load();
    expect(first.locale, const Locale('el'));
    await first.setLocale(const Locale('en'));

    final second = LocaleProvider(device: const Locale('el'));
    await second.load();
    expect(second.locale, const Locale('en'));
  });

  testWidgets('login screen shows Greek, then English after switching', (tester) async {
    final locale = LocaleProvider(device: const Locale('el'));
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider.value(value: locale),
          ChangeNotifierProvider(create: (_) => AuthProvider()),
        ],
        child: Consumer<LocaleProvider>(
          builder: (_, provider, __) => MaterialApp(
            locale: provider.locale,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: const LoginScreen(),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Σύνδεση'), findsWidgets);
    expect(find.text('Sign in'), findsNothing);

    await tester.runAsync(() => locale.setLocale(const Locale('en')));
    await tester.pumpAndSettle();
    expect(find.text('Sign in'), findsWidgets);
    expect(find.text('Σύνδεση'), findsNothing);
  });

  testWidgets('choosing English in settings changes the screen at once', (tester) async {
    final locale = LocaleProvider(device: const Locale('el'));
    await tester.pumpWidget(
      ChangeNotifierProvider.value(
        value: locale,
        child: Consumer<LocaleProvider>(
          builder: (_, provider, __) => MaterialApp(
            locale: provider.locale,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: const Scaffold(body: LanguageSelector()),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Γλώσσα'), findsOneWidget);

    await tester.tap(find.text('English'));
    await tester.pumpAndSettle();
    expect(find.text('Language'), findsOneWidget);
    expect(find.text('Γλώσσα'), findsNothing);
    expect(locale.locale, const Locale('en'));
  });

  test('both languages define the same keys', () {
    Set<String> keys(String file) => (jsonDecode(File(file).readAsStringSync()) as Map<String, dynamic>)
        .keys
        .where((k) => !k.startsWith('@'))
        .toSet();
    expect(keys('lib/l10n/app_el.arb'), keys('lib/l10n/app_en.arb'));
  });
}
