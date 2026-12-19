import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:petapp/l10n/app_localizations.dart';

import '../../core/api_errors.dart';
import '../../core/navigation.dart';
import 'sharing_api.dart';

class _CodeFormatter extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final text = formatInviteCode(newValue.text);
    return TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length));
  }
}

/// Where someone types the invitation code they were given.
class JoinPetScreen extends StatefulWidget {
  const JoinPetScreen({super.key});

  @override
  State<JoinPetScreen> createState() => _JoinPetScreenState();
}

class _JoinPetScreenState extends State<JoinPetScreen> {
  final _controller = TextEditingController();
  bool _isLoading = false;
  String? _error;

  Future<void> _join() async {
    final l10n = AppLocalizations.of(context);
    if (_controller.text.trim().isEmpty) return;

    setState(() {
      _isLoading = true;
      _error = null;
    });
    try {
      final petId = await SharingApi.join(_controller.text);
      if (mounted) popIfCurrent(context, petId);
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
      appBar: AppBar(title: Text(l10n.joinPet)),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(l10n.joinPetHint),
            const SizedBox(height: 24),
            TextField(
              controller: _controller,
              autocorrect: false,
              textCapitalization: TextCapitalization.characters,
              inputFormatters: [_CodeFormatter()],
              style: Theme.of(context).textTheme.headlineSmall?.copyWith(letterSpacing: 2),
              textAlign: TextAlign.center,
              decoration: InputDecoration(labelText: l10n.inviteCodeTitle, hintText: 'XXXX-XXXX-XXXX'),
              onSubmitted: (_) => _join(),
            ),
            if (_error != null) ...[
              const SizedBox(height: 16),
              Text(_error!, style: const TextStyle(color: Colors.red)),
            ],
            const SizedBox(height: 24),
            FilledButton(
              onPressed: _isLoading ? null : _join,
              child: _isLoading
                  ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2))
                  : Text(l10n.join),
            ),
          ],
        ),
      ),
    );
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }
}
