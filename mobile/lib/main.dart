import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'features/auth/auth_provider.dart';
import 'features/auth/login_screen.dart';
import 'features/auth/biometric_screen.dart';
import 'features/dashboard/dashboard_screen.dart';
import 'core/biometric_service.dart';
import 'core/notification_service.dart';
import 'core/locale_provider.dart';
import 'package:petapp/l10n/app_localizations.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await NotificationService.init();
  final localeProvider = LocaleProvider();
  await localeProvider.load();
  runApp(MyApp(localeProvider: localeProvider));
}

class MyApp extends StatelessWidget {
  final LocaleProvider localeProvider;

  const MyApp({super.key, required this.localeProvider});

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider(create: (_) => AuthProvider()),
        ChangeNotifierProvider.value(value: localeProvider),
      ],
      child: Consumer<LocaleProvider>(
        builder: (context, locale, _) => MaterialApp(
          onGenerateTitle: (context) => AppLocalizations.of(context).appTitle,
          locale: locale.locale,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          theme: ThemeData(
            colorScheme: ColorScheme.fromSeed(seedColor: Colors.teal),
            useMaterial3: true,
          ),
          home: const AuthWrapper(),
        ),
      ),
    );
  }
}

class AuthWrapper extends StatefulWidget {
  const AuthWrapper({super.key});

  @override
  State<AuthWrapper> createState() => _AuthWrapperState();
}

class _AuthWrapperState extends State<AuthWrapper> with WidgetsBindingObserver {
  bool _locked = false;
  bool _checkingBiometric = true;
  DateTime? _backgroundedAt;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _decideLock(backgroundedAt: null);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused) {
      _backgroundedAt = DateTime.now();
    } else if (state == AppLifecycleState.resumed && _backgroundedAt != null) {
      final since = _backgroundedAt;
      _backgroundedAt = null;
      if (!_locked) _decideLock(backgroundedAt: since);
    }
  }

  Future<void> _decideLock({required DateTime? backgroundedAt}) async {
    var enabled = false;
    var available = false;
    try {
      enabled = await BiometricService.isEnabled();
      available = enabled && await BiometricService.isAvailable();
    } catch (_) {
      // If the phone cannot tell us, do not lock the owner out.
    }
    if (!mounted) return;
    setState(() {
      _locked = _locked ||
          shouldLock(enabled: enabled, available: available, backgroundedAt: backgroundedAt, now: DateTime.now());
      _checkingBiometric = false;
    });
  }

  void _onBiometricSuccess() {
    setState(() => _locked = false);
  }

  @override
  Widget build(BuildContext context) {
    return Consumer<AuthProvider>(
      builder: (context, auth, _) {
        if (auth.isLoading || _checkingBiometric) {
          return const Scaffold(
            body: Center(child: CircularProgressIndicator()),
          );
        }

        if (!auth.isAuthenticated) {
          return const LoginScreen();
        }

        if (_locked) {
          return BiometricScreen(onSuccess: _onBiometricSuccess);
        }

        return const DashboardScreen();
      },
    );
  }
}
