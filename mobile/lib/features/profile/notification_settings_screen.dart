import 'package:flutter/material.dart';
import 'package:petapp/l10n/app_localizations.dart';

import '../../core/api_client.dart';
import '../../core/api_errors.dart';

const switchableKinds = ['pet_shared', 'offer', 'lost_pet_nearby', 'own_pet_alert'];

TimeOfDay _time(dynamic value, TimeOfDay fallback) {
  final parts = (value is String ? value : '').split(':');
  final hour = parts.isNotEmpty ? int.tryParse(parts[0]) : null;
  final minute = parts.length > 1 ? int.tryParse(parts[1]) : null;
  return hour == null || minute == null ? fallback : TimeOfDay(hour: hour, minute: minute);
}

String timeBody(TimeOfDay time) => '${time.hour.toString().padLeft(2, '0')}:${time.minute.toString().padLeft(2, '0')}';

class NotificationSettings {
  final Map<String, bool> kinds;
  final TimeOfDay quietStart;
  final TimeOfDay quietEnd;

  const NotificationSettings({required this.kinds, required this.quietStart, required this.quietEnd});

  factory NotificationSettings.fromJson(Map<String, dynamic> json) => NotificationSettings(
        kinds: {
          for (final kind in switchableKinds) kind: (json['kinds'] as Map?)?[kind] != false,
        },
        quietStart: _time(json['quiet_start'], const TimeOfDay(hour: 22, minute: 0)),
        quietEnd: _time(json['quiet_end'], const TimeOfDay(hour: 8, minute: 0)),
      );
}

/// A switch for each kind of notification the server sends, and the quiet hours.
class NotificationSettingsScreen extends StatefulWidget {
  const NotificationSettingsScreen({super.key});

  @override
  State<NotificationSettingsScreen> createState() => _NotificationSettingsScreenState();
}

class _NotificationSettingsScreenState extends State<NotificationSettingsScreen> {
  NotificationSettings? _settings;
  Object? _error;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final data = await ApiClient.get('/notification-settings');
      if (mounted) setState(() => _settings = NotificationSettings.fromJson(data as Map<String, dynamic>));
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  /// Sends one change. The screen shows what the server answers, so a refused
  /// change leaves the switch where it was.
  Future<void> _change(Map<String, dynamic> body) async {
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _saving = true);
    try {
      final data = await ApiClient.put('/notification-settings', body);
      if (mounted) setState(() => _settings = NotificationSettings.fromJson(data as Map<String, dynamic>));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorText(l10n, e))));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  String _name(AppLocalizations l10n, String kind) {
    switch (kind) {
      case 'pet_shared':
        return l10n.notifPetShared;
      case 'offer':
        return l10n.notifOffer;
      case 'lost_pet_nearby':
        return l10n.notifLostNearby;
      default:
        return l10n.notifOwnPet;
    }
  }

  Future<void> _pick(String field, TimeOfDay current) async {
    final picked = await showTimePicker(context: context, initialTime: current);
    if (picked != null) await _change({field: timeBody(picked)});
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final settings = _settings;

    Widget body;
    if (settings == null) {
      body = _error == null
          ? const Center(child: CircularProgressIndicator())
          : Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(errorText(l10n, _error!))));
    } else {
      body = ListView(
        children: [
          if (_saving) const LinearProgressIndicator(),
          for (final kind in switchableKinds)
            SwitchListTile(
              title: Text(_name(l10n, kind)),
              value: settings.kinds[kind] ?? true,
              onChanged: _saving
                  ? null
                  : (on) => _change({
                        'kinds': {kind: on}
                      }),
            ),
          const Divider(),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
            child: Text(l10n.notifQuietHours, style: theme.textTheme.titleSmall),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Text(l10n.notifQuietHint, style: theme.textTheme.bodySmall),
          ),
          ListTile(
            title: Text(l10n.notifFrom),
            trailing: Text(settings.quietStart.format(context), style: theme.textTheme.titleMedium),
            enabled: !_saving,
            onTap: () => _pick('quiet_start', settings.quietStart),
          ),
          ListTile(
            title: Text(l10n.notifUntil),
            trailing: Text(settings.quietEnd.format(context), style: theme.textTheme.titleMedium),
            enabled: !_saving,
            onTap: () => _pick('quiet_end', settings.quietEnd),
          ),
        ],
      );
    }

    return Scaffold(appBar: AppBar(title: Text(l10n.notifSettings)), body: body);
  }
}
