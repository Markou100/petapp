import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/config.dart';

/// "I accept the privacy terms", with the words linking to the terms.
class TermsCheckbox extends StatelessWidget {
  final bool value;
  final ValueChanged<bool> onChanged;

  const TermsCheckbox({super.key, required this.value, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    return Row(
      children: [
        Checkbox(value: value, onChanged: (v) => onChanged(v ?? false)),
        Expanded(
          child: Text.rich(
            TextSpan(
              text: l10n.acceptTermsPrefix,
              children: [
                TextSpan(
                  text: l10n.privacyTerms,
                  style: TextStyle(
                    color: theme.colorScheme.primary,
                    decoration: TextDecoration.underline,
                  ),
                  recognizer: TapGestureRecognizer()
                    ..onTap = () => launchUrl(Uri.parse(privacyUrl), mode: LaunchMode.externalApplication),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
