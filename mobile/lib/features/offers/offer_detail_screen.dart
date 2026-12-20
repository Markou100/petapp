import 'dart:async';

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api_errors.dart';
import 'offers_api.dart';

Future<void> _openOutside(Uri uri) => launchUrl(uri, mode: LaunchMode.externalApplication);

/// One offer: what it is, which shop, and how to get it.
class OfferDetailScreen extends StatefulWidget {
  final String offerId;

  /// Opens a link or a phone call; replaced in tests.
  final Future<void> Function(Uri uri) open;

  const OfferDetailScreen({super.key, required this.offerId, this.open = _openOutside});

  @override
  State<OfferDetailScreen> createState() => _OfferDetailScreenState();
}

class _OfferDetailScreenState extends State<OfferDetailScreen> {
  Offer? _offer;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final offer = await OffersApi.offer(widget.offerId);
      if (mounted) setState(() => _offer = offer);
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  Future<void> _order(Uri link) async {
    // Counted for the shop in the background; the link opens at once either way.
    unawaited(OffersApi.tap(widget.offerId).catchError((_) {}));
    await widget.open(link);
  }

  /// A calendar date from the server, written the way this language writes dates.
  String _day(BuildContext context, String date) {
    final parsed = DateTime.tryParse(date);
    return parsed == null ? date : DateFormat.MMMd(Localizations.localeOf(context).languageCode).format(parsed);
  }

  String _how(AppLocalizations l10n, String how) {
    switch (how) {
      case 'shipped':
        return l10n.offerHowShipped;
      case 'delivery':
        return l10n.offerHowDelivery;
      default:
        return l10n.offerHowInShop;
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final offer = _offer;

    if (offer == null) {
      return Scaffold(
        appBar: AppBar(),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: _error == null ? const CircularProgressIndicator() : Text(errorText(l10n, _error!), textAlign: TextAlign.center),
          ),
        ),
      );
    }

    final link = offer.orderLink;
    final phone = offer.contactPhone ?? offer.shop.phone;

    return Scaffold(
      appBar: AppBar(title: Text(offer.shop.name)),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(offer.discount, style: theme.textTheme.displaySmall?.copyWith(color: theme.colorScheme.primary, fontWeight: FontWeight.bold)),
            Text(offer.title, style: theme.textTheme.titleLarge),
            const SizedBox(height: 8),
            Text([offer.shop.name, if (offer.shop.address != null) offer.shop.address!, if (offer.shop.city != null) offer.shop.city!].join(', ')),
            Text('${_how(l10n, offer.how)} · ${l10n.offerUntil(_day(context, offer.endsOn))}', style: theme.textTheme.bodySmall),
            if (offer.forPets.isNotEmpty) Text(l10n.offerFor(offer.forPets.join(', ')), style: theme.textTheme.bodySmall),
            const SizedBox(height: 24),
            if (offer.how == 'in_shop' && offer.code != null) ...[
              Text(offer.codeUsed ? l10n.offerCodeUsed : l10n.offerShowCode, textAlign: TextAlign.center),
              const SizedBox(height: 8),
              Center(
                child: Text(
                  offer.code!,
                  style: theme.textTheme.displayMedium?.copyWith(
                    letterSpacing: 6,
                    fontWeight: FontWeight.bold,
                    decoration: offer.codeUsed ? TextDecoration.lineThrough : null,
                  ),
                ),
              ),
            ],
            if (offer.couponCode != null) ...[
              Text(l10n.offerCoupon, style: theme.textTheme.bodySmall, textAlign: TextAlign.center),
              Center(child: SelectableText(offer.couponCode!, style: theme.textTheme.headlineSmall?.copyWith(letterSpacing: 2))),
              const SizedBox(height: 12),
            ],
            if (offer.how != 'in_shop' && link != null)
              FilledButton.icon(onPressed: () => _order(link), icon: const Icon(Icons.open_in_new), label: Text(l10n.offerOrder)),
            if (phone != null)
              OutlinedButton.icon(
                onPressed: () => widget.open(Uri(scheme: 'tel', path: phone)),
                icon: const Icon(Icons.phone),
                label: Text(l10n.offerCall(phone)),
              ),
            const SizedBox(height: 24),
            Text(l10n.offerNoPayment, style: theme.textTheme.bodySmall, textAlign: TextAlign.center),
          ],
        ),
      ),
    );
  }
}
