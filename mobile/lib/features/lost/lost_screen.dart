import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api_errors.dart';
import '../../core/location.dart';
import 'found_posts_screen.dart';
import 'lost_api.dart';

/// A pet's missing state: marking it missing, its sightings, and marking it found.
class LostScreen extends StatefulWidget {
  final String petId;
  final String petName;
  final bool isOwner;
  final Future<Place?> Function() locate;

  const LostScreen({super.key, required this.petId, required this.petName, required this.isOwner, this.locate = freshPhonePlace});

  @override
  State<LostScreen> createState() => _LostScreenState();
}

class _LostScreenState extends State<LostScreen> {
  final _description = TextEditingController();
  LostReport? _report;
  bool _loading = true;
  bool _busy = false;
  Object? _error;
  DateTime _lastSeen = DateTime.now();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _description.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final report = await LostApi.report(widget.petId);
      if (mounted) {
        setState(() {
          _report = report;
          _loading = false;
          _error = null;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e;
          _loading = false;
        });
      }
    }
  }

  Future<void> _run(Future<void> Function() action) async {
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    try {
      await action();
      await _load();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorText(l10n, e))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _markLost() async {
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    final at = await widget.locate();
    if (!mounted) return;
    setState(() => _busy = false);
    if (at == null) {
      messenger.showSnackBar(SnackBar(content: Text(l10n.lostNeedPlace)));
      return;
    }
    await _run(() => LostApi.markLost(widget.petId, lastSeenAt: _lastSeen, at: at, description: _description.text.trim()));
  }

  Future<void> _pickWhen() async {
    final now = DateTime.now();
    final day = await showDatePicker(context: context, initialDate: _lastSeen, firstDate: now.subtract(const Duration(days: 59)), lastDate: now);
    if (day == null || !mounted) return;
    final time = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(_lastSeen));
    if (time == null) return;
    final chosen = DateTime(day.year, day.month, day.day, time.hour, time.minute);
    setState(() => _lastSeen = chosen.isAfter(now) ? now : chosen);
  }

  Future<void> _markFound() async {
    final l10n = AppLocalizations.of(context);
    final sure = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.lostFound),
        content: Text(l10n.lostFoundConfirm(widget.petName)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(l10n.cancel)),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(l10n.lostFoundYes)),
        ],
      ),
    );
    if (sure == true) await _run(() => LostApi.markFound(widget.petId));
  }

  String _source(AppLocalizations l10n, String source) {
    switch (source) {
      case 'collar':
        return l10n.lostSourceCollar;
      case 'app':
        return l10n.lostSourceApp;
      default:
        return l10n.lostSourceLink;
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final when = DateFormat.MMMd(Localizations.localeOf(context).languageCode).add_Hm();
    final report = _report;

    List<Widget> children;
    if (_loading) {
      children = const [Padding(padding: EdgeInsets.all(48), child: Center(child: CircularProgressIndicator()))];
    } else if (_error != null) {
      children = [
        Padding(padding: const EdgeInsets.all(24), child: Text(errorText(l10n, _error!), textAlign: TextAlign.center)),
        Center(child: OutlinedButton(onPressed: _load, child: Text(l10n.retry))),
      ];
    } else if (report == null) {
      children = [
        Padding(padding: const EdgeInsets.all(20), child: Text(widget.isOwner ? l10n.lostExplain(widget.petName) : l10n.lostNotMissing(widget.petName))),
        if (widget.isOwner) ...[
          ListTile(
            leading: const Icon(Icons.schedule),
            title: Text(l10n.lostWhen),
            subtitle: Text(when.format(_lastSeen)),
            trailing: const Icon(Icons.edit_outlined),
            onTap: _busy ? null : _pickWhen,
          ),
          ListTile(leading: const Icon(Icons.place_outlined), title: Text(l10n.lostWhere)),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20),
            child: TextField(controller: _description, maxLength: 1000, maxLines: 3, decoration: InputDecoration(labelText: l10n.lostDescription)),
          ),
          Padding(
            padding: const EdgeInsets.all(20),
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: theme.colorScheme.secondaryContainer, borderRadius: BorderRadius.circular(8)),
              child: Text(l10n.lostGov),
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20),
            child: FilledButton(
              onPressed: _busy ? null : _markLost,
              style: FilledButton.styleFrom(backgroundColor: theme.colorScheme.error),
              child: Text(l10n.lostMark),
            ),
          ),
        ],
      ];
    } else {
      children = [
        Container(
          color: theme.colorScheme.errorContainer,
          padding: const EdgeInsets.all(16),
          child: Text(
            report.lastSeenAt == null ? l10n.lostTitle : l10n.lostMissingSince(when.format(report.lastSeenAt!.toLocal())),
            style: theme.textTheme.titleMedium?.copyWith(color: theme.colorScheme.onErrorContainer),
          ),
        ),
        if (report.description != null) Padding(padding: const EdgeInsets.fromLTRB(20, 12, 20, 0), child: Text(report.description!)),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
          child: Wrap(spacing: 8, runSpacing: 4, children: [
            OutlinedButton.icon(
              onPressed: () => SharePlus.instance.share(ShareParams(text: l10n.lostShareText(widget.petName, report.url))),
              icon: const Icon(Icons.share),
              label: Text(l10n.lostShare),
            ),
            OutlinedButton.icon(
              onPressed: () => launchUrl(Uri.parse(report.posterUrl), mode: LaunchMode.externalApplication),
              icon: const Icon(Icons.print_outlined),
              label: Text(l10n.lostPoster),
            ),
          ]),
        ),
        Padding(padding: const EdgeInsets.fromLTRB(20, 8, 20, 0), child: Text(l10n.lostGov, style: theme.textTheme.bodySmall)),
        if (report.lat != null && report.lng != null)
          ListTile(
            leading: const Icon(Icons.add_a_photo_outlined),
            title: Text(l10n.foundTitle),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => FoundPostsScreen(around: (lat: report.lat!, lng: report.lng!)))),
          ),
        const Divider(height: 32),
        Padding(padding: const EdgeInsets.symmetric(horizontal: 20), child: Text(l10n.lostSightings, style: theme.textTheme.titleSmall)),
        if (report.sightings.isEmpty) Padding(padding: const EdgeInsets.all(20), child: Text(l10n.lostNoSightings)),
        for (final sighting in report.sightings)
          ListTile(
            leading: const Icon(Icons.visibility_outlined),
            title: Text(sighting.message ?? l10n.lostNoMessage),
            subtitle: Text([
              [if (sighting.createdAt != null) when.format(sighting.createdAt!.toLocal()), _source(l10n, sighting.source)].join(' · '),
              if (sighting.contact != null) l10n.foundContact(sighting.contact!),
            ].join('\n')),
            isThreeLine: sighting.contact != null,
            trailing: sighting.hasPlace
                ? IconButton(
                    icon: const Icon(Icons.map_outlined),
                    tooltip: l10n.foundOpenMap,
                    onPressed: () => launchUrl(
                      Uri.parse('https://www.google.com/maps/search/?api=1&query=${sighting.lat},${sighting.lng}'),
                      mode: LaunchMode.externalApplication,
                    ),
                  )
                : null,
          ),
        if (widget.isOwner)
          Padding(
            padding: const EdgeInsets.all(20),
            child: FilledButton.icon(onPressed: _busy ? null : _markFound, icon: const Icon(Icons.home_outlined), label: Text(l10n.lostFound)),
          ),
      ];
    }

    return Scaffold(
      appBar: AppBar(title: Text('${l10n.lostTitle} · ${widget.petName}')),
      body: RefreshIndicator(
        onRefresh: _load,
        child: SingleChildScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.only(bottom: 24),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children),
        ),
      ),
    );
  }
}
