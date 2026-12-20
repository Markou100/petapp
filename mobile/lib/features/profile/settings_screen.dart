import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:petapp/l10n/app_localizations.dart';
import '../../core/locale_provider.dart';
import 'account_screen.dart';
import 'notification_settings_screen.dart';
import '../lost/nearby_lost_screen.dart';
import '../../core/biometric_service.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  bool _biometricAvailable = false;
  bool _biometricEnabled = false;
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _loadSettings();
  }

  Future<void> _loadSettings() async {
    final available = await BiometricService.isAvailable();
    final enabled = await BiometricService.isEnabled();
    if (!mounted) return;
    setState(() {
      _biometricAvailable = available;
      _biometricEnabled = enabled;
      _isLoading = false;
    });
  }

  Future<void> _toggleBiometric(bool value) async {
    // Turning the lock on or off both need the owner's fingerprint or face,
    // so someone holding an unlocked phone cannot quietly switch it off.
    final authenticated = await BiometricService.authenticate();
    if (!authenticated) return;
    await BiometricService.setEnabled(value);
    if (mounted) setState(() => _biometricEnabled = value);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(l10n.settings)),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              children: [
                if (_biometricAvailable)
                  SwitchListTile(
                    title: Text(l10n.biometricUnlock),
                    subtitle: Text(l10n.biometricUnlockHint),
                    value: _biometricEnabled,
                    onChanged: _toggleBiometric,
                  ),
                if (!_biometricAvailable)
                  ListTile(
                    title: Text(l10n.biometricUnlock),
                    subtitle: Text(l10n.biometricUnavailable),
                    enabled: false,
                  ),
                const Divider(),
                const LanguageSelector(),
                const Divider(),
                ListTile(
                  leading: const Icon(Icons.notifications_outlined),
                  title: Text(l10n.notifSettings),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => const NotificationSettingsScreen()),
                  ),
                ),
                ListTile(
                  leading: const Icon(Icons.volunteer_activism_outlined),
                  title: Text(l10n.helpTitle),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const NearbyLostScreen())),
                ),
                ListTile(
                  leading: const Icon(Icons.manage_accounts),
                  title: Text(l10n.account),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => const AccountScreen()),
                  ),
                ),
              ],
            ),
    );
  }
}

/// The rows that let the owner choose Greek or English.
class LanguageSelector extends StatelessWidget {
  const LanguageSelector({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final localeProvider = context.watch<LocaleProvider>();
    final current = localeProvider.locale.languageCode;

    Widget option(String code, String label) => ListTile(
          title: Text(label),
          trailing: current == code ? const Icon(Icons.check) : null,
          onTap: () => localeProvider.setLocale(Locale(code)),
        );

    return Column(
      children: [
        ListTile(
          title: Text(l10n.language, style: Theme.of(context).textTheme.titleSmall),
        ),
        option('el', l10n.languageGreek),
        option('en', l10n.languageEnglish),
      ],
    );
  }
}
