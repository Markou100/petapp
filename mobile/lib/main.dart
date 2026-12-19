import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'features/auth/auth_provider.dart';
import 'features/auth/login_screen.dart';
import 'features/auth/biometric_screen.dart';
import 'features/dashboard/dashboard_screen.dart';
import 'features/vet_dashboard/vet_dashboard_screen.dart';
import 'core/biometric_service.dart';
import 'core/notification_service.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await NotificationService.init();
  runApp(const MyApp());
}

class MyApp extends StatelessWidget {
  const MyApp({super.key});

  @override
  Widget build(BuildContext context) {
    return ChangeNotifierProvider(
      create: (_) => AuthProvider(),
      child: MaterialApp(
        title: 'PetApp',
        theme: ThemeData(
          colorScheme: ColorScheme.fromSeed(seedColor: Colors.teal),
          useMaterial3: true,
        ),
        home: const AuthWrapper(),
      ),
    );
  }
}

class AuthWrapper extends StatefulWidget {
  const AuthWrapper({super.key});

  @override
  State<AuthWrapper> createState() => _AuthWrapperState();
}

class _AuthWrapperState extends State<AuthWrapper> {
  bool _biometricVerified = false;
  bool _checkingBiometric = true;

  @override
  void initState() {
    super.initState();
    _checkBiometric();
  }

  Future<void> _checkBiometric() async {
    // Biometric disabled for testing - skip directly to app
    setState(() {
      _biometricVerified = true;
      _checkingBiometric = false;
    });
  }

  void _onBiometricSuccess() {
    setState(() => _biometricVerified = true);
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

        if (!_biometricVerified) {
          return BiometricScreen(onSuccess: _onBiometricSuccess);
        }

        // Role-based navigation
        if (auth.isVet) {
          return const VetDashboardScreen();
        }

        return const DashboardScreen();
      },
    );
  }
}
