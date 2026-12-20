import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api_errors.dart';
import 'qr_api.dart';

/// The pet's permanent collar code, the phone number shown with it, and what finders reported.
class CollarCodeScreen extends StatefulWidget {
  final String petId;
  final String petName;
  final bool isOwner;

  const CollarCodeScreen({super.key, required this.petId, required this.petName, required this.isOwner});

  @override
  State<CollarCodeScreen> createState() => _CollarCodeScreenState();
}

class _CollarCodeScreenState extends State<CollarCodeScreen> {
  CollarCode? _code;
  List<FoundReport> _reports = const [];
  bool _busy = false;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final code = await QrApi.collarCode(widget.petId);
      final reports = await QrApi.foundReports(widget.petId);
      if (mounted) {
        setState(() {
          _code = code;
          _reports = reports;
          _error = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  Future<void> _change(Future<CollarCode> Function() action) async {
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    try {
      final code = await action();
      if (mounted) setState(() => _code = code);
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorText(l10n, e))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _replace() async {
    final l10n = AppLocalizations.of(context);
    final sure = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.collarReplace),
        content: Text(l10n.collarReplaceConfirm),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(l10n.cancel)),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(l10n.collarReplaceDo)),
        ],
      ),
    );
    if (sure == true) await _change(() => QrApi.replaceCollarCode(widget.petId));
  }

  Future<void> _togglePhone(bool show) async {
    if (!show) return _change(() => QrApi.setCollarPhone(widget.petId, null));

    final l10n = AppLocalizations.of(context);
    final controller = TextEditingController();
    final phone = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.collarPhoneTitle),
        content: TextField(controller: controller, keyboardType: TextInputType.phone, autofocus: true),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: Text(l10n.cancel)),
          FilledButton(onPressed: () => Navigator.pop(context, controller.text.trim()), child: Text(l10n.save)),
        ],
      ),
    );
    if (phone != null && phone.isNotEmpty) await _change(() => QrApi.setCollarPhone(widget.petId, phone));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final code = _code;
    final when = DateFormat.MMMd(Localizations.localeOf(context).languageCode).add_Hm();

    Widget body;
    if (code == null) {
      body = _error == null
          ? const Center(child: CircularProgressIndicator())
          : Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  Text(errorText(l10n, _error!), textAlign: TextAlign.center),
                  const SizedBox(height: 12),
                  OutlinedButton(onPressed: _load, child: Text(l10n.retry)),
                ]),
              ),
            );
    } else {
      body = SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.symmetric(vertical: 20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: Text(l10n.collarExplain(widget.petName)),
            ),
            const SizedBox(height: 16),
            Center(
              child: Container(
                color: Colors.white,
                padding: const EdgeInsets.all(12),
                child: QrImageView(data: code.url, size: 240),
              ),
            ),
            const SizedBox(height: 8),
            Center(child: SelectableText(code.code, style: theme.textTheme.titleLarge?.copyWith(letterSpacing: 3))),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
              child: OutlinedButton.icon(
                onPressed: () => SharePlus.instance.share(ShareParams(text: code.url)),
                icon: const Icon(Icons.share),
                label: Text(l10n.vetCodeShare),
              ),
            ),
            if (widget.isOwner) ...[
              SwitchListTile(
                title: Text(l10n.collarShowPhone),
                subtitle: Text(code.phone ?? l10n.collarPhoneOff),
                value: code.phone != null,
                onChanged: _busy ? null : _togglePhone,
              ),
              ListTile(
                leading: const Icon(Icons.autorenew),
                title: Text(l10n.collarReplace),
                enabled: !_busy,
                onTap: _replace,
              ),
            ],
            const Divider(),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 4),
              child: Text(l10n.foundReports, style: theme.textTheme.titleSmall),
            ),
            if (_reports.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
                child: Text(l10n.foundReportsNone, style: theme.textTheme.bodySmall),
              ),
            for (final report in _reports)
              ListTile(
                leading: const Icon(Icons.pets),
                title: Text(report.message ?? l10n.foundNoMessage),
                subtitle: Text([
                  if (report.createdAt != null) when.format(report.createdAt!.toLocal()),
                  if (report.contact != null) l10n.foundContact(report.contact!),
                ].join('\n')),
                isThreeLine: report.contact != null,
                trailing: report.lat == null || report.lng == null
                    ? null
                    : IconButton(
                        icon: const Icon(Icons.map_outlined),
                        tooltip: l10n.foundOpenMap,
                        onPressed: () => launchUrl(
                          Uri.parse('https://www.google.com/maps/search/?api=1&query=${report.lat},${report.lng}'),
                          mode: LaunchMode.externalApplication,
                        ),
                      ),
              ),
          ],
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(title: Text('${l10n.collarCode} · ${widget.petName}')),
      body: RefreshIndicator(onRefresh: _load, child: body),
    );
  }
}
