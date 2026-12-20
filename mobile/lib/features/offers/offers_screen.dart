import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:petapp/l10n/app_localizations.dart';

import '../../core/api_errors.dart';
import 'offer_detail_screen.dart';
import 'offers_api.dart';

typedef Place = ({double lat, double lng});

/// Where the phone is, or null when it cannot or may not say.
Future<Place?> phonePlace() async {
  try {
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) permission = await Geolocator.requestPermission();
    if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) return null;
    final position = await Geolocator.getCurrentPosition();
    return (lat: position.latitude, lng: position.longitude);
  } catch (_) {
    return null;
  }
}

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
      final reach = await OffersApi.reach();
      final offers = await OffersApi.offers();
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
                    leading: Text(offer.discount, style: theme.textTheme.titleMedium?.copyWith(color: theme.colorScheme.primary, fontWeight: FontWeight.bold)),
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
