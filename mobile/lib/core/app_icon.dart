import 'package:flutter/material.dart';

import 'app_theme.dart';

/// One of the app's 3D colour pictures, by name (a file in assets/icons).
class AppIcon extends StatelessWidget {
  final String name;
  final double size;

  const AppIcon(this.name, {super.key, this.size = 36});

  @override
  Widget build(BuildContext context) => Image.asset(
        'assets/icons/$name.png',
        width: size,
        height: size,
        // Decoded at the size it is shown: the files are large.
        cacheWidth: (size * MediaQuery.devicePixelRatioOf(context)).round(),
        excludeFromSemantics: true,
        errorBuilder: (_, __, ___) => SizedBox(width: size, height: size),
      );
}

/// A picture on a soft square of colour: how a kind of thing is shown in a list.
class IconBadge extends StatelessWidget {
  final String name;
  final Color tint;
  final double size;

  const IconBadge(this.name, {super.key, this.tint = AppColors.tintGreen, this.size = 52});

  @override
  Widget build(BuildContext context) => Container(
        width: size,
        height: size,
        decoration: BoxDecoration(color: tint, borderRadius: BorderRadius.circular(size * 0.3)),
        alignment: Alignment.center,
        child: AppIcon(name, size: size * 0.68),
      );
}

/// The picture and colour for each kind of reminder and timeline entry.
({String icon, Color tint}) lookOf(String type) {
  switch (type) {
    case 'food':
      return (icon: 'bone', tint: AppColors.tintBlue);
    case 'medication':
      return (icon: 'pill', tint: AppColors.tintPink);
    case 'vaccination':
      return (icon: 'syringe', tint: AppColors.tintLilac);
    case 'flea_tick':
    case 'deworming':
      return (icon: 'bug', tint: AppColors.tintGreen);
    case 'grooming':
      return (icon: 'scissors', tint: AppColors.tintPeach);
    case 'vet_visit':
      return (icon: 'steth', tint: AppColors.tintGreen);
    case 'weight':
      return (icon: 'scale', tint: AppColors.tintBlue);
    case 'document':
      return (icon: 'doc', tint: AppColors.tintLilac);
    case 'note':
      return (icon: 'note', tint: AppColors.tintYellow);
    default:
      return (icon: 'bell', tint: AppColors.tintYellow);
  }
}

/// The picture for a pet without a photo.
String petIcon(String species) => species == 'cat' ? 'cat' : (species == 'dog' ? 'dog' : 'paw');
