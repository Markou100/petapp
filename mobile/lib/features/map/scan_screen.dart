import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:petapp/l10n/app_localizations.dart';

import '../../core/api_client.dart';
import '../../core/api_errors.dart';
import '../../core/location.dart';
import 'places_api.dart';

Widget _cameraScanner(void Function(String code) onCode) => MobileScanner(
      onDetect: (capture) {
        for (final barcode in capture.barcodes) {
          final value = barcode.rawValue;
          if (value != null && value.isNotEmpty) {
            onCode(value);
            return;
          }
        }
      },
    );

/// Scanning a door sticker: the first visit to a place earns points, and the app asks
/// once whether the place was as described.
class ScanScreen extends StatefulWidget {
  final Future<Place?> Function() locate;

  /// The camera view; replaced in tests. It calls back with whatever text it reads.
  final Widget Function(void Function(String code) onCode) scannerBuilder;

  const ScanScreen({super.key, this.locate = freshPhonePlace, this.scannerBuilder = _cameraScanner});

  @override
  State<ScanScreen> createState() => _ScanScreenState();
}

class _ScanScreenState extends State<ScanScreen> {
  bool _working = false;
  CheckinResult? _result;
  String? _problem;
  bool _asked = false;

  /// Asked for as the screen opens, so it is usually known by the time a sticker is read.
  late Future<Place?> _place = widget.locate();

  /// The camera reports the same sticker many times a second; only the first counts.
  Future<void> _onCode(String scanned) async {
    // After a problem the camera keeps seeing the same sticker: nothing more happens until
    // the person asks to try again.
    if (_working || _result != null || _problem != null) return;
    final l10n = AppLocalizations.of(context);
    setState(() => _working = true);
    try {
      final code = stickerCode(scanned);
      if (code == null) {
        setState(() => _problem = l10n.scanNotSticker);
        return;
      }
      // If the first ask found nothing (permission just granted, say), ask once more.
      final at = await _place ?? await (_place = widget.locate());
      if (at == null) {
        if (mounted) setState(() => _problem = l10n.scanNeedLocation);
        return;
      }
      final result = await PlacesApi.checkIn(code, at);
      if (mounted) setState(() => _result = result);
    } catch (e) {
      if (!mounted) return;
      final unknown = e is ApiException && e.code == 'invalid_code';
      setState(() => _problem = unknown ? l10n.errStickerUnknown : errorText(l10n, e));
    } finally {
      if (mounted) setState(() => _working = false);
    }
  }

  Future<void> _answer(bool asDescribed) async {
    final result = _result!;
    setState(() => _asked = true);
    try {
      await PlacesApi.feedback(result.checkinId, asDescribed);
    } catch (_) {
      // The visit already counted; a lost answer is not worth an error.
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final result = _result;

    Widget body;
    if (result != null) {
      body = Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Icon(result.awarded ? Icons.celebration : Icons.check_circle_outline, size: 72, color: theme.colorScheme.primary),
            const SizedBox(height: 16),
            if (result.awarded)
              Text(l10n.scanAwarded(result.points), textAlign: TextAlign.center, style: theme.textTheme.displaySmall?.copyWith(fontWeight: FontWeight.bold)),
            Text(
              result.awarded ? l10n.scanWelcome(result.listingName) : l10n.scanAlready(result.listingName),
              textAlign: TextAlign.center,
              style: theme.textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
            Text(l10n.scanTotal(result.total), textAlign: TextAlign.center),
            if (result.askFeedback && !_asked) ...[
              const SizedBox(height: 32),
              Text(l10n.scanFeedback, textAlign: TextAlign.center, style: theme.textTheme.titleMedium),
              const SizedBox(height: 12),
              Row(children: [
                Expanded(child: OutlinedButton(onPressed: () => _answer(false), child: Text(l10n.no))),
                const SizedBox(width: 12),
                Expanded(child: FilledButton(onPressed: () => _answer(true), child: Text(l10n.yes))),
              ]),
            ],
            const SizedBox(height: 32),
            TextButton(
              onPressed: () => setState(() {
                _result = null;
                _asked = false;
              }),
              child: Text(l10n.scanAgain),
            ),
          ],
        ),
      );
    } else {
      body = Column(
        children: [
          Padding(padding: const EdgeInsets.all(16), child: Text(l10n.scanHint, textAlign: TextAlign.center)),
          Expanded(child: widget.scannerBuilder(_onCode)),
          if (_working) const LinearProgressIndicator(),
          if (_problem != null)
            Container(
              width: double.infinity,
              color: theme.colorScheme.errorContainer,
              padding: const EdgeInsets.all(16),
              child: Column(children: [
                Text(_problem!, textAlign: TextAlign.center, style: TextStyle(color: theme.colorScheme.onErrorContainer)),
                TextButton(onPressed: () => setState(() => _problem = null), child: Text(l10n.retry)),
              ]),
            ),
        ],
      );
    }

    return Scaffold(appBar: AppBar(title: Text(l10n.scanTitle)), body: body);
  }
}
