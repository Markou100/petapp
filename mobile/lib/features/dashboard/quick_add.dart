import 'package:flutter/material.dart';
import 'package:petapp/l10n/app_localizations.dart';

import '../../core/api_client.dart';
import '../../core/api_errors.dart';
import '../../core/app_icon.dart';
import '../../core/app_theme.dart';
import '../map/scan_screen.dart';
import '../pets/pet_model.dart';
import '../reminders/reminder_form_screen.dart';
import '../timeline/entry_form_screen.dart';

/// The sheet behind the "+" button: the things an owner adds most, one tap away.
Future<void> showQuickAdd(BuildContext context, {VoidCallback? onScan}) {
  return showModalBottomSheet<void>(
    context: context,
    showDragHandle: true,
    builder: (sheet) => _QuickAdd(root: context),
  );
}

class _QuickAdd extends StatelessWidget {
  /// The screen under the sheet: what is opened next is pushed from there.
  final BuildContext root;

  const _QuickAdd({required this.root});

  /// Asks which pet when there is more than one, then opens the form for it.
  Future<void> _forPet(BuildContext sheet, Widget Function(Pet pet) form) async {
    final l10n = AppLocalizations.of(sheet);
    final navigator = Navigator.of(root);
    final messenger = ScaffoldMessenger.of(root);
    Navigator.pop(sheet);
    try {
      final data = await ApiClient.get('/pets') as List;
      // Only pets this person may add to, and that are still with us.
      final pets = data.map((e) => Pet.fromJson(e as Map<String, dynamic>)).where((p) => p.isOwner && !p.hasPassedAway).toList();
      if (pets.isEmpty) {
        messenger.showSnackBar(SnackBar(content: Text(l10n.homeNoPets)));
        return;
      }
      Pet? pet = pets.length == 1 ? pets.first : null;
      if (pet == null && root.mounted) {
        pet = await showModalBottomSheet<Pet>(
          context: root,
          showDragHandle: true,
          builder: (context) => SafeArea(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(l10n.quickFor, style: Theme.of(context).textTheme.titleLarge)),
                for (final p in pets)
                  ListTile(
                    leading: AppIcon(petIcon(p.species), size: 40),
                    title: Text(p.name),
                    onTap: () => Navigator.pop(context, p),
                  ),
                const SizedBox(height: 8),
              ],
            ),
          ),
        );
      }
      if (pet != null) await navigator.push(MaterialPageRoute(builder: (_) => form(pet!)));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorText(l10n, e))));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);

    Widget option(String icon, Color tint, String label, VoidCallback onTap) => Material(
          color: tint,
          borderRadius: BorderRadius.circular(22),
          child: InkWell(
            borderRadius: BorderRadius.circular(22),
            onTap: onTap,
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  AppIcon(icon, size: 42),
                  const SizedBox(height: 6),
                  Text(label, maxLines: 1, textAlign: TextAlign.center, overflow: TextOverflow.ellipsis, style: theme.textTheme.titleSmall),
                ],
              ),
            ),
          ),
        );

    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(padding: const EdgeInsets.fromLTRB(4, 0, 4, 12), child: Text(l10n.quickAdd, style: theme.textTheme.titleLarge)),
            GridView.count(
              crossAxisCount: 3,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              mainAxisSpacing: 12,
              crossAxisSpacing: 12,
              childAspectRatio: 0.95,
              children: [
                option('scale', AppColors.tintBlue, l10n.quickWeight, () => _forPet(context, (pet) => EntryFormScreen(pet: pet, initialType: 'weight'))),
                option('note', AppColors.tintYellow, l10n.quickNote, () => _forPet(context, (pet) => EntryFormScreen(pet: pet, initialType: 'note'))),
                option('bell', AppColors.tintPeach, l10n.quickReminder, () => _forPet(context, (pet) => ReminderFormScreen(pet: pet))),
                option('steth', AppColors.tintGreen, l10n.quickVet, () => _forPet(context, (pet) => EntryFormScreen(pet: pet, initialType: 'vet_visit'))),
                option('syringe', AppColors.tintLilac, l10n.typeVaccination, () => _forPet(context, (pet) => EntryFormScreen(pet: pet, initialType: 'vaccination'))),
                option('qr', AppColors.tintPink, l10n.quickScan, () {
                  final navigator = Navigator.of(root);
                  Navigator.pop(context);
                  navigator.push(MaterialPageRoute(builder: (_) => const ScanScreen()));
                }),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
