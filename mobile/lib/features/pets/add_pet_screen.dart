import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:petapp/l10n/app_localizations.dart';

import '../../core/api_client.dart';
import '../../core/api_errors.dart';
import '../../core/navigation.dart';
import 'pet_model.dart';

/// The form for a new pet, or for changing one.
class AddPetScreen extends StatefulWidget {
  final Pet? pet;

  const AddPetScreen({super.key, this.pet});

  @override
  State<AddPetScreen> createState() => _AddPetScreenState();
}

class _AddPetScreenState extends State<AddPetScreen> {
  final _formKey = GlobalKey<FormState>();
  late final _name = TextEditingController(text: widget.pet?.name);
  late final _breed = TextEditingController(text: widget.pet?.breed);
  late final _colour = TextEditingController(text: widget.pet?.colour);
  late final _weight =
      TextEditingController(text: widget.pet?.weightKg?.toString());
  late final _microchip = TextEditingController(text: widget.pet?.microchip);
  late final _notes = TextEditingController(text: widget.pet?.notes);

  late String _species = widget.pet?.species ?? 'dog';
  late String? _sex = widget.pet?.sex;
  late bool? _neutered = widget.pet?.neutered;
  late DateTime? _dateOfBirth = widget.pet?.dateOfBirth;
  late DateTime? _joinedOn = widget.pet?.joinedOn;
  late DateTime? _deceasedAt = widget.pet?.deceasedAt;
  late bool _passedAway = widget.pet?.hasPassedAway ?? false;

  bool _isLoading = false;
  String? _error;

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    final l10n = AppLocalizations.of(context);
    setState(() {
      _isLoading = true;
      _error = null;
    });

    final body = petRequest(
      name: _name.text,
      species: _species,
      breed: _breed.text,
      sex: _sex,
      colour: _colour.text,
      neutered: _neutered,
      dateOfBirth: _dateOfBirth,
      joinedOn: _joinedOn,
      weightKg: _weight.text,
      initialWeightKg: widget.pet?.weightKg?.toString(),
      microchip: _microchip.text,
      notes: _notes.text,
      deceasedAt: _passedAway
          ? (_deceasedAt ?? DateUtils.dateOnly(DateTime.now()))
          : null,
    );

    try {
      final saved = widget.pet == null
          ? await ApiClient.post('/pets', body)
          : await ApiClient.put('/pets/${widget.pet!.id}', body);
      if (mounted) popIfCurrent(context, saved is Map<String, dynamic> ? Pet.fromJson(saved) : null);
    } catch (e) {
      if (mounted) setState(() => _error = errorText(l10n, e));
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<DateTime?> _pickDate(DateTime? current) => showDatePicker(
        context: context,
        initialDate: current ?? DateTime.now(),
        firstDate: DateTime(1990),
        lastDate: DateTime.now(),
      );

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final dateFormat =
        DateFormat.yMMMd(Localizations.localeOf(context).toLanguageTag());
    String dateText(DateTime? date) =>
        date == null ? l10n.notSet : dateFormat.format(date);

    return Scaffold(
      appBar:
          AppBar(title: Text(widget.pet == null ? l10n.addPet : l10n.editPet)),
      body: Form(
        key: _formKey,
        // Not a lazy list: every field stays built, so validation covers the ones scrolled out of view.
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextFormField(
                key: const Key('pet-name'),
                controller: _name,
                decoration: InputDecoration(labelText: l10n.petName),
                textCapitalization: TextCapitalization.words,
                validator: (v) => v!.trim().isEmpty ? l10n.fieldRequired : null,
              ),
              const SizedBox(height: 16),
              DropdownButtonFormField<String>(
                initialValue: _species,
                decoration: InputDecoration(labelText: l10n.species),
                items: [
                  for (final s in speciesList)
                    DropdownMenuItem(
                        value: s, child: Text(speciesName(l10n, s))),
                ],
                onChanged: (v) => setState(() => _species = v!),
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _breed,
                decoration: InputDecoration(labelText: l10n.breed),
              ),
              const SizedBox(height: 16),
              DropdownButtonFormField<String?>(
                initialValue: _sex,
                decoration: InputDecoration(labelText: l10n.sex),
                items: [
                  DropdownMenuItem(value: null, child: Text(l10n.notKnown)),
                  DropdownMenuItem(value: 'male', child: Text(l10n.sexMale)),
                  DropdownMenuItem(
                      value: 'female', child: Text(l10n.sexFemale)),
                ],
                onChanged: (v) => setState(() => _sex = v),
              ),
              const SizedBox(height: 16),
              DropdownButtonFormField<bool?>(
                initialValue: _neutered,
                decoration: InputDecoration(labelText: l10n.neutered),
                items: [
                  DropdownMenuItem(value: null, child: Text(l10n.notKnown)),
                  DropdownMenuItem(value: true, child: Text(l10n.yes)),
                  DropdownMenuItem(value: false, child: Text(l10n.no)),
                ],
                onChanged: (v) => setState(() => _neutered = v),
              ),
              const SizedBox(height: 16),
              TextFormField(
                key: const Key('pet-colour'),
                controller: _colour,
                decoration: InputDecoration(labelText: l10n.colour),
              ),
              const SizedBox(height: 8),
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(l10n.dateOfBirth),
                subtitle: Text(dateText(_dateOfBirth)),
                trailing: const Icon(Icons.calendar_today),
                onTap: () async {
                  final picked = await _pickDate(_dateOfBirth);
                  if (picked != null) setState(() => _dateOfBirth = picked);
                },
              ),
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(l10n.joinedOn),
                subtitle: Text(dateText(_joinedOn)),
                trailing: const Icon(Icons.calendar_today),
                onTap: () async {
                  final picked = await _pickDate(_joinedOn);
                  if (picked != null) setState(() => _joinedOn = picked);
                },
              ),
              TextFormField(
              key: const Key('pet-weight'),
              controller: _weight,
              validator: (v) => weightIsValid(v ?? '') ? null : l10n.weightInvalid,
                decoration: InputDecoration(labelText: l10n.weightKg),
                keyboardType:
                    const TextInputType.numberWithOptions(decimal: true),
              ),
              const SizedBox(height: 16),
              TextFormField(
                key: const Key('pet-microchip'),
                controller: _microchip,
                decoration: InputDecoration(
                    labelText: l10n.microchip, helperText: l10n.microchipHint),
                keyboardType: TextInputType.number,
                inputFormatters: [
                  FilteringTextInputFormatter.digitsOnly,
                  LengthLimitingTextInputFormatter(15)
                ],
                validator: (v) =>
                    microchipIsValid(v ?? '') ? null : l10n.microchipInvalid,
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _notes,
                decoration: InputDecoration(labelText: l10n.notes),
                maxLines: 3,
              ),
              const SizedBox(height: 8),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(l10n.passedAway),
                value: _passedAway,
                onChanged: (v) => setState(() => _passedAway = v),
              ),
              if (_passedAway)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(l10n.passedAwayDate),
                  subtitle: Text(dateText(_deceasedAt)),
                  trailing: const Icon(Icons.calendar_today),
                  onTap: () async {
                    final picked = await _pickDate(_deceasedAt);
                    if (picked != null) setState(() => _deceasedAt = picked);
                  },
                ),
              if (_error != null) ...[
                const SizedBox(height: 16),
                Text(_error!, style: const TextStyle(color: Colors.red)),
              ],
              const SizedBox(height: 24),
              FilledButton(
                onPressed: _isLoading ? null : _save,
                child: _isLoading
                    ? const SizedBox(
                        height: 20,
                        width: 20,
                        child: CircularProgressIndicator(strokeWidth: 2))
                    : Text(l10n.save),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  void dispose() {
    for (final c in [_name, _breed, _colour, _weight, _microchip, _notes]) {
      c.dispose();
    }
    super.dispose();
  }
}
