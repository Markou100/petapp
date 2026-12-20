import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:provider/provider.dart';

import '../../core/api_client.dart';
import '../../core/api_errors.dart';
import '../../core/app_icon.dart';
import '../../core/app_theme.dart';
import '../../core/authed_image.dart';
import '../auth/auth_provider.dart';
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

  /// A pet as a card: its photo (or a picture of its kind), its name, and what it is.
  Widget _petCard(Pet pet, int index, AppLocalizations l10n, ThemeData theme) {
    const tints = [AppColors.tintPeach, AppColors.tintBlue, AppColors.tintLilac, AppColors.tintYellow];
    final first = index == 0;
    final years = pet.dateOfBirth == null ? null : DateTime.now().difference(pet.dateOfBirth!).inDays ~/ 365;
    // Short enough to fit the card whatever the breed is called.
    final about = [speciesName(l10n, pet.species), if (years != null) l10n.petYears(years)].join(' · ');
    final picture = pet.photoUrl == null
        ? AppIcon(petIcon(pet.species), size: 76)
        : ClipOval(
            child: SizedBox(
              width: 72,
              height: 72,
              child: AuthedImage(pet.photoUrl!, placeholder: AppIcon(petIcon(pet.species), size: 72), cacheWidth: imageCacheWidth(context, 72)),
            ),
          );
    return Padding(
      padding: const EdgeInsets.only(right: 12),
      child: Opacity(
        opacity: pet.hasPassedAway ? 0.6 : 1,
        child: Material(
          color: first ? AppColors.green : tints[index % tints.length],
          borderRadius: BorderRadius.circular(24),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: () => _open(PetDetailScreen(pet: pet)),
            child: Ink(
              decoration: first ? const BoxDecoration(gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [AppColors.greenLight, AppColors.green])) : null,
              child: SizedBox(
                width: 158,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 14, 12, 14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      SizedBox(height: 78, child: Align(alignment: Alignment.centerLeft, child: picture)),
                      const Spacer(),
                      Text(pet.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: theme.textTheme.headlineSmall?.copyWith(color: first ? Colors.white : AppColors.ink)),
                      Text(about, maxLines: 1, overflow: TextOverflow.ellipsis, style: theme.textTheme.bodySmall?.copyWith(fontWeight: FontWeight.w600, color: first ? const Color(0xFFCFE6DB) : AppColors.muted)),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  String _greeting(AppLocalizations l10n) {
    final hour = DateTime.now().hour;
    final greeting = hour < 12 ? l10n.homeMorning : (hour < 18 ? l10n.homeAfternoon : l10n.homeEvening);
    final name = (context.watch<AuthProvider?>()?.user?['name'] as String?)?.trim() ?? '';
    return name.isEmpty ? greeting : l10n.homeGreetingName(greeting, name.split(' ').first);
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
          padding: const EdgeInsets.fromLTRB(20, 22, 8, 8),
          child: Row(
            children: [
              Expanded(child: Text(text, style: theme.textTheme.titleLarge)),
              if (trailing != null) trailing,
            ],
          ),
        );
    final locale = Localizations.localeOf(context).toLanguageTag();

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: RefreshIndicator(
          onRefresh: _refresh,
          child: ListView(
            padding: const EdgeInsets.only(bottom: 32),
            children: [
              // The top of the screen is for reading; everything to press sits lower down.
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(toBeginningOfSentenceCase(DateFormat.MMMMEEEEd(locale).format(DateTime.now())) ?? '', style: theme.textTheme.bodyMedium?.copyWith(color: AppColors.muted, fontWeight: FontWeight.w600)),
                    const SizedBox(height: 2),
                    Text(_greeting(l10n), style: theme.textTheme.headlineLarge),
                  ],
                ),
              ),
              // A birthday or an anniversary today: offer the card.
              for (final pet in _pets)
                for (final occasion in occasionsToday(pet, DateTime.now()))
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 14, 16, 0),
                    child: Material(
                      color: AppColors.tintYellow,
                      borderRadius: BorderRadius.circular(20),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(20),
                        onTap: () => _open(ShareCardScreen(pet: pet, occasion: occasion)),
                        child: Padding(
                          padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
                          child: Row(children: [
                            AppIcon(occasion.kind == OccasionKind.birthday ? 'cake' : 'gift', size: 40),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Text(
                                occasion.kind == OccasionKind.birthday ? l10n.cardPromptBirthday(pet.name) : l10n.cardPromptAnniversary(pet.name),
                                style: theme.textTheme.titleSmall,
                              ),
                            ),
                            const Icon(Icons.chevron_right, color: AppColors.amber),
                          ]),
                        ),
                      ),
                    ),
                  ),
              heading(l10n.homeYourPets),
              if (!_petsLoaded)
                const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()))
              else if (_pets.isEmpty)
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
                  child: Text(_petsError != null ? errorText(l10n, _petsError!) : l10n.homeNoPets),
                ),
              SizedBox(
                height: 176,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  children: [
                    for (var i = 0; i < _pets.length; i++) _petCard(_pets[i], i, l10n, theme),
                    Material(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(24),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(24),
                        onTap: () => _open(const AddPetScreen()),
                        child: SizedBox(
                          width: 112,
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Container(
                                width: 52,
                                height: 52,
                                decoration: const BoxDecoration(color: AppColors.tintGreen, shape: BoxShape.circle),
                                child: const Icon(Icons.add, color: AppColors.green, size: 28),
                              ),
                              const SizedBox(height: 10),
                              Padding(
                                padding: const EdgeInsets.symmetric(horizontal: 8),
                                child: Text(l10n.addPet, maxLines: 2, textAlign: TextAlign.center, overflow: TextOverflow.ellipsis, style: theme.textTheme.titleSmall),
                              ),
                            ],
                          ),
                        ),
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
                  padding: const EdgeInsets.symmetric(horizontal: 20),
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
      ),
    );
  }
}
