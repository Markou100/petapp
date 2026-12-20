import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:timezone/data/latest.dart' as tz_data;
import 'package:timezone/timezone.dart' as tz;

import 'package:petapp/l10n/app_localizations.dart';

import '../features/reminders/notification_plan.dart';

/// What the notification's buttons are called, in the app's language.
class NotificationLabels {
  final String done;
  final String snooze;
  final String channel;

  const NotificationLabels({required this.done, required this.snooze, required this.channel});
}

NotificationLabels notificationLabels(AppLocalizations l10n) =>
    NotificationLabels(done: l10n.remDone, snooze: l10n.remSnooze, channel: l10n.reminders);

/// Raises reminders on the phone itself, so they fire with no connection.
class NotificationService {
  static final _notifications = FlutterLocalNotificationsPlugin();
  static const _category = 'reminder';

  /// Called when the owner presses a button on a notification, or taps it.
  static Future<void> Function(String? actionId, String? payload)? onAction;

  static NotificationLabels labels = const NotificationLabels(done: 'Done', snooze: 'Snooze 1 hour', channel: 'Reminders');

  /// Sets up notifications. Safe to call again, for example after the language changes,
  /// so the buttons are named in the new language.
  static bool _zonesLoaded = false;

  static Future<void> init() async {
    // Loaded once: it is sizeable, and a change of language does not need it again.
    if (!_zonesLoaded) {
      tz_data.initializeTimeZones();
      _zonesLoaded = true;
    }

    const android = AndroidInitializationSettings('@mipmap/ic_launcher');
    final ios = DarwinInitializationSettings(
      requestAlertPermission: false,
      requestBadgePermission: false,
      requestSoundPermission: false,
      notificationCategories: [
        DarwinNotificationCategory(
          _category,
          actions: [
            // Both open the app: marking done talks to the server.
            DarwinNotificationAction.plain('done', labels.done, options: {DarwinNotificationActionOption.foreground}),
            DarwinNotificationAction.plain('snooze', labels.snooze, options: {DarwinNotificationActionOption.foreground}),
          ],
        ),
      ],
    );

    await _notifications.initialize(
      InitializationSettings(android: android, iOS: ios),
      onDidReceiveNotificationResponse: (response) {
        onAction?.call(response.actionId, response.payload);
      },
    );
  }

  /// If the app was opened by a notification's button, hands that press to [onAction].
  static Future<void> deliverLaunchAction() async {
    final launch = await _notifications.getNotificationAppLaunchDetails();
    final response = launch?.notificationResponse;
    if (launch?.didNotificationLaunchApp == true && response != null) {
      await onAction?.call(response.actionId, response.payload);
    }
  }

  static Future<void> requestPermissions() async {
    // The picture-taking walkthrough is built with this set: a system prompt it cannot
    // answer would sit on top of every picture.
    if (const bool.fromEnvironment('NO_PERMISSION_PROMPTS')) return;
    await _notifications
        .resolvePlatformSpecificImplementation<IOSFlutterLocalNotificationsPlugin>()
        ?.requestPermissions(alert: true, badge: true, sound: true);

    await _notifications
        .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>()
        ?.requestNotificationsPermission();
  }

  static NotificationDetails get _details => NotificationDetails(
        android: AndroidNotificationDetails(
          'reminders',
          labels.channel,
          importance: Importance.high,
          priority: Priority.high,
          actions: [
            AndroidNotificationAction('done', labels.done, showsUserInterface: true),
            AndroidNotificationAction('snooze', labels.snooze, showsUserInterface: true),
          ],
        ),
        iOS: const DarwinNotificationDetails(
          presentAlert: true,
          presentBadge: true,
          presentSound: true,
          categoryIdentifier: _category,
        ),
      );

  static Future<void> _scheduleOne(int id, String title, String body, DateTime when, String payload) {
    // `when` is a moment in the phone's own time; converting through UTC keeps it that moment
    // whatever time zone the scheduling library assumes.
    return _notifications.zonedSchedule(
      id,
      title,
      body,
      tz.TZDateTime.from(when.toUtc(), tz.UTC),
      _details,
      payload: payload,
      androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
      uiLocalNotificationDateInterpretation: UILocalNotificationDateInterpretation.absoluteTime,
    );
  }

  /// Replaces everything scheduled with [plan].
  static Future<void> sync(List<PlannedNotification> plan) async {
    await _notifications.cancelAll();
    for (final item in plan) {
      await _scheduleOne(item.id, item.title, item.body, item.when, item.payload);
    }
  }

  static Future<void> cancelAll() => _notifications.cancelAll();
}
