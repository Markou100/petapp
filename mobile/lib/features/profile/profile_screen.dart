import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../auth/auth_provider.dart';
import 'notification_settings_screen.dart';
import 'settings_screen.dart';
import 'package:petapp/l10n/app_localizations.dart';
import '../pets/pets_screen.dart';
import '../pets/join_pet_screen.dart';

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();

    return Scaffold(
      appBar: AppBar(
        title: Text(AppLocalizations.of(context).navProfile),
        actions: [
          IconButton(
            icon: const Icon(Icons.settings),
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const SettingsScreen()),
            ),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          const CircleAvatar(
            radius: 50,
            child: Icon(Icons.person, size: 50),
          ),
          const SizedBox(height: 16),
          Text(
            auth.user?['name'] ?? 'User',
            style: Theme.of(context).textTheme.headlineSmall,
            textAlign: TextAlign.center,
          ),
          Text(
            auth.user?['email'] ?? '',
            style: Theme.of(context).textTheme.bodyMedium,
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 32),
          ListTile(
            leading: const Icon(Icons.pets),
            title: Text(AppLocalizations.of(context).myPets),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const PetsScreen()),
            ),
          ),
          ListTile(
            leading: const Icon(Icons.group_add_outlined),
            title: Text(AppLocalizations.of(context).joinPet),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const JoinPetScreen()),
            ),
          ),
          ListTile(
            leading: const Icon(Icons.notifications_outlined),
            title: Text(AppLocalizations.of(context).notifSettings),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const NotificationSettingsScreen()),
            ),
          ),
          const Divider(),
          const _SignOutTile(),
        ],
      ),
    );
  }
}

/// Signing out tells the server first, which can take a moment: the row shows it is
/// working and cannot be pressed twice.
class _SignOutTile extends StatefulWidget {
  const _SignOutTile();

  @override
  State<_SignOutTile> createState() => _SignOutTileState();
}

class _SignOutTileState extends State<_SignOutTile> {
  bool _busy = false;

  @override
  Widget build(BuildContext context) {
    final colour = Theme.of(context).colorScheme.error;
    return ListTile(
      leading: _busy ? const SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 2)) : Icon(Icons.logout, color: colour),
      title: Text(AppLocalizations.of(context).signOut, style: TextStyle(color: colour)),
      enabled: !_busy,
      onTap: () async {
        setState(() => _busy = true);
        await context.read<AuthProvider>().logout();
        if (mounted) setState(() => _busy = false);
      },
    );
  }
}
