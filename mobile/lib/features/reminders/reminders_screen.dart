import 'package:flutter/material.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:provider/provider.dart';

import '../../core/api_client.dart';
import '../../core/api_errors.dart';
import '../pets/pet_model.dart';
import 'reminder_form_screen.dart';
import 'reminder_models.dart';
import 'reminder_tile.dart';
import 'reminders_store.dart';

/// Reminders for every pet the person shares, or for one pet when [pet] is given.
class RemindersScreen extends StatefulWidget {
  final Pet? pet;

  const RemindersScreen({super.key, this.pet});

  @override
  State<RemindersScreen> createState() => _RemindersScreenState();
}

class _RemindersScreenState extends State<RemindersScreen> {
  final _busy = <String>{};

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) context.read<RemindersStore>().load();
    });
  }

  void _showError(Object error) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(errorText(AppLocalizations.of(context), error))),
    );
  }

  Future<void> _done(Reminder reminder) async {
    if (!_busy.add(reminder.id)) return;
    setState(() {});
    try {
      await context.read<RemindersStore>().markDone(reminder);
    } catch (e) {
      _showError(e);
    } finally {
      _busy.remove(reminder.id);
      if (mounted) setState(() {});
    }
  }

  Future<void> _edit(Reminder reminder) async {
    if (!reminder.canEdit) return;
    final pet = Pet(id: reminder.petId, name: reminder.petName, species: 'other');
    await Navigator.push(
      context,
      MaterialPageRoute(builder: (_) => ReminderFormScreen(pet: pet, reminder: reminder)),
    );
  }

  /// A new reminder needs a pet: the one this screen is about, or one the person owns.
  Future<void> _add() async {
    final l10n = AppLocalizations.of(context);
    var pet = widget.pet;
    if (pet == null) {
      List<Pet> owned;
      try {
        final data = await ApiClient.get('/pets');
        owned = (data as List).map((e) => Pet.fromJson(e as Map<String, dynamic>)).where((p) => p.isOwner).toList();
      } catch (e) {
        _showError(e);
        return;
      }
      if (!mounted) return;
      if (owned.isEmpty) {
        // Reminders are added to a pet you own; with none, say what to do first.
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(l10n.homeNoPets)));
        return;
      }
      pet = owned.length == 1
          ? owned.first
          : await showModalBottomSheet<Pet>(
              context: context,
              builder: (context) => SafeArea(
                child: ListView(
                  shrinkWrap: true,
                  children: [
                    ListTile(title: Text(l10n.remChoosePet, style: Theme.of(context).textTheme.titleMedium)),
                    for (final p in owned)
                      ListTile(
                        leading: const Icon(Icons.pets),
                        title: Text(p.name),
                        onTap: () => Navigator.pop(context, p),
                      ),
                  ],
                ),
              ),
            );
    }
    if (pet == null || !mounted) return;
    await Navigator.push(context, MaterialPageRoute(builder: (_) => ReminderFormScreen(pet: pet!)));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final store = context.watch<RemindersStore>();
    final groups = store.groups(petId: widget.pet?.id);
    final onePet = widget.pet != null;
    // On one pet's screen the pet decides; across pets, owning any of them is enough.
    final canAdd = onePet ? widget.pet!.isOwner : (!store.loaded || store.reminders.isEmpty || store.reminders.any((r) => r.canEdit));

    List<Widget> section(String title, List<Reminder> items, {bool overdue = false}) => [
          if (items.isNotEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
              child: Text(
                title,
                style: theme.textTheme.titleSmall?.copyWith(color: overdue ? theme.colorScheme.error : null),
              ),
            ),
          for (final r in items)
            ReminderTile(
              reminder: r,
              overdue: overdue,
              showPet: !onePet,
              onDone: _busy.contains(r.id) ? null : () => _done(r),
              onTap: r.canEdit ? () => _edit(r) : null,
            ),
        ];

    Widget body;
    if (!store.loaded) {
      body = const Center(child: CircularProgressIndicator());
    } else if (groups.all.isEmpty) {
      // Pulling down retries, also after a failed load.
      body = RefreshIndicator(
        onRefresh: store.load,
        child: ListView(
          children: [
            Padding(
              padding: const EdgeInsets.all(32),
              child: Center(child: Text(store.error != null ? errorText(l10n, store.error!) : l10n.remNone)),
            ),
          ],
        ),
      );
    } else {
      body = RefreshIndicator(
        onRefresh: store.load,
        child: ListView(
          padding: const EdgeInsets.only(bottom: 96),
          children: [
            ...section(l10n.remOverdue, groups.overdue, overdue: true),
            ...section(l10n.remToday, groups.today),
            ...section(l10n.remUpcoming, groups.upcoming),
          ],
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(title: Text(onePet ? '${l10n.reminders} · ${widget.pet!.name}' : l10n.reminders)),
      body: body,
      floatingActionButton: canAdd
          ? FloatingActionButton.extended(
              onPressed: _add,
              icon: const Icon(Icons.add_alert_outlined),
              label: Text(l10n.remAdd),
            )
          : null,
    );
  }
}
