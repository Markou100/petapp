import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'features/auth/auth_provider.dart';
import 'features/auth/login_screen.dart';
import 'features/dashboard/dashboard_screen.dart';
import 'core/biometric_service.dart';
import 'core/lock_gate.dart';
import 'core/notification_service.dart';
import 'core/locale_provider.dart';
import 'features/reminders/notification_plan.dart';
import 'features/reminders/reminders_store.dart';
import 'core/api_client.dart';
import 'core/push_service.dart';
import 'package:petapp/l10n/app_localizations.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final localeProvider = LocaleProvider();
  await localeProvider.load();

  // The notification buttons are named in the app's language, and renamed when it changes.
  Future<void> setUpNotifications() async {
    NotificationService.labels = notificationLabels(lookupAppLocalizations(localeProvider.locale));
    await NotificationService.init();
  }

  await setUpNotifications();
  localeProvider.addListener(setUpNotifications);

  // One list of reminders for the whole app. Whenever it loads, the phone's
  // notifications are rescheduled from it.
  final reminders = RemindersStore(schedule: NotificationService.sync);
  // The buttons on a notification are named in the app's language: a change of language schedules them again.
  localeProvider.addListener(reminders.reschedule);

  // A button pressed on a notification: "Done" tells the server, "Snooze" stays on this phone.
  NotificationService.onAction = (actionId, payload) => handleNotificationAction(
        actionId: actionId,
        payload: payload,
        markDone: (id, dueOn) async {
          try {
            await reminders.markDoneById(id, dueOn);
          } catch (_) {
            // The reminder stays due; the app shows it when opened.
          }
        },
        snooze: reminders.snooze,
      );

  // Notifications from the server, when the app was built with Firebase settings.
  // A quiet "reminders changed" message makes this phone refresh and reschedule.
  // Started without holding up the first screen.
  startPush(
    reloadReminders: reminders.load,
    locale: () => localeProvider.locale.languageCode,
  ).then((push) {
    if (push == null) return;
    PushHolder.coordinator = push;
    localeProvider.addListener(push.onLocaleChanged);
    AuthProvider.beforeSignOut = push.onSignedOut;
    // The home screen may already be showing for someone signed in.
    if (ApiClient.tokenNow != null) push.onSignedIn();
  });

  runApp(MyApp(localeProvider: localeProvider, reminders: reminders));
  NotificationService.deliverLaunchAction();
}

class MyApp extends StatelessWidget {
  final LocaleProvider localeProvider;
  final RemindersStore reminders;

  const MyApp({super.key, required this.localeProvider, required this.reminders});

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider(create: (_) => AuthProvider()),
        ChangeNotifierProvider.value(value: localeProvider),
        ChangeNotifierProvider.value(value: reminders),
      ],
      child: Consumer<LocaleProvider>(
        builder: (context, locale, _) => MaterialApp(
          onGenerateTitle: (context) => AppLocalizations.of(context).appTitle,
          locale: locale.locale,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          theme: ThemeData(
            colorScheme: ColorScheme.fromSeed(seedColor: Colors.teal),
            useMaterial3: true,
          ),
          // The lock sits above the navigator so it covers every screen, not only the first.
          builder: (context, child) {
            final auth = context.watch<AuthProvider>();
            return LockGate(
              signedIn: auth.isLoading ? null : auth.isAuthenticated,
              isEnabled: BiometricService.isEnabled,
              isAvailable: BiometricService.isAvailable,
              authenticate: (reason) => BiometricService.authenticate(reason: reason),
              onSignOut: auth.logout,
              child: child!,
            );
          },
          home: const AuthWrapper(),
        ),
      ),
    );
  }
}

class AuthWrapper extends StatelessWidget {
  const AuthWrapper({super.key});

  @override
  Widget build(BuildContext context) {
    return Consumer<AuthProvider>(
      builder: (context, auth, _) {
        if (auth.isLoading) {
          return const Scaffold(
            body: Center(child: CircularProgressIndicator()),
          );
        }

        if (!auth.isAuthenticated) {
          // Signed out: this phone must stop raising the previous person's reminders.
          final reminders = context.read<RemindersStore>();
          WidgetsBinding.instance.addPostFrameCallback((_) => reminders.clear());
          return const LoginScreen();
        }

        return const DashboardScreen();
      },
    );
  }
}
