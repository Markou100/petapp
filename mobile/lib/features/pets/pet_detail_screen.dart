import 'dart:io';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';
import 'package:petapp/l10n/app_localizations.dart';

import '../../core/api_client.dart';
import '../../core/api_errors.dart';
import '../../core/app_icon.dart';
import '../../core/app_theme.dart';
import '../../core/authed_image.dart';
import '../../core/navigation.dart';
import '../timeline/timeline_screen.dart';
import '../reminders/reminders_screen.dart';
import 'add_pet_screen.dart';
import 'pet_model.dart';
import 'sharing_api.dart';
import '../cards/share_card_screen.dart';
import '../map/places_api.dart';
import '../lost/lost_screen.dart';
import '../offers/wish_list_screen.dart';
import '../qr/collar_code_screen.dart';
import '../qr/vet_code_screen.dart';
import 'sharing_screen.dart';

/// One pet: its details, its photo, and the way to its records and sharing.
class PetDetailScreen extends StatefulWidget {
  final Pet pet;

  const PetDetailScreen({super.key, required this.pet});

  @override
  State<PetDetailScreen> createState() => _PetDetailScreenState();
}

class _PetDetailScreenState extends State<PetDetailScreen> {
  late Pet _pet = widget.pet;
  bool _busy = false;

  void _showError(Object error) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(errorText(AppLocalizations.of(context), error))),
    );
  }

  Future<void> _run(Future<void> Function() action) async {
    setState(() => _busy = true);
    try {
      await action();
    } catch (e) {
      _showError(e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _edit() async {
    final changed = await Navigator.push<Pet>(
      context,
      MaterialPageRoute(builder: (_) => AddPetScreen(pet: _pet)),
    );
    if (changed != null && mounted) setState(() => _pet = changed);
  }

  Future<void> _changePhoto() async {
    final l10n = AppLocalizations.of(context);
    final choice = await showModalBottomSheet<String>(
      context: context,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.camera_alt),
              title: Text(l10n.camera),
              onTap: () => Navigator.pop(context, 'camera'),
            ),
            ListTile(
              leading: const Icon(Icons.photo_library),
              title: Text(l10n.gallery),
              onTap: () => Navigator.pop(context, 'gallery'),
            ),
            if (_pet.photoUrl != null)
              ListTile(
                leading: const Icon(Icons.delete_outline),
                title: Text(l10n.removePhoto),
                onTap: () => Navigator.pop(context, 'remove'),
              ),
          ],
        ),
      ),
    );
    if (choice == null) return;

    await _run(() async {
      if (choice == 'remove') {
        await ApiClient.delete('/pets/${_pet.id}/photo');
        final fresh = await ApiClient.get('/pets/${_pet.id}');
        if (mounted) setState(() => _pet = Pet.fromJson(fresh));
        return;
      }
      final picked = await ImagePicker().pickImage(
        source: choice == 'camera' ? ImageSource.camera : ImageSource.gallery,
        maxWidth: 1600,
        imageQuality: 85,
      );
      if (picked == null) return;
      final saved = await ApiClient.uploadFile('/pets/${_pet.id}/photo', File(picked.path), 'photo');
      if (mounted) setState(() => _pet = Pet.fromJson(saved));
    });
  }

  Future<bool> _confirm(String title, String message, String action) async {
    final l10n = AppLocalizations.of(context);
    final danger = Theme.of(context).colorScheme.error;
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title),
        content: Text(message),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(l10n.cancel)),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(action, style: TextStyle(color: danger)),
          ),
        ],
      ),
    );
    return ok ?? false;
  }

  Future<void> _delete() async {
    final l10n = AppLocalizations.of(context);
    if (!await _confirm(l10n.deletePet, l10n.deletePetWarning(_pet.name), l10n.delete)) return;
    await _run(() async {
      await ApiClient.delete('/pets/${_pet.id}');
      if (mounted) popIfCurrent(context);
    });
  }

  Future<void> _leave() async {
    final l10n = AppLocalizations.of(context);
    if (!await _confirm(l10n.leavePet, l10n.leavePetConfirm(_pet.name), l10n.leavePet)) return;
    await _run(() async {
      await SharingApi.leave(_pet.id);
      if (mounted) popIfCurrent(context);
    });
  }

  /// Opens a screen about this pet and, on return, reloads the pet: its current
  /// weight, photo or sharing may have changed there.
  Future<void> _open(Widget screen) async {
    await Navigator.push(context, MaterialPageRoute(builder: (_) => screen));
    try {
      final fresh = await ApiClient.get('/pets/${_pet.id}');
      if (mounted) setState(() => _pet = Pet.fromJson(fresh as Map<String, dynamic>));
    } catch (_) {
      // Keep what is shown; the next action will report a real problem.
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final dateFormat = DateFormat.yMMMd(Localizations.localeOf(context).toLanguageTag());
    final muted = _pet.hasPassedAway;

    final locale = Localizations.localeOf(context).toLanguageTag();
    final years = _pet.dateOfBirth == null ? null : DateTime.now().difference(_pet.dateOfBirth!).inDays ~/ 365;

    Widget round(IconData icon, VoidCallback? onPressed, {String? tooltip}) => Material(
          color: Colors.white,
          shape: const CircleBorder(),
          child: IconButton(icon: Icon(icon, color: AppColors.ink), tooltip: tooltip, onPressed: onPressed),
        );

    // The pet fills the top of the screen: its photo, or a picture of its kind.
    final hero = SizedBox(
      height: 250,
      child: Stack(
        fit: StackFit.expand,
        children: [
          const DecoratedBox(
            decoration: BoxDecoration(gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF3B8E6C), AppColors.green])),
          ),
          Opacity(
            opacity: muted ? 0.6 : 1,
            child: _pet.photoUrl == null
                ? Center(child: AppIcon(petIcon(_pet.species), size: 150))
                : AuthedImage(_pet.photoUrl!, placeholder: Center(child: AppIcon(petIcon(_pet.species), size: 150)), cacheWidth: imageCacheWidth(context, 430)),
          ),
          SafeArea(
            bottom: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  round(Icons.arrow_back, () => Navigator.maybePop(context), tooltip: MaterialLocalizations.of(context).backButtonTooltip),
                  const Spacer(),
                  if (_pet.isOwner) round(Icons.camera_alt, _busy ? null : _changePhoto, tooltip: l10n.changePhoto),
                  if (_pet.isOwner) const SizedBox(width: 8),
                  if (_pet.isOwner) round(Icons.edit, _busy ? null : _edit),
                ],
              ),
            ),
          ),
        ],
      ),
    );

    Widget tile(String icon, Color tint, String label, String hint, VoidCallback? onTap, {Color? textColor}) => Material(
          color: tint,
          borderRadius: BorderRadius.circular(22),
          child: InkWell(
            borderRadius: BorderRadius.circular(22),
            onTap: onTap,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  AppIcon(icon, size: 44),
                  const Spacer(),
                  Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800, color: textColor)),
                  Text(hint, maxLines: 1, overflow: TextOverflow.ellipsis, style: theme.textTheme.bodySmall?.copyWith(fontSize: 12, fontWeight: FontWeight.w600, color: (textColor ?? AppColors.ink).withValues(alpha: 0.7))),
                ],
              ),
            ),
          ),
        );

    Widget fact(String label, String? value) => value == null || value.isEmpty
        ? const SizedBox.shrink()
        : Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Row(children: [
              Expanded(child: Text(label, style: theme.textTheme.bodyMedium?.copyWith(color: AppColors.muted, fontWeight: FontWeight.w600))),
              Text(value, style: theme.textTheme.titleSmall),
            ]),
          );

    String? yesNo(bool? value) => value == null ? null : (value ? l10n.yes : l10n.no);

    final tiles = <Widget>[
      tile('chart', AppColors.tintBlue, l10n.timeline, l10n.tileTimelineHint, () => _open(TimelineScreen(pet: _pet))),
      tile('bell', AppColors.tintYellow, l10n.reminders, l10n.tileRemindersHint, () => _open(RemindersScreen(pet: _pet))),
      if (_pet.isOwner) tile('steth', AppColors.tintGreen, l10n.tileVet, l10n.tileVetHint, () => _open(VetCodeScreen(petId: _pet.id, petName: _pet.name))),
      tile('label', AppColors.tintLilac, l10n.tileCollar, l10n.tileCollarHint, () => _open(CollarCodeScreen(petId: _pet.id, petName: _pet.name, isOwner: _pet.isOwner))),
      tile('gift', AppColors.tintPink, l10n.tileWishes, l10n.tileWishesHint, () => _open(WishListScreen(petId: _pet.id, petName: _pet.name, isOwner: _pet.isOwner))),
      tile('mega', AppColors.tintRed, l10n.tileLost, l10n.tileLostHint, () => _open(LostScreen(petId: _pet.id, petName: _pet.name, isOwner: _pet.isOwner)), textColor: const Color(0xFF8F1D14)),
      if (_pet.isOwner && !_pet.hasPassedAway)
        tile('cake', AppColors.tintPeach, l10n.tileCard, l10n.tileCardHint, () async {
          // Places visited count towards a milestone card; without them the other cards still work.
          final visits = await PlacesApi.points().then((p) => p.visits).catchError((_) => 0);
          if (mounted) _open(CardsScreen(pet: _pet, placesVisited: visits));
        }),
      if (_pet.isOwner)
        tile('people', AppColors.tintBlue, l10n.sharing, _pet.membersCount > 1 ? l10n.sharedByCount(_pet.membersCount) : l10n.tileSharingHint, () => _open(SharingScreen(pet: _pet))),
    ];

    return Scaffold(
      body: ListView(
        padding: EdgeInsets.zero,
        children: [
          hero,
          if (_busy) const LinearProgressIndicator(),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 18, 20, 0),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(_pet.name, style: theme.textTheme.headlineLarge?.copyWith(fontSize: 32)),
                      Text(
                        [speciesName(l10n, _pet.species), if (_pet.breed != null) _pet.breed!, if (years != null) l10n.petYears(years)].join(' · '),
                        style: theme.textTheme.bodyMedium?.copyWith(color: AppColors.muted, fontWeight: FontWeight.w600),
                      ),
                    ],
                  ),
                ),
                if (_pet.weightKg != null)
                  Text.rich(TextSpan(children: [
                    TextSpan(text: NumberFormat.decimalPattern(locale).format(_pet.weightKg), style: theme.textTheme.headlineMedium),
                    TextSpan(text: ' kg', style: theme.textTheme.bodyMedium?.copyWith(color: AppColors.muted, fontWeight: FontWeight.w700)),
                  ])),
              ],
            ),
          ),
          if (muted)
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 0),
              child: Text(l10n.passedAwayOn(dateFormat.format(_pet.deceasedAt!)), style: theme.textTheme.bodyMedium?.copyWith(color: AppColors.muted)),
            ),
          if (!_pet.isOwner)
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 0),
              child: Align(alignment: Alignment.centerLeft, child: Chip(label: Text(l10n.sharedWithYou))),
            ),
          // Everything that can be done with this pet, within reach of one thumb.
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
            child: GridView.count(
              crossAxisCount: 2,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              padding: EdgeInsets.zero,
              mainAxisSpacing: 12,
              crossAxisSpacing: 12,
              childAspectRatio: 1.32,
              children: tiles,
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
            child: Container(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20)),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  fact(l10n.sex, _pet.sex == null ? null : (_pet.sex == 'male' ? l10n.sexMale : l10n.sexFemale)),
                  fact(l10n.neutered, yesNo(_pet.neutered)),
                  fact(l10n.colour, _pet.colour),
                  fact(l10n.dateOfBirth, _pet.dateOfBirth == null ? null : dateFormat.format(_pet.dateOfBirth!)),
                  fact(l10n.microchip, _pet.microchip),
                  if (_pet.notes != null) ...[
                    const SizedBox(height: 6),
                    Text(l10n.notes, style: theme.textTheme.bodyMedium?.copyWith(color: AppColors.muted, fontWeight: FontWeight.w600)),
                    Text(_pet.notes!, style: theme.textTheme.bodyMedium),
                  ],
                ],
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(8, 8, 8, 32),
            child: _pet.isOwner
                ? TextButton.icon(
                    onPressed: _busy ? null : _delete,
                    icon: Icon(Icons.delete_outline, color: theme.colorScheme.error),
                    label: Text(l10n.deletePet, style: TextStyle(color: theme.colorScheme.error)),
                  )
                : TextButton.icon(onPressed: _busy ? null : _leave, icon: const Icon(Icons.logout), label: Text(l10n.leavePet)),
          ),
        ],
      ),
    );
  }
}
