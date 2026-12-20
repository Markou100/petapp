import 'package:flutter/material.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:provider/provider.dart';

import '../../core/api_client.dart';
import '../../core/api_errors.dart';
import '../../core/authed_image.dart';
import '../cards/occasions.dart';
import '../cards/share_card_screen.dart';
import '../pets/add_pet_screen.dart';
import '../pets/pet_detail_screen.dart';
import '../pets/pet_model.dart';
import '../reminders/reminder_models.dart';
import '../reminders/reminder_tile.dart';
import '../reminders/reminders_screen.dart';
import '../reminders/reminders_store.dart';

/// The first screen: the person's pets and what is coming up for them.
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  static const _comingUpLimit = 5;

  List<Pet> _pets = [];
  bool _petsLoaded = false;
  Object? _petsError;
  final _busy = <String>{};

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _refresh());
  }

  Future<void> _refresh() async {
    if (!mounted) return;
    final store = context.read<RemindersStore>();
    await Future.wait([_loadPets(), store.load()]);
  }

  Future<void> _loadPets() async {
    try {
      final data = await ApiClient.get('/pets');
      if (!mounted) return;
      setState(() {
        _pets = (data as List).map((e) => Pet.fromJson(e as Map<String, dynamic>)).toList();
        _petsError = null;
      });
    } catch (e) {
      if (mounted) setState(() => _petsError = e);
    } finally {
      if (mounted) setState(() => _petsLoaded = true);
    }
  }

  Future<void> _open(Widget screen) async {
    await Navigator.push(context, MaterialPageRoute(builder: (_) => screen));
    _refresh();
  }

  Future<void> _done(Reminder reminder) async {
    if (!_busy.add(reminder.id)) return;
    setState(() {});
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    try {
      await context.read<RemindersStore>().markDone(reminder);
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorText(l10n, e))));
    } finally {
      _busy.remove(reminder.id);
      if (mounted) setState(() {});
    }
  }

  Widget _petAvatar(Pet pet, ThemeData theme) {
    final initial = Text(pet.name.isEmpty ? '?' : pet.name.characters.first.toUpperCase());
    return Padding(
      padding: const EdgeInsets.only(right: 16),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: () => _open(PetDetailScreen(pet: pet)),
        child: SizedBox(
          width: 72,
          child: Column(
            children: [
              Opacity(
                opacity: pet.hasPassedAway ? 0.6 : 1,
                child: CircleAvatar(
                  radius: 30,
                  backgroundColor: theme.colorScheme.primaryContainer,
                  child: pet.photoUrl == null
                      ? initial
                      : ClipOval(child: SizedBox.expand(child: AuthedImage(pet.photoUrl!, placeholder: Center(child: initial), cacheWidth: imageCacheWidth(context, 72)))),
                ),
              ),
              const SizedBox(height: 6),
              Text(pet.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: theme.textTheme.bodySmall),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final store = context.watch<RemindersStore>();
    final groups = store.groups();
    final overdueIds = groups.overdue.map((r) => r.id).toSet();
    final comingUp = groups.all.take(_comingUpLimit).toList();

    Widget heading(String text, {Widget? trailing}) => Padding(
          padding: const EdgeInsets.fromLTRB(16, 20, 8, 8),
          child: Row(
            children: [
              Expanded(child: Text(text, style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w600))),
              if (trailing != null) trailing,
            ],
          ),
        );

    return Scaffold(
      appBar: AppBar(title: Text(l10n.appTitle)),
      body: RefreshIndicator(
        onRefresh: _refresh,
        child: ListView(
          padding: const EdgeInsets.only(bottom: 24),
          children: [
            // A birthday or an anniversary today: offer the card.
            for (final pet in _pets)
              for (final occasion in occasionsToday(pet, DateTime.now()))
                Card(
                  margin: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                  color: theme.colorScheme.secondaryContainer,
                  child: ListTile(
                    leading: const Icon(Icons.cake_outlined),
                    title: Text(occasion.kind == OccasionKind.birthday ? l10n.cardPromptBirthday(pet.name) : l10n.cardPromptAnniversary(pet.name)),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => _open(ShareCardScreen(pet: pet, occasion: occasion)),
                  ),
                ),
            heading(l10n.homeYourPets),
            if (!_petsLoaded)
              const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()))
            else if (_pets.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Text(_petsError != null ? errorText(l10n, _petsError!) : l10n.homeNoPets),
              ),
            SizedBox(
              height: 100,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                children: [
                  for (final pet in _pets) _petAvatar(pet, theme),
                  SizedBox(
                    width: 72,
                    child: Column(
                      children: [
                        IconButton.filledTonal(
                          iconSize: 28,
                          padding: const EdgeInsets.all(16),
                          icon: const Icon(Icons.add),
                          tooltip: l10n.addPet,
                          onPressed: () => _open(const AddPetScreen()),
                        ),
                        const SizedBox(height: 2),
                        Text(l10n.addPet, maxLines: 1, overflow: TextOverflow.ellipsis, style: theme.textTheme.bodySmall),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            heading(
              l10n.remUpcoming,
              trailing: TextButton(onPressed: () => _open(const RemindersScreen()), child: Text(l10n.remSeeAll)),
            ),
            if (!store.loaded)
              const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()))
            else if (comingUp.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Text(store.error != null ? errorText(l10n, store.error!) : l10n.remNothingComing),
              ),
            for (final reminder in comingUp)
              ReminderTile(
                reminder: reminder,
                overdue: overdueIds.contains(reminder.id),
                onDone: _busy.contains(reminder.id) ? null : () => _done(reminder),
              ),
          ],
        ),
      ),
    );
  }
}
