import 'package:flutter/material.dart';
import 'package:petapp/l10n/app_localizations.dart';

import '../../core/api_client.dart';
import '../../core/api_errors.dart';
import '../../core/authed_image.dart';
import '../profile/settings_screen.dart';
import 'add_pet_screen.dart';
import 'join_pet_screen.dart';
import 'pet_detail_screen.dart';
import 'pet_model.dart';

/// Every pet the person owns or shares.
class PetsScreen extends StatefulWidget {
  const PetsScreen({super.key});

  @override
  State<PetsScreen> createState() => _PetsScreenState();
}

class _PetsScreenState extends State<PetsScreen> {
  List<Pet> _pets = [];
  bool _isLoading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadPets();
  }

  Future<void> _loadPets() async {
    setState(() => _isLoading = true);
    try {
      final data = await ApiClient.get('/pets');
      if (!mounted) return;
      setState(() {
        _pets = (data as List).map((e) => Pet.fromJson(e as Map<String, dynamic>)).toList();
        _error = null;
      });
    } catch (e) {
      // Looked up here, not before the request: this also runs from initState, where it is not yet available.
      if (mounted) setState(() => _error = errorText(AppLocalizations.of(context), e));
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _open(Widget screen) async {
    await Navigator.push(context, MaterialPageRoute(builder: (_) => screen));
    if (mounted) _loadPets();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);

    Widget body;
    if (_isLoading && _pets.isEmpty) {
      body = const Center(child: CircularProgressIndicator());
    } else if (_error != null && _pets.isEmpty) {
      body = Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(_error!)));
    } else if (_pets.isEmpty) {
      body = Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(l10n.noPetsYet)));
    } else {
      body = RefreshIndicator(
        onRefresh: _loadPets,
        child: ListView.builder(
          itemCount: _pets.length,
          itemBuilder: (context, index) {
            final pet = _pets[index];
            final initial = Text(pet.name.isEmpty ? '?' : pet.name.characters.first.toUpperCase());
            return Opacity(
              opacity: pet.hasPassedAway ? 0.6 : 1,
              child: ListTile(
                leading: CircleAvatar(
                  child: pet.photoUrl == null
                      ? initial
                      : ClipOval(child: SizedBox.expand(child: AuthedImage(pet.photoUrl!, placeholder: Center(child: initial), cacheWidth: imageCacheWidth(context, 72)))),
                ),
                title: Text(pet.name),
                subtitle: Text([
                  speciesName(l10n, pet.species),
                  if (pet.breed != null) pet.breed!,
                  if (!pet.isOwner) l10n.sharedWithYou,
                  if (pet.hasPassedAway) l10n.passedAway,
                ].join(' · ')),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => _open(PetDetailScreen(pet: pet)),
              ),
            );
          },
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.myPets),
        actions: [
          IconButton(
            icon: const Icon(Icons.group_add_outlined),
            tooltip: l10n.joinPet,
            onPressed: () => _open(const JoinPetScreen()),
          ),
          IconButton(
            icon: const Icon(Icons.settings),
            tooltip: l10n.settings,
            onPressed: () => _open(const SettingsScreen()),
          ),
        ],
      ),
      body: body,
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _open(const AddPetScreen()),
        icon: const Icon(Icons.add),
        label: Text(l10n.addPet),
        backgroundColor: theme.colorScheme.primary,
        foregroundColor: theme.colorScheme.onPrimary,
      ),
    );
  }
}
