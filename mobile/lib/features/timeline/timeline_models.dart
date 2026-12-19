import 'package:flutter/material.dart';
import 'package:petapp/l10n/app_localizations.dart';

const entryTypes = ['vaccination', 'vet_visit', 'medication', 'weight', 'document', 'note'];
const _typesWithNextDue = ['vaccination', 'medication'];

bool typeHasNextDue(String type) => _typesWithNextDue.contains(type);

/// A calendar date from the server ("2026-01-10"), read without shifting it by a time zone.
DateTime? parseDay(dynamic value) {
  if (value is! String || value.length < 10) return null;
  final parts = value.substring(0, 10).split('-').map(int.tryParse).toList();
  if (parts.length != 3 || parts.contains(null)) return null;
  return DateTime(parts[0]!, parts[1]!, parts[2]!);
}

String dayText(DateTime date) =>
    '${date.year.toString().padLeft(4, '0')}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';

/// A weight typed by a person: digits with a dot or a comma, between 0.01 and 500
/// once rounded to the two decimals the server stores. Anything else is null.
double? parseWeight(String? text) {
  final trimmed = text?.trim() ?? '';
  if (!RegExp(r'^\d+([.,]\d+)?$').hasMatch(trimmed)) return null;
  final value = double.tryParse(trimmed.replaceAll(',', '.'));
  if (value == null) return null;
  final rounded = (value * 100).round() / 100;
  return rounded >= 0.01 && rounded <= 500 ? rounded : null;
}

class TimelineFile {
  final String id;
  final String url;
  final String mime;
  final String? name;

  const TimelineFile({required this.id, required this.url, required this.mime, this.name});

  bool get isImage => mime.startsWith('image/');

  factory TimelineFile.fromJson(Map<String, dynamic> json) => TimelineFile(
        id: json['id'],
        url: json['url'],
        mime: json['mime'] ?? 'application/octet-stream',
        name: json['name'],
      );
}

class TimelineEntry {
  final String id;
  final String petId;
  final String type;
  final DateTime date;
  final String? title;
  final String? notes;
  final double? weightKg;
  final DateTime? nextDue;
  final List<TimelineFile> files;

  const TimelineEntry({
    required this.id,
    required this.petId,
    required this.type,
    required this.date,
    this.title,
    this.notes,
    this.weightKg,
    this.nextDue,
    this.files = const [],
  });

  factory TimelineEntry.fromJson(Map<String, dynamic> json) => TimelineEntry(
        id: json['id'],
        petId: json['pet_id'],
        type: json['type'],
        date: parseDay(json['entry_date']) ?? DateTime(1970),
        title: json['title'],
        notes: json['notes'],
        weightKg: json['weight_kg'] == null ? null : double.tryParse(json['weight_kg'].toString()),
        nextDue: parseDay(json['next_due_date']),
        files: [
          for (final f in (json['files'] as List? ?? const [])) TimelineFile.fromJson(f as Map<String, dynamic>),
        ],
      );
}

String? _text(String? value) {
  final trimmed = value?.trim() ?? '';
  return trimmed.isEmpty ? null : trimmed;
}

/// The body sent to create or change an entry: only the fields its type has,
/// with `null` for an optional field left empty so the server clears it.
Map<String, dynamic> entryRequest({
  required String type,
  required DateTime date,
  String? title,
  String? notes,
  String? weightKg,
  DateTime? nextDue,
}) {
  return {
    'type': type,
    'entry_date': dayText(date),
    if (type != 'weight') 'title': _text(title),
    'notes': _text(notes),
    if (type == 'weight') 'weight_kg': parseWeight(weightKg),
    if (typeHasNextDue(type)) 'next_due_date': nextDue == null ? null : dayText(nextDue),
  };
}

enum EntryProblem { titleNeeded, weightNeeded, nextDueBeforeDate }

/// What stops an entry from being saved, or null when it is fine.
EntryProblem? entryProblem({
  required String type,
  required DateTime date,
  required String title,
  required String weightKg,
  DateTime? nextDue,
}) {
  if (type == 'weight') {
    if (parseWeight(weightKg) == null) return EntryProblem.weightNeeded;
  } else if (title.trim().isEmpty) {
    return EntryProblem.titleNeeded;
  }
  if (typeHasNextDue(type) && nextDue != null && nextDue.isBefore(date)) return EntryProblem.nextDueBeforeDate;
  return null;
}

String typeName(AppLocalizations l10n, String type) {
  switch (type) {
    case 'vaccination':
      return l10n.typeVaccination;
    case 'vet_visit':
      return l10n.typeVetVisit;
    case 'medication':
      return l10n.typeMedication;
    case 'weight':
      return l10n.typeWeight;
    case 'document':
      return l10n.typeDocument;
    default:
      return l10n.typeNote;
  }
}

IconData typeIcon(String type) {
  switch (type) {
    case 'vaccination':
      return Icons.vaccines;
    case 'vet_visit':
      return Icons.local_hospital_outlined;
    case 'medication':
      return Icons.medication_outlined;
    case 'weight':
      return Icons.monitor_weight_outlined;
    case 'document':
      return Icons.description_outlined;
    default:
      return Icons.sticky_note_2_outlined;
  }
}
