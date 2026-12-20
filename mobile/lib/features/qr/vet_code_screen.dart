import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/api_errors.dart';
import 'qr_api.dart';

/// The owner makes a temporary code and shows it to the vet, who scans it.
class VetCodeScreen extends StatefulWidget {
  final String petId;
  final String petName;

  const VetCodeScreen({super.key, required this.petId, required this.petName});

  @override
  State<VetCodeScreen> createState() => _VetCodeScreenState();
}

class _VetCodeScreenState extends State<VetCodeScreen> {
  VetCode? _active;
  bool _loading = true;
  bool _busy = false;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final codes = await QrApi.vetCodes(widget.petId);
      final active = codes.where((c) => c.isActive);
      if (mounted) {
        setState(() {
          _active = active.isEmpty ? null : active.first;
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

  String _time(BuildContext context, DateTime at) =>
      DateFormat.MMMd(Localizations.localeOf(context).languageCode).add_Hm().format(at.toLocal());

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final code = _active;

    Widget body;
    if (_loading) {
      body = const Center(child: CircularProgressIndicator());
    } else if (_error != null) {
      body = Center(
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
        // Pulling down refreshes the "opened" line even when everything fits on screen.
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(l10n.vetCodeExplain, style: theme.textTheme.bodyMedium),
            const SizedBox(height: 20),
            if (code == null)
              FilledButton(
                onPressed: _busy ? null : () => _run(() => QrApi.createVetCode(widget.petId)),
                child: Text(l10n.vetCodeCreate),
              )
            else ...[
              Center(
                child: Container(
                  color: Colors.white,
                  padding: const EdgeInsets.all(12),
                  child: QrImageView(data: code.url!, size: 260),
                ),
              ),
              const SizedBox(height: 16),
              if (code.expiresAt != null)
                Text(l10n.vetCodeExpires(_time(context, code.expiresAt!)), textAlign: TextAlign.center, style: theme.textTheme.titleSmall),
              const SizedBox(height: 4),
              Text(
                code.openCount == 0 || code.lastOpenedAt == null
                    ? l10n.vetCodeNotOpened
                    : l10n.vetCodeOpened(code.openCount, _time(context, code.lastOpenedAt!)),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 20),
              OutlinedButton.icon(
                onPressed: _busy ? null : () => SharePlus.instance.share(ShareParams(text: code.url!)),
                icon: const Icon(Icons.share),
                label: Text(l10n.vetCodeShare),
              ),
              OutlinedButton(
                onPressed: _busy ? null : () => _run(() => QrApi.createVetCode(widget.petId)),
                child: Text(l10n.vetCodeNew),
              ),
              TextButton(
                onPressed: _busy ? null : () => _run(() => QrApi.cancelVetCode(code.id)),
                style: TextButton.styleFrom(foregroundColor: theme.colorScheme.error),
                child: Text(l10n.vetCodeCancel),
              ),
            ],
          ],
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(title: Text('${l10n.vetCode} · ${widget.petName}')),
      body: RefreshIndicator(onRefresh: _load, child: body),
    );
  }
}
