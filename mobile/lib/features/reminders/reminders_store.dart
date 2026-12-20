import 'dart:convert';

import 'package:flutter/widgets.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:provider/provider.dart';

import '../timeline/timeline_models.dart' show dayText;
import 'notification_plan.dart';
import 'reminder_models.dart';
import 'reminders_api.dart';

const snoozeFor = Duration(hours: 1);

/// The reminders of every pet the person shares, kept in one place for the home
/// screen and the reminders screens. Each time it loads, the phone's notifications
/// are rescheduled from what it loaded, so they never depend on a screen being opened.
class RemindersStore extends ChangeNotifier {
  final Future<void> Function(List<PlannedNotification> plan) _schedule;
  final DateTime Function() _clock;
  final Future<Map<String, DateTime>> Function() _readSnoozes;
  final Future<void> Function(Map<String, DateTime>) _writeSnoozes;

  RemindersStore({
    required Future<void> Function(List<PlannedNotification> plan) schedule,
    DateTime Function() clock = DateTime.now,
    Future<Map<String, DateTime>> Function()? readSnoozes,
    Future<void> Function(Map<String, DateTime>)? writeSnoozes,
  })  : _schedule = schedule,
        _clock = clock,
        _readSnoozes = readSnoozes ?? _readStoredSnoozes,
        _writeSnoozes = writeSnoozes ?? _writeStoredSnoozes;

  List<Reminder> _reminders = [];
  bool _loaded = false;
  Object? _error;

  /// Goes up on every load and on sign-out; an answer from an older request is ignored.
  int _generation = 0;
  bool _signedOutHandled = false;

  /// Scheduling runs one at a time, in the order it was asked for.
  Future<void> _scheduling = Future.value();

  List<Reminder> get reminders => _reminders;
  bool get loaded => _loaded;

  /// The last load's failure, or null. What was loaded before stays shown.
  Object? get error => _error;

  DateTime get now => _clock();

  ReminderGroups groups({String? petId}) => groupReminders(
        petId == null ? _reminders : _reminders.where((r) => r.petId == petId).toList(),
        _clock(),
      );

  Future<void> load() async {
    final generation = ++_generation;
    _signedOutHandled = false;
    try {
      final fetched = await RemindersApi.list();
      // Signed out, or a newer load started, while this one was on its way.
      if (generation != _generation) return;
      _reminders = fetched;
      _error = null;
      _loaded = true;
      notifyListeners();
      await _replan(generation);
    } catch (e) {
      if (generation != _generation) return;
      _error = e;
      _loaded = true;
      notifyListeners();
    }
  }

  /// Reschedules the phone's notifications from the current list and snoozes.
  Future<void> _replan(int generation) {
    return _scheduling = _scheduling.then((_) async {
      if (generation != _generation) return;
      try {
        final stored = await _readSnoozes();
        final result = planWithSnoozes(_reminders, _clock(), stored);
        if (result.snoozes.length != stored.length) await _writeSnoozes(result.snoozes);
        if (generation != _generation) return;
        await _schedule(result.plan);
      } catch (_) {
        // The list is still right even if the phone refused to schedule.
      }
    });
  }

  /// Marks a reminder done and reloads. A reminder someone else already did is not a failure.
  Future<void> markDone(Reminder reminder) async {
    if (reminder.nextDue == null) return;
    await markDoneById(reminder.id, dayText(reminder.nextDue!));
  }

  Future<void> markDoneById(String id, String dueOn) async {
    await RemindersApi.done(id, dueOn);
    await load();
  }

  /// Postpones the notification for this occurrence by an hour, on this phone only.
  /// It is remembered, so refreshing the list does not lose it.
  Future<void> snooze(String payload) async {
    if (parsePayload(payload) == null) return;
    final snoozes = {...await _readSnoozes(), payload: _clock().add(snoozeFor)};
    await _writeSnoozes(snoozes);
    if (!_loaded) {
      await load();
    } else {
      await _replan(_generation);
    }
  }

  /// Forgets everything and cancels this phone's notifications. Called on sign-out,
  /// so one person's reminders never fire for whoever signs in next. A load still on
  /// its way is ignored when it arrives.
  Future<void> clear() async {
    _generation++;
    final hadData = _loaded || _reminders.isNotEmpty;
    _reminders = [];
    _loaded = false;
    _error = null;
    if (hadData) notifyListeners();

    // The phone may still hold notifications from before the app was last closed, so
    // they are cancelled even if nothing was loaded this time. Once per sign-out.
    if (_signedOutHandled) return;
    _signedOutHandled = true;
    await (_scheduling = _scheduling.then((_) async {
      try {
        await _writeSnoozes(const {});
        await _schedule(const []);
      } catch (_) {
        // Nothing more to do if the phone refuses.
      }
    }));
  }
}

const _snoozeStorage = FlutterSecureStorage();
const _snoozeKey = 'reminder_snoozes';

Future<Map<String, DateTime>> _readStoredSnoozes() async {
  try {
    final raw = await _snoozeStorage.read(key: _snoozeKey);
    if (raw == null) return {};
    final decoded = jsonDecode(raw) as Map<String, dynamic>;
    return {
      for (final entry in decoded.entries)
        if (DateTime.tryParse(entry.value.toString()) != null) entry.key: DateTime.parse(entry.value.toString()),
    };
  } catch (_) {
    return {};
  }
}

Future<void> _writeStoredSnoozes(Map<String, DateTime> snoozes) async {
  try {
    await _snoozeStorage.write(
      key: _snoozeKey,
      value: jsonEncode({for (final entry in snoozes.entries) entry.key: entry.value.toIso8601String()}),
    );
  } catch (_) {
    // A snooze that cannot be remembered still fires unless the list is refreshed first.
  }
}

/// Reloads the reminders after something elsewhere changed them, such as a timeline
/// entry's next-due date. Does nothing where no store is provided.
void refreshReminders(BuildContext context) {
  context.read<RemindersStore?>()?.load();
}
