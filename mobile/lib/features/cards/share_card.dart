import 'package:flutter/material.dart';

enum CardShape { story, square }

/// The picture that gets shared: the pet's photo, its name, one line, and a small app mark.
/// Drawn at a fixed design size and scaled to fit, so it looks the same on every phone.
class ShareCard extends StatelessWidget {
  final String petName;
  final String line;
  final CardShape shape;

  /// The pet's photo, already loaded; a paw is drawn when there is none.
  final ImageProvider? photo;

  const ShareCard({super.key, required this.petName, required this.line, required this.shape, required this.photo});

  static const _green = Color(0xFF2D6A4F);

  @override
  Widget build(BuildContext context) {
    final design = shape == CardShape.square ? const Size(1080, 1080) : const Size(1080, 1920);
    return AspectRatio(
      aspectRatio: design.width / design.height,
      child: FittedBox(
        fit: BoxFit.contain,
        child: SizedBox(
          width: design.width,
          height: design.height,
          child: DecoratedBox(
            decoration: const BoxDecoration(
              gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0xFFE9F5EE), Color(0xFFB7E4C7)]),
            ),
            child: Padding(
              padding: const EdgeInsets.all(72),
              child: Column(
                children: [
                  Expanded(
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(48),
                      child: SizedBox.expand(
                        child: photo != null
                            ? Image(image: photo!, fit: BoxFit.cover)
                            : const ColoredBox(color: Colors.white, child: Icon(Icons.pets, size: 360, color: _green)),
                      ),
                    ),
                  ),
                  const SizedBox(height: 48),
                  Text(petName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 120, fontWeight: FontWeight.w800, color: _green, height: 1.1)),
                  const SizedBox(height: 12),
                  Text(line, textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 64, color: Color(0xFF1B4332), height: 1.2)),
                  const SizedBox(height: 48),
                  const Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                    Icon(Icons.pets, size: 44, color: _green),
                    SizedBox(width: 12),
                    Text('PetApp', style: TextStyle(fontSize: 40, fontWeight: FontWeight.w600, color: _green)),
                  ]),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
