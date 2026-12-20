import 'dart:io';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';
import 'package:petapp/l10n/app_localizations.dart';

import '../../core/api_client.dart';
import '../../core/api_errors.dart';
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

    final avatar = CircleAvatar(
      radius: 56,
      backgroundColor: theme.colorScheme.primaryContainer,
      child: ClipOval(
        child: SizedBox.expand(
          child: _pet.photoUrl == null
              ? Icon(Icons.pets, size: 48, color: theme.colorScheme.onPrimaryContainer)
              : AuthedImage(
                  _pet.photoUrl!,
                  placeholder: Icon(Icons.pets, size: 48, color: theme.colorScheme.onPrimaryContainer),
                  cacheWidth: imageCacheWidth(context, 112),
                ),
        ),
      ),
    );

    Widget fact(String label, String? value) => value == null || value.isEmpty
        ? const SizedBox.shrink()
        : ListTile(dense: true, title: Text(label), trailing: Text(value));

    String? yesNo(bool? value) => value == null ? null : (value ? l10n.yes : l10n.no);

    return Scaffold(
      appBar: AppBar(
        title: Text(_pet.name),
        actions: [
          if (_pet.isOwner) IconButton(icon: const Icon(Icons.edit), onPressed: _busy ? null : _edit),
        ],
      ),
      body: ListView(
        children: [
          if (_busy) const LinearProgressIndicator(),
          const SizedBox(height: 24),
          Center(
            child: Opacity(
              opacity: muted ? 0.6 : 1,
              child: Stack(
                children: [
                  avatar,
                  if (_pet.isOwner)
                    Positioned(
                      right: 0,
                      bottom: 0,
                      child: IconButton.filled(
                        icon: const Icon(Icons.camera_alt, size: 18),
                        tooltip: l10n.changePhoto,
                        onPressed: _busy ? null : _changePhoto,
                      ),
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          Center(
            child: Text(
              [speciesName(l10n, _pet.species), if (_pet.breed != null) _pet.breed!].join(' · '),
              style: theme.textTheme.titleMedium,
            ),
          ),
          if (muted)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Center(
                child: Text(
                  l10n.passedAwayOn(dateFormat.format(_pet.deceasedAt!)),
                  style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.outline),
                ),
              ),
            ),
          if (!_pet.isOwner)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Center(child: Chip(label: Text(l10n.sharedWithYou))),
            ),
          const SizedBox(height: 8),
          fact(l10n.sex, _pet.sex == null ? null : (_pet.sex == 'male' ? l10n.sexMale : l10n.sexFemale)),
          fact(l10n.neutered, yesNo(_pet.neutered)),
          fact(l10n.colour, _pet.colour),
          fact(l10n.dateOfBirth, _pet.dateOfBirth == null ? null : dateFormat.format(_pet.dateOfBirth!)),
          fact(l10n.weightKg, _pet.weightKg == null ? null : NumberFormat.decimalPattern(Localizations.localeOf(context).toLanguageTag()).format(_pet.weightKg)),
          fact(l10n.microchip, _pet.microchip),
          if (_pet.notes != null) ListTile(dense: true, title: Text(l10n.notes), subtitle: Text(_pet.notes!)),
          const Divider(),
          ListTile(
            leading: const Icon(Icons.timeline),
            title: Text(l10n.timeline),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => _open(TimelineScreen(pet: _pet)),
          ),
          ListTile(
            leading: const Icon(Icons.notifications_outlined),
            title: Text(l10n.reminders),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => _open(RemindersScreen(pet: _pet)),
          ),
          const Divider(),
          if (_pet.isOwner)
            ListTile(
              leading: const Icon(Icons.medical_information_outlined),
              title: Text(l10n.vetCode),
              subtitle: Text(l10n.vetCodeHint),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => _open(VetCodeScreen(petId: _pet.id, petName: _pet.name)),
            ),
          ListTile(
            leading: Icon(Icons.campaign_outlined, color: theme.colorScheme.error),
            title: Text(l10n.lostTitle),
            subtitle: Text(l10n.lostHint),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => _open(LostScreen(petId: _pet.id, petName: _pet.name, isOwner: _pet.isOwner)),
          ),
          if (_pet.isOwner && !_pet.hasPassedAway)
            ListTile(
              leading: const Icon(Icons.card_giftcard),
              title: Text(l10n.cardTitle),
              subtitle: Text(l10n.cardHint),
              trailing: const Icon(Icons.chevron_right),
              onTap: () async {
                // Places visited count towards a milestone card; without them the other cards still work.
                final visits = await PlacesApi.points().then((p) => p.visits).catchError((_) => 0);
                if (mounted) _open(CardsScreen(pet: _pet, placesVisited: visits));
              },
            ),
          ListTile(
            leading: const Icon(Icons.favorite_border),
            title: Text(l10n.wishList),
            subtitle: Text(l10n.wishListHint),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => _open(WishListScreen(petId: _pet.id, petName: _pet.name, isOwner: _pet.isOwner)),
          ),
          ListTile(
            leading: const Icon(Icons.qr_code_2),
            title: Text(l10n.collarCode),
            subtitle: Text(l10n.collarCodeHint),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => _open(CollarCodeScreen(petId: _pet.id, petName: _pet.name, isOwner: _pet.isOwner)),
          ),
          if (_pet.isOwner) ...[
            ListTile(
              leading: const Icon(Icons.group_outlined),
              title: Text(l10n.sharing),
              subtitle: Text(_pet.membersCount > 1 ? l10n.sharedByCount(_pet.membersCount) : l10n.sharingHint),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => _open(SharingScreen(pet: _pet)),
            ),
            ListTile(
              leading: Icon(Icons.delete_outline, color: theme.colorScheme.error),
              title: Text(l10n.deletePet, style: TextStyle(color: theme.colorScheme.error)),
              onTap: _busy ? null : _delete,
            ),
          ] else
            ListTile(
              leading: const Icon(Icons.logout),
              title: Text(l10n.leavePet),
              onTap: _busy ? null : _leave,
            ),
        ],
      ),
    );
  }
}
