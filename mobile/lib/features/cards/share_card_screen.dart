import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:path_provider/path_provider.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/api_client.dart';
import '../pets/pet_model.dart';
import 'occasions.dart';
import 'share_card.dart';

/// Turns what is drawn under [key] into a PNG, or null if it cannot be done.
Future<Uint8List?> _renderBoundary(GlobalKey key) async {
  try {
    final boundary = key.currentContext?.findRenderObject() as RenderRepaintBoundary?;
    if (boundary == null) return null;
    // Always 1080 pixels wide, whatever the size of the preview on this phone.
    final image = await boundary.toImage(pixelRatio: 1080 / boundary.size.width);
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    return data?.buffer.asUint8List();
  } catch (_) {
    return null;
  }
}

/// Hands the picture to the phone's share menu. The app connects to no social network.
Future<void> _shareImage(Uint8List png) async {
  final folder = await getTemporaryDirectory();
  // A name of its own, so a second card never replaces one a share is still reading.
  final file = File('${folder.path}/petapp-card-${DateTime.now().microsecondsSinceEpoch}.png');
  // Cards from earlier shares hold the pet's photo: they are cleared before a new one is made.
  try {
    await for (final old in folder.list()) {
      if (old is File && old.uri.pathSegments.last.startsWith('petapp-card-')) await old.delete();
    }
  } catch (_) {}
  await file.writeAsBytes(png, flush: true);
  await SharePlus.instance.share(ShareParams(files: [XFile(file.path, mimeType: 'image/png')]));
}

String cardLine(AppLocalizations l10n, Occasion occasion) {
  switch (occasion.kind) {
    case OccasionKind.birthday:
      return l10n.cardBirthday(occasion.number);
    case OccasionKind.anniversary:
      return l10n.cardAnniversary(occasion.number);
    case OccasionKind.places:
      return l10n.cardPlaces(occasion.number);
  }
}

/// Preview of a card for one of the owner's own pets, in two shapes, with a share button.
class ShareCardScreen extends StatefulWidget {
  final Pet pet;
  final Occasion occasion;
  final Future<Uint8List?> Function(GlobalKey key) render;
  final Future<void> Function(Uint8List png) share;

  const ShareCardScreen({super.key, required this.pet, required this.occasion, this.render = _renderBoundary, this.share = _shareImage});

  @override
  State<ShareCardScreen> createState() => _ShareCardScreenState();
}

class _ShareCardScreenState extends State<ShareCardScreen> {
  final _cardKey = GlobalKey();
  CardShape _shape = CardShape.story;
  ImageProvider? _photo;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _loadPhoto();
  }

  /// The pet's photo is private: it is fetched with the owner's session and kept in memory.
  Future<void> _loadPhoto() async {
    final path = widget.pet.photoUrl;
    if (path == null) return;
    try {
      final bytes = await ApiClient.download(path);
      if (mounted) setState(() => _photo = MemoryImage(Uint8List.fromList(bytes)));
    } catch (_) {
      // The card is still worth sharing without the photo.
    }
  }

  Future<void> _share() async {
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    try {
      final png = await widget.render(_cardKey);
      if (png == null || png.isEmpty) {
        messenger.showSnackBar(SnackBar(content: Text(l10n.cardFailed)));
        return;
      }
      await widget.share(png);
    } catch (_) {
      messenger.showSnackBar(SnackBar(content: Text(l10n.cardFailed)));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(l10n.cardTitle)),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(12),
            child: SegmentedButton<CardShape>(
              segments: [
                ButtonSegment(value: CardShape.story, label: Text(l10n.cardStory)),
                ButtonSegment(value: CardShape.square, label: Text(l10n.cardSquare)),
              ],
              selected: {_shape},
              onSelectionChanged: (chosen) => setState(() => _shape = chosen.first),
            ),
          ),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 24),
              child: Center(
                child: RepaintBoundary(
                  key: _cardKey,
                  child: ShareCard(petName: widget.pet.name, line: cardLine(l10n, widget.occasion), shape: _shape, photo: _photo),
                ),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: SizedBox(
              width: double.infinity,
              child: FilledButton.icon(onPressed: _busy ? null : _share, icon: const Icon(Icons.ios_share), label: Text(l10n.cardShare)),
            ),
          ),
        ],
      ),
    );
  }
}

/// The cards on offer for a pet today; opened from the pet's screen.
class CardsScreen extends StatelessWidget {
  final Pet pet;
  final int placesVisited;

  const CardsScreen({super.key, required this.pet, required this.placesVisited});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final cards = cardsFor(pet, DateTime.now(), placesVisited: placesVisited);
    String name(Occasion o) {
      switch (o.kind) {
        case OccasionKind.birthday:
          return l10n.cardOccasionBirthday;
        case OccasionKind.anniversary:
          return l10n.cardOccasionAnniversary;
        case OccasionKind.places:
          return l10n.cardOccasionPlaces;
      }
    }

    return Scaffold(
      appBar: AppBar(title: Text('${l10n.cardTitle} · ${pet.name}')),
      body: cards.isEmpty
          ? Padding(padding: const EdgeInsets.all(24), child: Text(l10n.cardNone(pet.name)))
          : ListView(children: [
              for (final card in cards)
                ListTile(
                  leading: const Icon(Icons.card_giftcard),
                  title: Text(name(card)),
                  subtitle: Text(cardLine(l10n, card)),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => ShareCardScreen(pet: pet, occasion: card))),
                ),
            ]),
    );
  }
}
