import 'package:flutter/material.dart';
import '../../core/biometric_service.dart';

class BiometricScreen extends StatefulWidget {
  final VoidCallback onSuccess;

  const BiometricScreen({super.key, required this.onSuccess});

  @override
  State<BiometricScreen> createState() => _BiometricScreenState();
}

class _BiometricScreenState extends State<BiometricScreen> {
  bool _isAuthenticating = false;

  @override
  void initState() {
    super.initState();
    _authenticate();
  }

  Future<void> _authenticate() async {
    setState(() => _isAuthenticating = true);

    final success = await BiometricService.authenticate();
    if (success) {
      widget.onSuccess();
    }

    setState(() => _isAuthenticating = false);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const Icon(Icons.fingerprint, size: 80, color: Colors.teal),
                const SizedBox(height: 24),
                Text(
                  'Biometric Authentication',
                  style: Theme.of(context).textTheme.headlineSmall,
                ),
                const SizedBox(height: 16),
                const Text(
                  'Use Face ID or Touch ID to unlock',
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 32),
                if (_isAuthenticating)
                  const CircularProgressIndicator()
                else
                  FilledButton.icon(
                    onPressed: _authenticate,
                    icon: const Icon(Icons.fingerprint),
                    label: const Text('Authenticate'),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
