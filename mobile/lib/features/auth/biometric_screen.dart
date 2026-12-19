import 'package:flutter/material.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:provider/provider.dart';

import '../../core/biometric_service.dart';
import 'auth_provider.dart';

/// Shown in front of the app until the owner unlocks it with a fingerprint or face.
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
    WidgetsBinding.instance.addPostFrameCallback((_) => _authenticate());
  }

  Future<void> _authenticate() async {
    if (_isAuthenticating) return;
    final reason = AppLocalizations.of(context).unlockTitle;
    setState(() => _isAuthenticating = true);

    final success = await BiometricService.authenticate(reason: reason);
    if (!mounted) return;
    setState(() => _isAuthenticating = false);
    if (success) widget.onSuccess();
  }

  Future<void> _signOut() async {
    // Signing out is the way past a lock the owner cannot open; it needs the password to get back in.
    final auth = context.read<AuthProvider>();
    await auth.logout();
    widget.onSuccess();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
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
                Text(l10n.unlockTitle, style: Theme.of(context).textTheme.headlineSmall),
                const SizedBox(height: 16),
                Text(l10n.biometricUnlockHint, textAlign: TextAlign.center),
                const SizedBox(height: 32),
                if (_isAuthenticating)
                  const CircularProgressIndicator()
                else ...[
                  FilledButton.icon(
                    onPressed: _authenticate,
                    icon: const Icon(Icons.fingerprint),
                    label: Text(l10n.unlock),
                  ),
                  const SizedBox(height: 12),
                  TextButton(onPressed: _signOut, child: Text(l10n.signOut)),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
