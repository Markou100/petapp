import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:provider/provider.dart';

import '../../core/api_errors.dart';
import 'auth_provider.dart';
import 'register_screen.dart' show minPasswordLength;

/// Where the owner types the emailed code and chooses a new password.
class ResetPasswordScreen extends StatefulWidget {
  final String email;

  /// The id the server gave for this reset request.
  final String resetId;

  const ResetPasswordScreen({super.key, required this.email, required this.resetId});

  @override
  State<ResetPasswordScreen> createState() => _ResetPasswordScreenState();
}

class _ResetPasswordScreenState extends State<ResetPasswordScreen> {
  final _formKey = GlobalKey<FormState>();
  final _codeController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmController = TextEditingController();
  bool _isLoading = false;
  String? _error;

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;

    final l10n = AppLocalizations.of(context);
    final auth = context.read<AuthProvider>();
    final navigator = Navigator.of(context);

    setState(() {
      _isLoading = true;
      _error = null;
    });

    try {
      await auth.resetPassword(widget.resetId, _codeController.text.trim(), _passwordController.text);
      // Signed in now; leave the sign-in screens behind.
      if (mounted) navigator.popUntil((route) => route.isFirst);
    } catch (e) {
      if (mounted) setState(() => _error = errorText(l10n, e));
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(l10n.resetPassword)),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Form(
          key: _formKey,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(l10n.resetCodeSent),
              const SizedBox(height: 8),
              Text(widget.email, style: const TextStyle(fontWeight: FontWeight.w600)),
              const SizedBox(height: 24),
              TextFormField(
                controller: _codeController,
                decoration: InputDecoration(labelText: l10n.resetCode),
                keyboardType: TextInputType.number,
                inputFormatters: [
                  FilteringTextInputFormatter.digitsOnly,
                  LengthLimitingTextInputFormatter(6),
                ],
                validator: (v) => v!.trim().length != 6 ? l10n.fieldRequired : null,
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _passwordController,
                decoration: InputDecoration(labelText: l10n.newPassword, helperText: l10n.passwordMinLength),
                obscureText: true,
                validator: (v) => v!.length < minPasswordLength ? l10n.passwordMinLength : null,
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _confirmController,
                decoration: InputDecoration(labelText: l10n.confirmPassword),
                obscureText: true,
                validator: (v) => v != _passwordController.text ? l10n.passwordsDoNotMatch : null,
              ),
              if (_error != null) ...[
                const SizedBox(height: 16),
                Text(_error!, style: const TextStyle(color: Colors.red)),
              ],
              const SizedBox(height: 24),
              FilledButton(
                onPressed: _isLoading ? null : _submit,
                child: _isLoading
                    ? const SizedBox(
                        height: 20,
                        width: 20,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : Text(l10n.setNewPassword),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  void dispose() {
    _codeController.dispose();
    _passwordController.dispose();
    _confirmController.dispose();
    super.dispose();
  }
}
