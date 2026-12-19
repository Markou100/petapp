import 'dart:io';

import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/api_errors.dart';
import '../auth/auth_provider.dart';

/// Download my data, delete my account.
class AccountScreen extends StatefulWidget {
  const AccountScreen({super.key});

  @override
  State<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends State<AccountScreen> {
  bool _busy = false;

  void _showError(Object error) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(errorText(AppLocalizations.of(context), error))),
    );
  }

  Future<void> _download() async {
    final auth = context.read<AuthProvider>();
    setState(() => _busy = true);
    try {
      final text = await auth.exportAccount();
      final dir = await getTemporaryDirectory();
      final file = File('${dir.path}/petapp-export.json');
      await file.writeAsString(text);
      await SharePlus.instance.share(ShareParams(files: [XFile(file.path)]));
    } catch (e) {
      _showError(e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _delete() async {
    final auth = context.read<AuthProvider>();
    final navigator = Navigator.of(context);
    final hasPassword = auth.user?['has_password'] != false;

    final typed = await showDialog<String>(
      context: context,
      builder: (_) => _DeleteDialog(askPassword: hasPassword),
    );
    if (typed == null || typed.isEmpty) return;

    setState(() => _busy = true);
    try {
      await auth.deleteAccount(
        password: hasPassword ? typed : null,
        confirmEmail: hasPassword ? null : typed,
      );
      // Signed out now; the app shows the sign-in screen underneath.
      if (mounted) navigator.popUntil((route) => route.isFirst);
    } catch (e) {
      _showError(e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final danger = Theme.of(context).colorScheme.error;
    return Scaffold(
      appBar: AppBar(title: Text(l10n.account)),
      body: ListView(
        children: [
          if (_busy) const LinearProgressIndicator(),
          ListTile(
            leading: const Icon(Icons.download),
            title: Text(l10n.downloadMyData),
            subtitle: Text(l10n.downloadMyDataHint),
            enabled: !_busy,
            onTap: _download,
          ),
          const Divider(),
          ListTile(
            leading: Icon(Icons.delete_forever, color: danger),
            title: Text(l10n.deleteMyAccount, style: TextStyle(color: danger)),
            enabled: !_busy,
            onTap: _delete,
          ),
        ],
      ),
    );
  }
}

class _DeleteDialog extends StatefulWidget {
  final bool askPassword;

  const _DeleteDialog({required this.askPassword});

  @override
  State<_DeleteDialog> createState() => _DeleteDialogState();
}

class _DeleteDialogState extends State<_DeleteDialog> {
  final _controller = TextEditingController();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final danger = Theme.of(context).colorScheme.error;
    return AlertDialog(
      title: Text(l10n.deleteMyAccount),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(l10n.deleteAccountWarning),
          const SizedBox(height: 16),
          TextField(
            controller: _controller,
            obscureText: widget.askPassword,
            autocorrect: false,
            decoration: InputDecoration(
              labelText: widget.askPassword ? l10n.deleteAccountConfirmPassword : l10n.deleteAccountConfirmEmail,
            ),
          ),
        ],
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: Text(l10n.cancel)),
        TextButton(
          onPressed: () => Navigator.pop(context, _controller.text),
          child: Text(l10n.delete, style: TextStyle(color: danger)),
        ),
      ],
    );
  }
}
