import 'package:petapp/l10n/app_localizations.dart';

import '../timeline/timeline_models.dart' show parseWeight;

const speciesList = ['dog', 'cat', 'rabbit', 'bird', 'rodent', 'reptile', 'fish', 'other'];

/// A calendar date from the server ("2023-05-01"), read without shifting it by a time zone.
DateTime? _date(dynamic value) {
  if (value is! String || value.length < 10) return null;
  final parts = value.substring(0, 10).split('-').map(int.tryParse).toList();
  if (parts.length != 3 || parts.contains(null)) return null;
  return DateTime(parts[0]!, parts[1]!, parts[2]!);
}

String? _dateText(DateTime? date) => date == null
    ? null
    : '${date.year.toString().padLeft(4, '0')}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';

class Pet {
  final String id;
  final String name;
  final String species;
  final String? breed;
  final String? sex;
  final String? colour;
  final bool? neutered;
  final DateTime? dateOfBirth;
  final double? weightKg;
  final String? microchip;
  final String? photoUrl;
  final String? notes;
  final DateTime? deceasedAt;

  /// The day the pet joined the family, for the anniversary card.
  final DateTime? joinedOn;

  /// What the signed-in person is to this pet: `owner` or `carer`.
  final String role;
  final int membersCount;

  Pet({
    required this.id,
    required this.name,
    required this.species,
    this.breed,
    this.sex,
    this.colour,
    this.neutered,
    this.dateOfBirth,
    this.weightKg,
    this.microchip,
    this.photoUrl,
    this.notes,
    this.deceasedAt,
    this.joinedOn,
    this.role = 'owner',
    this.membersCount = 1,
  });

  bool get isOwner => role == 'owner';
  bool get hasPassedAway => deceasedAt != null;

  factory Pet.fromJson(Map<String, dynamic> json) {
    return Pet(
      id: json['id'],
      name: json['name'],
      species: json['species'],
      breed: json['breed'],
      sex: json['sex'],
      colour: json['colour'],
      neutered: json['neutered'] is bool ? json['neutered'] as bool : null,
      dateOfBirth: _date(json['date_of_birth']),
      weightKg: json['weight_kg'] != null ? double.tryParse(json['weight_kg'].toString()) : null,
      microchip: json['microchip'],
      photoUrl: json['photo_url'],
      notes: json['notes'],
      deceasedAt: _date(json['deceased_at']),
      joinedOn: _date(json['joined_on']),
      role: json['role'] is String ? json['role'] as String : 'owner',
      membersCount: json['members_count'] is int ? json['members_count'] as int : 1,
    );
  }
}

String? _text(String? value) {
  final trimmed = value?.trim() ?? '';
  return trimmed.isEmpty ? null : trimmed;
}

/// The body sent to create or change a pet. Optional fields are always present, as
/// `null` when empty, so clearing a field on the form clears it on the server. The
/// weight is the exception: see below.
Map<String, dynamic> petRequest({
  required String name,
  required String species,
  String? breed,
  String? sex,
  String? colour,
  bool? neutered,
  DateTime? dateOfBirth,
  String? weightKg,
  String? initialWeightKg,
  String? microchip,
  String? notes,
  DateTime? deceasedAt,
  DateTime? joinedOn,
}) {
  // A weight is a measurement. It is sent only when the person typed a different one,
  // so saving the form can never push back the number it was opened with.
  final weight = parseWeight(weightKg);
  final weightChanged = weight != null && weight != parseWeight(initialWeightKg);
  return {
    'name': name.trim(),
    'species': species,
    'breed': _text(breed),
    'sex': sex,
    'colour': _text(colour),
    'neutered': neutered,
    'date_of_birth': _dateText(dateOfBirth),
    if (weightChanged) 'weight_kg': weight,
    'microchip': _text(microchip),
    'notes': _text(notes),
    'deceased_at': _dateText(deceasedAt),
    'joined_on': _dateText(joinedOn),
  };
}

/// Empty, or a weight the server will accept.
bool weightIsValid(String value) => value.trim().isEmpty || parseWeight(value) != null;

bool microchipIsValid(String value) {
  final trimmed = value.trim();
  return trimmed.isEmpty || RegExp(r'^[0-9]{15}$').hasMatch(trimmed);
}

String speciesName(AppLocalizations l10n, String species) {
  switch (species) {
    case 'dog':
      return l10n.speciesDog;
    case 'cat':
      return l10n.speciesCat;
    case 'rabbit':
      return l10n.speciesRabbit;
    case 'bird':
      return l10n.speciesBird;
    case 'rodent':
      return l10n.speciesRodent;
    case 'reptile':
      return l10n.speciesReptile;
    case 'fish':
      return l10n.speciesFish;
    default:
      return l10n.speciesOther;
  }
}

String roleName(AppLocalizations l10n, String role) => role == 'owner' ? l10n.roleOwner : l10n.roleCarer;
