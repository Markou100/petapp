import 'package:flutter/material.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api_errors.dart';
import '../../core/location.dart';
import 'found_posts_screen.dart';
import 'lost_api.dart';

/// The switch for helping to find lost pets nearby, and the pets missing near the helper.
class NearbyLostScreen extends StatefulWidget {
  final Future<Place?> Function() locate;

  const NearbyLostScreen({super.key, this.locate = phonePlace});

  @override
  State<NearbyLostScreen> createState() => _NearbyLostScreenState();
}

class _NearbyLostScreenState extends State<NearbyLostScreen> {
  bool? _enabled;
  List<NearbyLost> _nearby = const [];
  Object? _error;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final enabled = await LostApi.helpEnabled();
      final nearby = enabled ? await LostApi.nearby() : const <NearbyLost>[];
      if (mounted) {
        setState(() {
          _enabled = enabled;
          _nearby = nearby;
          _error = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  Future<void> _toggle(bool on) async {
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    try {
      if (on) {
        // Near is measured from where the person is when they switch it on.
        final at = await widget.locate();
        if (at == null) {
          messenger.showSnackBar(SnackBar(content: Text(l10n.helpNeedPlace)));
          return;
        }
        await LostApi.setHelp(true, at: at);
      } else {
        await LostApi.setHelp(false);
      }
      await _load();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorText(l10n, e))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _sawIt(NearbyLost pet) async {
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    final controller = TextEditingController();
    var sendPlace = true;
    final send = await showDialog<bool>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialog) => AlertDialog(
          title: Text('${l10n.helpSawIt}: ${pet.petName}'),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(controller: controller, maxLength: 1000, maxLines: 3, autofocus: true, decoration: InputDecoration(hintText: l10n.helpSawHint)),
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              value: sendPlace,
              onChanged: (value) => setDialog(() => sendPlace = value ?? false),
              title: Text(l10n.helpSendPlace),
            ),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.pop(context, false), child: Text(l10n.cancel)),
            FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(l10n.placeReportSend)),
          ],
        ),
      ),
    );
    if (send != true) return;
    try {
      final at = sendPlace ? await widget.locate() : null;
      // A sighting has to say something or show somewhere.
      if (controller.text.trim().isEmpty && at == null) {
        messenger.showSnackBar(SnackBar(content: Text(l10n.helpSawHint)));
        return;
      }
      await LostApi.sendSighting(pet.id, message: controller.text.trim(), at: at);
      messenger.showSnackBar(SnackBar(content: Text(l10n.helpThanks)));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorText(l10n, e))));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final enabled = _enabled;

    return Scaffold(
      appBar: AppBar(title: Text(l10n.helpTitle)),
      body: enabled == null
          ? Center(child: _error == null ? const CircularProgressIndicator() : Padding(padding: const EdgeInsets.all(24), child: Text(errorText(l10n, _error!))))
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                children: [
                  SwitchListTile(
                    title: Text(l10n.helpSwitch),
                    subtitle: Text(l10n.helpSwitchHint),
                    value: enabled,
                    onChanged: _busy ? null : _toggle,
                  ),
                  ListTile(
                    leading: const Icon(Icons.add_a_photo_outlined),
                    title: Text(l10n.foundTitle),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const FoundPostsScreen())),
                  ),
                  const Divider(),
                  if (enabled && _nearby.isEmpty) Padding(padding: const EdgeInsets.all(24), child: Text(l10n.helpNone, textAlign: TextAlign.center)),
                  for (final pet in _nearby)
                    Card(
                      margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(pet.petName, style: Theme.of(context).textTheme.titleMedium),
                          Text(l10n.helpAway(pet.distanceKm < 1 ? '<1' : pet.distanceKm.round().toString())),
                          if (pet.description != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(pet.description!)),
                          const SizedBox(height: 8),
                          Wrap(spacing: 8, children: [
                            FilledButton(onPressed: () => _sawIt(pet), child: Text(l10n.helpSawIt)),
                            OutlinedButton(
                              onPressed: () => launchUrl(Uri.parse(pet.url), mode: LaunchMode.externalApplication),
                              child: Text(l10n.lostTitle),
                            ),
                          ]),
                        ]),
                      ),
                    ),
                ],
              ),
            ),
    );
  }
}
