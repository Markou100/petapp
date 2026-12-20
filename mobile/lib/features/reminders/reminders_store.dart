import 'package:flutter/foundation.dart';

import '../timeline/timeline_models.dart' show dayText;
import 'notification_plan.dart';
import 'reminder_models.dart';
import 'reminders_api.dart';

/// The reminders of every pet the person shares, kept in one place for the home
/// screen and the reminders screens. Each time it loads, the phone's notifications
/// are rescheduled from what it loaded, so they never depend on a screen being opened.
class RemindersStore extends ChangeNotifier {
  final Future<void> Function(List<PlannedNotification> plan) _schedule;
  final DateTime Function() _clock;

  RemindersStore({
    required Future<void> Function(List<PlannedNotification> plan) schedule,
    DateTime Function() clock = DateTime.now,
  })  : _schedule = schedule,
        _clock = clock;

  List<Reminder> _reminders = [];
  bool _loaded = false;
  Object? _error;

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
    try {
      _reminders = await RemindersApi.list();
      _error = null;
      _loaded = true;
      notifyListeners();
      try {
        await _schedule(planNotifications(_reminders, _clock()));
      } catch (_) {
        // The list is still right even if the phone refused to schedule.
      }
    } catch (e) {
      _error = e;
      _loaded = true;
      notifyListeners();
    }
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

  /// Forgets everything and cancels this phone's notifications. Called on sign-out,
  /// so one person's reminders never fire for whoever signs in next.
  Future<void> clear() async {
    if (!_loaded && _reminders.isEmpty) return;
    _reminders = [];
    _loaded = false;
    _error = null;
    notifyListeners();
    try {
      await _schedule(const []);
    } catch (_) {
      // Nothing more to do if the phone refuses.
    }
  }
}
