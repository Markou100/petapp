import '../timeline/timeline_models.dart' show dayText, parseDay;
import 'reminder_models.dart';

/// One notification the phone should raise.
class PlannedNotification {
  final int id;
  final String reminderId;
  final DateTime when;
  final String title;
  final String body;

  /// Carried by the notification so its buttons know what they act on: `<reminder id>|<due date>`.
  final String payload;

  const PlannedNotification({
    required this.id,
    required this.reminderId,
    required this.when,
    required this.title,
    required this.body,
    required this.payload,
  });
}

/// A number for a reminder's notification that is the same every time for the same
/// reminder, so rescheduling replaces it, and fits what both phone systems accept.
int notificationIdFor(String reminderId) {
  var hash = 0x811c9dc5;
  for (final unit in reminderId.codeUnits) {
    hash ^= unit;
    hash = (hash * 0x01000193) & 0xffffffff;
  }
  return hash % 0x7ffffffe;
}

String payloadOf(Reminder reminder) => '${reminder.id}|${dayText(reminder.nextDue!)}';

/// What to schedule for these reminders: one notification for each that is still
/// to come. Overdue and finished reminders get none; they are shown in the app.
List<PlannedNotification> planNotifications(List<Reminder> reminders, DateTime now) =>
    planWithSnoozes(reminders, now, const {}).plan;

/// The plan, taking snoozes into account, and the snoozes still worth keeping.
///
/// [snoozes] maps a notification's payload (reminder and occurrence) to the moment it
/// was postponed to. A snoozed occurrence is raised at that moment instead. A snooze
/// is dropped once its moment has passed, or once the reminder has moved on to
/// another occurrence (it was done) or no longer exists.
({List<PlannedNotification> plan, Map<String, DateTime> snoozes}) planWithSnoozes(
  List<Reminder> reminders,
  DateTime now,
  Map<String, DateTime> snoozes,
) {
  final plan = <PlannedNotification>[];
  final kept = <String, DateTime>{};
  final usedIds = <int>{};

  // Ids are handed out in a fixed order so the same reminder keeps the same number.
  final ordered = reminders.where((r) => r.nextDue != null).toList()..sort((a, b) => a.id.compareTo(b.id));

  for (final reminder in ordered) {
    final payload = payloadOf(reminder);
    final snoozedTo = snoozes[payload];
    DateTime? when;
    if (snoozedTo != null && snoozedTo.isAfter(now)) {
      when = snoozedTo;
      kept[payload] = snoozedTo;
    } else if (reminder.dueMoment!.isAfter(now)) {
      when = reminder.dueMoment;
    }
    if (when == null) continue;

    // Two ids can, rarely, hash to the same number; the second takes the next free one.
    var id = notificationIdFor(reminder.id);
    while (!usedIds.add(id)) {
      id = (id + 1) % 0x7ffffffe;
    }

    plan.add(PlannedNotification(
      id: id,
      reminderId: reminder.id,
      when: when,
      title: reminder.title,
      body: reminder.petName,
      payload: payload,
    ));
  }

  plan.sort((a, b) => a.when.compareTo(b.when));
  return (plan: plan, snoozes: kept);
}

/// The reminder id and due date a notification carries, or null when it carries neither.
(String, String)? parsePayload(String? payload) {
  final parts = payload?.split('|') ?? const [];
  if (parts.length != 2 || parts[0].isEmpty || parseDay(parts[1]) == null) return null;
  return (parts[0], parts[1]);
}

/// Acts on a notification's button. A plain tap, or a notification we do not
/// recognise, does nothing here: the app simply opens.
Future<void> handleNotificationAction({
  required String? actionId,
  required String? payload,
  required Future<void> Function(String reminderId, String dueOn) markDone,
  required Future<void> Function(String payload) snooze,
}) async {
  final parsed = parsePayload(payload);
  if (parsed == null) return;
  if (actionId == 'done') {
    await markDone(parsed.$1, parsed.$2);
  } else if (actionId == 'snooze') {
    await snooze(payload!);
  }
}
