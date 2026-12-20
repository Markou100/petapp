import 'package:flutter/material.dart';
import 'package:petapp/l10n/app_localizations.dart';

import '../../core/api_errors.dart';
import '../../core/app_theme.dart';
import '../../core/location.dart';

export '../../core/location.dart' show Place, phonePlace;
import 'offer_detail_screen.dart';
import 'offers_api.dart';

/// The offers that answer the owner's wish lists. Nothing else is shown: no general advertising.
class OffersScreen extends StatefulWidget {
  final Future<Place?> Function() locate;

  const OffersScreen({super.key, this.locate = phonePlace});

  @override
  State<OffersScreen> createState() => _OffersScreenState();
}

class _OffersScreenState extends State<OffersScreen> {
  List<Offer>? _offers;
  String _reach = 'anywhere';
  Object? _error;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      // Asked for together, not one after the other.
      final (reach, offers) = await (OffersApi.reach(), OffersApi.offers()).wait;
      if (mounted) {
        setState(() {
          _reach = reach;
          _offers = offers;
          _error = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  Future<void> _setReach(String reach) async {
    if (reach == _reach || _busy) return;
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    try {
      if (reach == 'nearby') {
        // "Nearby" is measured from where the owner is now; the server keeps that one place.
        final place = await widget.locate();
        if (place == null) {
          messenger.showSnackBar(SnackBar(content: Text(l10n.offersNeedPlace)));
          return;
        }
        await OffersApi.setReach('nearby', lat: place.lat, lng: place.lng);
      } else {
        await OffersApi.setReach('anywhere');
      }
      await _load();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorText(l10n, e))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final offers = _offers;

    return Scaffold(
      appBar: AppBar(title: Text(l10n.navOffers)),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
              child: Wrap(spacing: 8, children: [
                ChoiceChip(label: Text(l10n.offersAnywhere), selected: _reach == 'anywhere', onSelected: (_) => _setReach('anywhere')),
                ChoiceChip(label: Text(l10n.offersNearby), selected: _reach == 'nearby', onSelected: (_) => _setReach('nearby')),
              ]),
            ),
            if (offers == null)
              Padding(
                padding: const EdgeInsets.all(32),
                child: Center(child: _error == null ? const CircularProgressIndicator() : Text(errorText(l10n, _error!))),
              )
            else if (offers.isEmpty)
              Padding(padding: const EdgeInsets.all(24), child: Text(l10n.offersEmpty, textAlign: TextAlign.center))
            else
              for (final offer in offers)
                Card(
                  margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  child: ListTile(
                    leading: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                      decoration: BoxDecoration(color: AppColors.tintYellow, borderRadius: BorderRadius.circular(14)),
                      child: Text(offer.discount, style: theme.textTheme.titleMedium?.copyWith(color: AppColors.amber, fontWeight: FontWeight.w800)),
                    ),
                    title: Text(offer.title),
                    subtitle: Text([
                      [offer.shop.name, if (offer.shop.city != null) offer.shop.city!].join(', '),
                      if (offer.forPets.isNotEmpty) l10n.offerFor(offer.forPets.join(', ')),
                    ].join('\n')),
                    isThreeLine: offer.forPets.isNotEmpty,
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => OfferDetailScreen(offerId: offer.id))),
                  ),
                ),
          ],
        ),
      ),
    );
  }
}
