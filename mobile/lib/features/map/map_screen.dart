import 'dart:async';

import 'package:flutter/material.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api_errors.dart';
import '../../core/app_icon.dart';
import '../../core/app_theme.dart';
import '../../core/config.dart';
import '../../core/location.dart';
import 'places_api.dart';
import 'scan_screen.dart';

export '../../core/location.dart' show Place;

typedef MapBuilder = Widget Function(List<Listing> listings, Place? centre, void Function(Listing) onTap);

Widget _googleMap(List<Listing> listings, Place? centre, void Function(Listing) onTap) =>
    _ListingsMap(listings: listings, centre: centre, onTap: onTap);

/// The map itself. It opens on Athens and moves to the person as soon as the phone says
/// where they are: the position usually arrives after the map is already on screen.
class _ListingsMap extends StatefulWidget {
  final List<Listing> listings;
  final Place? centre;
  final void Function(Listing) onTap;

  const _ListingsMap({required this.listings, required this.centre, required this.onTap});

  @override
  State<_ListingsMap> createState() => _ListingsMapState();
}

class _ListingsMapState extends State<_ListingsMap> {
  GoogleMapController? _controller;
  bool _moved = false;

  void _moveToPerson() {
    final centre = widget.centre;
    final controller = _controller;
    if (_moved || centre == null || controller == null) return;
    _moved = true;
    controller.animateCamera(CameraUpdate.newLatLng(LatLng(centre.lat, centre.lng)));
  }

  @override
  void didUpdateWidget(_ListingsMap old) {
    super.didUpdateWidget(old);
    _moveToPerson();
  }

  @override
  Widget build(BuildContext context) {
    final centre = widget.centre;
    return GoogleMap(
      initialCameraPosition: CameraPosition(target: centre != null ? LatLng(centre.lat, centre.lng) : const LatLng(37.9838, 23.7275), zoom: 13),
      onMapCreated: (controller) {
        _controller = controller;
        _moved = widget.centre != null;
      },
      myLocationEnabled: centre != null,
      myLocationButtonEnabled: centre != null,
      markers: {
        for (final listing in widget.listings.where((l) => l.hasPosition))
          Marker(
            markerId: MarkerId('${listing.type}:${listing.id}'),
            position: LatLng(listing.lat!, listing.lng!),
            icon: BitmapDescriptor.defaultMarkerWithHue(listing.isPlace ? BitmapDescriptor.hueGreen : BitmapDescriptor.hueOrange),
            infoWindow: InfoWindow(title: listing.name),
            onTap: () => widget.onTap(listing),
          ),
      },
    );
  }
}

/// Shops and pet-friendly places, on a map and in a list, nearest first.
class MapScreen extends StatefulWidget {
  final Future<Place?> Function() locate;
  final MapBuilder mapBuilder;

  const MapScreen({super.key, this.locate = phonePlace, this.mapBuilder = _googleMap});

  @override
  State<MapScreen> createState() => _MapScreenState();
}

class _MapScreenState extends State<MapScreen> {
  List<Listing>? _listings;
  Place? _here;
  Object? _error;
  String _filter = 'all';
  ({int total, int visits}) _points = (total: 0, visits: 0);

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final listings = await PlacesApi.map();
      if (mounted) {
        setState(() {
          _listings = listings;
          _error = null;
        });
      }
      // Each of these only improves what is already on screen, and neither waits for the other.
      unawaited(PlacesApi.points().then((points) {
        if (mounted) setState(() => _points = points);
      }).catchError((_) {}));
      unawaited(widget.locate().then((here) {
        if (mounted && here != null) setState(() => _here = here);
      }).catchError((_) {}));
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  // Sorted once per change of list, filter or position, not on every repaint.
  List<Listing>? _sorted;
  Object? _sortedFor;

  List<Listing> get _shown {
    final key = (_listings, _filter, _here);
    if (_sorted != null && _sortedFor == key) return _sorted!;
    final all = (_listings ?? const <Listing>[]).where((l) => _filter == 'all' || (_filter == 'place') == l.isPlace).toList();
    final here = _here;
    if (here != null) {
      // Nearest first; what has no place on the map goes last.
      final distance = {for (final l in all) l: l.metresFrom(here) ?? double.infinity};
      all.sort((a, b) => distance[a]!.compareTo(distance[b]!));
    }
    _sortedFor = key;
    return _sorted = all;
  }

  /// The picture for a kind of listing.
  String _picture(Listing listing) {
    if (!listing.isPlace) return 'shop';
    switch (listing.kind) {
      case 'cafe':
        return 'coffee';
      case 'bar':
        return 'cocktail';
      case 'restaurant':
        return 'food';
      default:
        return 'pin';
    }
  }

  String _kind(AppLocalizations l10n, Listing listing) {
    if (!listing.isPlace) return l10n.kindShop;
    switch (listing.kind) {
      case 'cafe':
        return l10n.kindCafe;
      case 'bar':
        return l10n.kindBar;
      case 'restaurant':
        return l10n.kindRestaurant;
      default:
        return l10n.kindOther;
    }
  }

  Future<void> _report(Listing listing) async {
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    final controller = TextEditingController();
    final reason = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.placeReport),
        content: TextField(controller: controller, maxLength: 500, maxLines: 3, autofocus: true, decoration: InputDecoration(hintText: l10n.placeReportHint)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: Text(l10n.cancel)),
          FilledButton(onPressed: () => Navigator.pop(context, controller.text.trim()), child: Text(l10n.placeReportSend)),
        ],
      ),
    );
    if (reason == null || reason.isEmpty) return;
    try {
      await PlacesApi.report(listing, reason);
      messenger.showSnackBar(SnackBar(content: Text(l10n.placeReportThanks)));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorText(l10n, e))));
    }
  }

  void _open(Listing listing) {
    final l10n = AppLocalizations.of(context);
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (sheet) {
        final theme = Theme.of(sheet);
        return SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                if (listing.photoUrl != null)
                  ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    // Photos of shops and places are public; no sign-in is sent with the request.
                    child: SizedBox(
                      height: 160,
                      child: Image.network(
                        '$serverBaseUrl${listing.photoUrl!}',
                        fit: BoxFit.cover,
                        errorBuilder: (_, __, ___) => const SizedBox.shrink(),
                      ),
                    ),
                  ),
                const SizedBox(height: 12),
                Text(listing.name, style: theme.textTheme.titleLarge),
                Text([_kind(l10n, listing), if (listing.address != null) listing.address!, if (listing.city != null) listing.city!].join(' · ')),
                if (listing.hours != null) Text(listing.hours!, style: theme.textTheme.bodySmall),
                const SizedBox(height: 12),
                if (listing.isPlace) ...[
                  _fact(Icons.pets, listing.petsInside ? l10n.placeInside : l10n.placeOutside),
                  if (listing.waterBowl) _fact(Icons.water_drop_outlined, l10n.placeWater),
                  if (listing.sizeLimit != null) _fact(Icons.straighten, l10n.placeSize(listing.sizeLimit!)),
                ],
                if (listing.brands.isNotEmpty) _fact(Icons.sell_outlined, listing.brands.join(', ')),
                if (listing.description != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(listing.description!)),
                if (listing.visited) _fact(Icons.check_circle, l10n.placeVisited),
                const SizedBox(height: 12),
                Wrap(spacing: 8, children: [
                  if (listing.hasPosition)
                    OutlinedButton.icon(
                      onPressed: () => launchUrl(
                        Uri.parse('https://www.google.com/maps/dir/?api=1&destination=${listing.lat},${listing.lng}'),
                        mode: LaunchMode.externalApplication,
                      ),
                      icon: const Icon(Icons.directions),
                      label: Text(l10n.placeDirections),
                    ),
                  if (listing.phone != null)
                    OutlinedButton.icon(
                      onPressed: () => launchUrl(Uri(scheme: 'tel', path: listing.phone)),
                      icon: const Icon(Icons.phone),
                      label: Text(l10n.placeCall),
                    ),
                ]),
                TextButton(
                  onPressed: () {
                    Navigator.pop(sheet);
                    _report(listing);
                  },
                  child: Text(l10n.placeReport),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _fact(IconData icon, String text) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(children: [Icon(icon, size: 18), const SizedBox(width: 8), Expanded(child: Text(text))]),
      );

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final shown = _shown;
    final here = _here;

    return Scaffold(
      appBar: AppBar(title: Text(l10n.navMap)),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () async {
          await Navigator.push(context, MaterialPageRoute(builder: (_) => const ScanScreen()));
          if (mounted) _load();
        },
        icon: const Icon(Icons.qr_code_scanner),
        label: Text(l10n.mapScan),
      ),
      body: _listings == null
          ? Center(
              child: _error == null
                  ? const CircularProgressIndicator()
                  : Padding(padding: const EdgeInsets.all(24), child: Text(errorText(l10n, _error!), textAlign: TextAlign.center)),
            )
          : Column(
              children: [
                SizedBox(height: 220, child: widget.mapBuilder(shown, here, _open)),
                Padding(
                  padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
                  child: Row(children: [
                    const AppIcon('star', size: 22),
                    const SizedBox(width: 6),
                    Expanded(child: Text(l10n.mapPoints(_points.total, _points.visits))),
                  ]),
                ),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                  child: Row(children: [
                    for (final option in [('all', l10n.mapAll), ('shop', l10n.mapShops), ('place', l10n.mapPlaces)])
                      Padding(
                        padding: const EdgeInsets.only(right: 8),
                        child: ChoiceChip(label: Text(option.$2), selected: _filter == option.$1, onSelected: (_) => setState(() => _filter = option.$1)),
                      ),
                  ]),
                ),
                Expanded(
                  child: RefreshIndicator(
                    onRefresh: _load,
                    child: shown.isEmpty
                        ? ListView(children: [Padding(padding: const EdgeInsets.all(24), child: Text(l10n.mapEmpty, textAlign: TextAlign.center))])
                        : ListView.builder(
                            padding: const EdgeInsets.only(bottom: 88),
                            itemCount: shown.length,
                            itemBuilder: (context, index) {
                              final listing = shown[index];
                              final metres = here == null ? null : listing.metresFrom(here);
                              return ListTile(
                                leading: IconBadge(_picture(listing), tint: listing.isPlace ? AppColors.tintYellow : AppColors.tintPeach, size: 48),
                                title: Text(listing.name),
                                subtitle: Text([
                                  if (metres != null) formatDistance(metres),
                                  _kind(l10n, listing),
                                  if (listing.city != null) listing.city!,
                                ].join(' · ')),
                                trailing: listing.visited ? Icon(Icons.check_circle, color: theme.colorScheme.primary) : null,
                                onTap: () => _open(listing),
                              );
                            },
                          ),
                  ),
                ),
              ],
            ),
    );
  }
}
