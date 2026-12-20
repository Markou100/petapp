import 'package:flutter/material.dart';
import 'package:petapp/l10n/app_localizations.dart';

import '../timeline/timeline_models.dart' show dayText, parseDay;

const reminderTypes = ['food', 'medication', 'flea_tick', 'deworming', 'grooming', 'vaccination', 'custom'];
const repeatKinds = ['none', 'daily', 'weekly', 'monthly', 'every_n_days'];

class Reminder {
  final String id;
  final String petId;
  final String petName;
  final String role;
  final String type;
  final String title;
  final String? notes;
  final int hour;
  final int minute;
  final String repeatKind;
  final int? repeatEvery;

  /// The day it is next due; null once a reminder that does not repeat is done.
  final DateTime? nextDue;
  final int? foodBagGrams;
  final int? foodDailyGrams;
  final int remindDaysBefore;
  final DateTime? runsOutOn;

  /// True when the reminder follows a timeline entry's next-due date.
  final bool linked;

  const Reminder({
    required this.id,
    required this.petId,
    required this.petName,
    required this.role,
    required this.type,
    required this.title,
    this.notes,
    this.hour = 9,
    this.minute = 0,
    this.repeatKind = 'none',
    this.repeatEvery,
    this.nextDue,
    this.foodBagGrams,
    this.foodDailyGrams,
    this.remindDaysBefore = 3,
    this.runsOutOn,
    this.linked = false,
  });

  bool get canEdit => role == 'owner';

  /// The moment the phone should notify, in the phone's own time.
  DateTime? get dueMoment =>
      nextDue == null ? null : DateTime(nextDue!.year, nextDue!.month, nextDue!.day, hour, minute);

  factory Reminder.fromJson(Map<String, dynamic> json) {
    final time = (json['time_of_day'] as String? ?? '09:00').split(':');
    return Reminder(
      id: json['id'],
      petId: json['pet_id'],
      petName: json['pet_name'] ?? '',
      role: json['role'] ?? 'owner',
      type: json['type'],
      title: json['title'] ?? '',
      notes: json['notes'],
      hour: int.tryParse(time.first) ?? 9,
      minute: time.length > 1 ? int.tryParse(time[1]) ?? 0 : 0,
      repeatKind: json['repeat_kind'] ?? 'none',
      repeatEvery: json['repeat_every'] is int ? json['repeat_every'] as int : null,
      nextDue: parseDay(json['next_due_on']),
      foodBagGrams: json['food_bag_grams'] is int ? json['food_bag_grams'] as int : null,
      foodDailyGrams: json['food_daily_grams'] is int ? json['food_daily_grams'] as int : null,
      remindDaysBefore: json['remind_days_before'] is int ? json['remind_days_before'] as int : 3,
      runsOutOn: parseDay(json['runs_out_on']),
      linked: json['linked'] == true,
    );
  }
}

String? _text(String? value) {
  final trimmed = value?.trim() ?? '';
  return trimmed.isEmpty ? null : trimmed;
}

String timeText(int hour, int minute) => '${hour.toString().padLeft(2, '0')}:${minute.toString().padLeft(2, '0')}';

/// Kilograms typed with a dot or a comma, as whole grams. Null when it is not a weight up to 100 kg.
int? bagGrams(String? kg) {
  final trimmed = kg?.trim() ?? '';
  if (!RegExp(r'^\d+([.,]\d+)?$').hasMatch(trimmed)) return null;
  final value = double.tryParse(trimmed.replaceAll(',', '.'));
  if (value == null) return null;
  final grams = (value * 1000).round();
  return grams >= 1 && grams <= 100000 ? grams : null;
}

int? wholeNumber(String? text) {
  final trimmed = text?.trim() ?? '';
  return RegExp(r'^\d+$').hasMatch(trimmed) ? int.tryParse(trimmed) : null;
}

/// The body sent to create or change a reminder: only the fields its type has.
Map<String, dynamic> reminderRequest({
  required String type,
  required String title,
  String? notes,
  required int hour,
  required int minute,
  DateTime? nextDue,
  String repeatKind = 'none',
  String? repeatEvery,
  String? bagKg,
  String? dailyGrams,
  String? remindDaysBefore,
}) {
  final body = <String, dynamic>{
    'type': type,
    'title': title.trim(),
    'notes': _text(notes),
    'time_of_day': timeText(hour, minute),
  };
  if (type == 'food') {
    // A food reminder has no date of its own: it comes from the bag and the portion.
    body['food_bag_grams'] = bagGrams(bagKg);
    body['food_daily_grams'] = wholeNumber(dailyGrams);
    final days = wholeNumber(remindDaysBefore);
    if (days != null) body['remind_days_before'] = days;
  } else {
    body['next_due_on'] = nextDue == null ? null : dayText(nextDue);
    body['repeat_kind'] = repeatKind;
    body['repeat_every'] = repeatKind == 'every_n_days' ? wholeNumber(repeatEvery) : null;
  }
  return body;
}

/// The fields of [body] that differ from what [original] already has. Sending only
/// these means a save never pushes back a date that someone else has moved on in
/// the meantime, and never resets what the person did not touch.
Map<String, dynamic> reminderChanges(Reminder original, Map<String, dynamic> body) {
  final before = reminderRequest(
    type: original.type,
    title: original.title,
    notes: original.notes,
    hour: original.hour,
    minute: original.minute,
    nextDue: original.nextDue,
    repeatKind: original.repeatKind,
    repeatEvery: original.repeatEvery?.toString(),
    bagKg: original.foodBagGrams == null ? null : (original.foodBagGrams! / 1000).toString(),
    dailyGrams: original.foodDailyGrams?.toString(),
    remindDaysBefore: original.remindDaysBefore.toString(),
  );
  return {
    for (final entry in body.entries)
      if (entry.key != 'type' && entry.value != before[entry.key]) entry.key: entry.value,
  };
}

enum ReminderProblem { titleNeeded, bagNeeded, portionNeeded, portionAboveBag, repeatDaysNeeded }

/// What stops a reminder from being saved, or null when it is fine.
ReminderProblem? reminderProblem({
  required String type,
  required String title,
  required String bagKg,
  required String dailyGrams,
  required String repeatKind,
  required String repeatEvery,
}) {
  if (title.trim().isEmpty) return ReminderProblem.titleNeeded;
  if (type == 'food') {
    final bag = bagGrams(bagKg);
    if (bag == null) return ReminderProblem.bagNeeded;
    final portion = wholeNumber(dailyGrams);
    if (portion == null || portion < 1) return ReminderProblem.portionNeeded;
    if (portion > bag) return ReminderProblem.portionAboveBag;
    return null;
  }
  if (repeatKind == 'every_n_days') {
    final days = wholeNumber(repeatEvery);
    if (days == null || days < 1 || days > 365) return ReminderProblem.repeatDaysNeeded;
  }
  return null;
}

class ReminderGroups {
  final List<Reminder> overdue;
  final List<Reminder> today;
  final List<Reminder> upcoming;

  const ReminderGroups(this.overdue, this.today, this.upcoming);

  List<Reminder> get all => [...overdue, ...today, ...upcoming];
}

/// Splits reminders by when they are due, each group soonest first.
ReminderGroups groupReminders(List<Reminder> reminders, DateTime today) {
  final day = DateTime(today.year, today.month, today.day);
  final dated = reminders.where((r) => r.nextDue != null).toList()
    ..sort((a, b) => a.dueMoment!.compareTo(b.dueMoment!));
  return ReminderGroups(
    dated.where((r) => r.nextDue!.isBefore(day)).toList(),
    dated.where((r) => DateUtils.isSameDay(r.nextDue, day)).toList(),
    dated.where((r) => r.nextDue!.isAfter(day)).toList(),
  );
}

String reminderTypeName(AppLocalizations l10n, String type) {
  switch (type) {
    case 'food':
      return l10n.remTypeFood;
    case 'medication':
      return l10n.remTypeMedication;
    case 'flea_tick':
      return l10n.remTypeFleaTick;
    case 'deworming':
      return l10n.remTypeDeworming;
    case 'grooming':
      return l10n.remTypeGrooming;
    case 'vaccination':
      return l10n.remTypeVaccination;
    default:
      return l10n.remTypeCustom;
  }
}

IconData reminderTypeIcon(String type) {
  switch (type) {
    case 'food':
      return Icons.restaurant;
    case 'medication':
      return Icons.medication_outlined;
    case 'flea_tick':
      return Icons.bug_report_outlined;
    case 'deworming':
      return Icons.healing_outlined;
    case 'grooming':
      return Icons.content_cut;
    case 'vaccination':
      return Icons.vaccines;
    default:
      return Icons.notifications_outlined;
  }
}

String repeatName(AppLocalizations l10n, String kind) {
  switch (kind) {
    case 'daily':
      return l10n.remRepeatDaily;
    case 'weekly':
      return l10n.remRepeatWeekly;
    case 'monthly':
      return l10n.remRepeatMonthly;
    case 'every_n_days':
      return l10n.remRepeatEveryN;
    default:
      return l10n.remRepeatNone;
  }
}

/// How a reminder repeats, in words; null when it does not.
String? repeatText(AppLocalizations l10n, Reminder reminder) {
  if (reminder.repeatKind == 'none') return null;
  if (reminder.repeatKind == 'every_n_days' && reminder.repeatEvery != null) {
    return l10n.remEveryNDays(reminder.repeatEvery!);
  }
  return repeatName(l10n, reminder.repeatKind);
}
