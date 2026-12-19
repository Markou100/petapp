import 'package:flutter/material.dart';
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
    setState(() {
      _biometricAvailable = available;
      _biometricEnabled = enabled;
      _isLoading = false;
    });
  }

  Future<void> _toggleBiometric(bool value) async {
    if (value) {
      final authenticated = await BiometricService.authenticate();
      if (!authenticated) return;
    }
    await BiometricService.setEnabled(value);
    setState(() => _biometricEnabled = value);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Settings')),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              children: [
                if (_biometricAvailable)
                  SwitchListTile(
                    title: const Text('Biometric Unlock'),
                    subtitle: const Text('Use Face ID or Touch ID to unlock the app'),
                    value: _biometricEnabled,
                    onChanged: _toggleBiometric,
                  ),
                if (!_biometricAvailable)
                  const ListTile(
                    title: Text('Biometric Unlock'),
                    subtitle: Text('Not available on this device'),
                    enabled: false,
                  ),
              ],
            ),
    );
  }
}
