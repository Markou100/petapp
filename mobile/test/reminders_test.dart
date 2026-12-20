import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/features/home/home_screen.dart';
import 'package:petapp/features/pets/pet_model.dart';
import 'package:petapp/features/reminders/notification_plan.dart';
import 'package:petapp/features/reminders/reminder_form_screen.dart';
import 'package:petapp/features/reminders/reminder_models.dart';
import 'package:petapp/features/reminders/reminders_api.dart';
import 'package:petapp/features/reminders/reminders_screen.dart';
import 'package:petapp/features/reminders/reminders_store.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:provider/provider.dart';

const utf8Json = {'content-type': 'application/json; charset=utf-8'};

Map<String, dynamic> row(String id, String due, {String type = 'custom', String title = 'Brush', String role = 'owner', Map<String, dynamic> extra = const {}}) => {
      'id': id,
      'pet_id': 'p1',
      'pet_name': 'Rex',
      'role': role,
      'type': type,
      'title': title,
      'notes': null,
      'time_of_day': '08:30',
      'repeat_kind': 'none',
      'repeat_every': null,
      'next_due_on': due,
      'food_bag_grams': null,
      'food_daily_grams': null,
      'food_started_on': null,
      'remind_days_before': 3,
      'runs_out_on': null,
      'linked': false,
      'source_entry_id': null,
      ...extra,
    };

final now = DateTime(2026, 12, 20, 10, 0);
final today = DateTime(2026, 12, 20);

/// A store that records what it would schedule instead of touching the phone.
class Harness {
  final scheduled = <List<PlannedNotification>>[];
  late final RemindersStore store = RemindersStore(
    schedule: (plan) async => scheduled.add(plan),
    clock: () => now,
  );
}

Widget app(Widget home, RemindersStore store) => ChangeNotifierProvider.value(
      value: store,
      child: MaterialApp(
        locale: const Locale('el'),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: home,
      ),
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({'token': 'abc'});
  });

  test('Reminder.fromJson reads every field', () {
    final r = Reminder.fromJson(row('r1', '2026-12-25', type: 'food', title: 'Dry food', role: 'carer', extra: {
      'repeat_kind': 'none',
      'food_bag_grams': 2000,
      'food_daily_grams': 150,
      'food_started_on': '2026-12-15',
      'runs_out_on': '2026-12-28',
      'notes': 'Chicken',
      'linked': true,
    }));
    expect(r.id, 'r1');
    expect(r.petName, 'Rex');
    expect(r.canEdit, isFalse);
    expect(r.type, 'food');
    expect(r.nextDue, DateTime(2026, 12, 25));
    expect(r.hour, 8);
    expect(r.minute, 30);
    expect(r.dueMoment, DateTime(2026, 12, 25, 8, 30));
    expect(r.foodBagGrams, 2000);
    expect(r.foodDailyGrams, 150);
    expect(r.runsOutOn, DateTime(2026, 12, 28));
    expect(r.notes, 'Chicken');
    expect(r.linked, isTrue);
  });

  test('reminderRequest for food sends grams and no date or repeat', () {
    final body = reminderRequest(
      type: 'food', title: ' Dry food ', notes: '', hour: 9, minute: 5,
      nextDue: DateTime(2027), repeatKind: 'weekly', repeatEvery: '3',
      bagKg: '2,5', dailyGrams: '150', remindDaysBefore: '4',
    );
    expect(body, {
      'type': 'food', 'title': 'Dry food', 'notes': null, 'time_of_day': '09:05',
      'food_bag_grams': 2500, 'food_daily_grams': 150, 'remind_days_before': 4,
    });
  });

  test('reminderRequest for other types sends date, time and repeat', () {
    final weekly = reminderRequest(
      type: 'medication', title: 'Pill', notes: 'With food', hour: 20, minute: 0,
      nextDue: DateTime(2026, 12, 25), repeatKind: 'weekly', repeatEvery: '9', bagKg: '2', dailyGrams: '100',
    );
    expect(weekly, {
      'type': 'medication', 'title': 'Pill', 'notes': 'With food', 'time_of_day': '20:00',
      'next_due_on': '2026-12-25', 'repeat_kind': 'weekly', 'repeat_every': null,
    });
    final everyN = reminderRequest(
      type: 'deworming', title: 'Deworm', hour: 9, minute: 0,
      nextDue: DateTime(2026, 12, 25), repeatKind: 'every_n_days', repeatEvery: '90',
    );
    expect(everyN['repeat_every'], 90);
  });

  test('reminderProblem names what stops a save', () {
    expect(reminderProblem(type: 'custom', title: '', bagKg: '', dailyGrams: '', repeatKind: 'none', repeatEvery: ''), ReminderProblem.titleNeeded);
    expect(reminderProblem(type: 'custom', title: 'x', bagKg: '', dailyGrams: '', repeatKind: 'every_n_days', repeatEvery: ''), ReminderProblem.repeatDaysNeeded);
    expect(reminderProblem(type: 'custom', title: 'x', bagKg: '', dailyGrams: '', repeatKind: 'every_n_days', repeatEvery: '400'), ReminderProblem.repeatDaysNeeded);
    expect(reminderProblem(type: 'food', title: 'x', bagKg: '', dailyGrams: '100', repeatKind: 'none', repeatEvery: ''), ReminderProblem.bagNeeded);
    expect(reminderProblem(type: 'food', title: 'x', bagKg: '2', dailyGrams: '0', repeatKind: 'none', repeatEvery: ''), ReminderProblem.portionNeeded);
    expect(reminderProblem(type: 'food', title: 'x', bagKg: '0,1', dailyGrams: '200', repeatKind: 'none', repeatEvery: ''), ReminderProblem.portionAboveBag);
    expect(reminderProblem(type: 'food', title: 'x', bagKg: '2', dailyGrams: '150', repeatKind: 'none', repeatEvery: ''), isNull);
    expect(reminderProblem(type: 'custom', title: 'x', bagKg: '', dailyGrams: '', repeatKind: 'weekly', repeatEvery: ''), isNull);
  });

  test('planNotifications: one per future reminder at its date and time; none for overdue or finished ones', () {
    final reminders = [
      Reminder.fromJson(row('future', '2026-12-25')),
      Reminder.fromJson(row('later-today', '2026-12-20', extra: {'time_of_day': '18:00'})),
      Reminder.fromJson(row('earlier-today', '2026-12-20', extra: {'time_of_day': '07:00'})),
      Reminder.fromJson(row('overdue', '2026-12-01')),
      Reminder.fromJson({...row('finished', '2026-12-25'), 'next_due_on': null}),
    ];
    final plan = planNotifications(reminders, now);
    expect(plan.map((p) => p.reminderId).toList(), ['later-today', 'future']);
    expect(plan[1].when, DateTime(2026, 12, 25, 8, 30));
    expect(plan[1].title, 'Brush');
    expect(plan[1].body, 'Rex');
    expect(plan[1].payload, 'future|2026-12-25');
  });

  test('notification ids are stable per reminder, differ between reminders, and fit a 32-bit integer', () {
    final a = notificationIdFor('11111111-1111-4111-8111-111111111111');
    final b = notificationIdFor('22222222-2222-4222-8222-222222222222');
    expect(a, notificationIdFor('11111111-1111-4111-8111-111111111111'));
    expect(a, isNot(b));
    for (final id in [a, b]) {
      expect(id, greaterThanOrEqualTo(0));
      expect(id, lessThan(0x7fffffff));
    }
  });

  test('groupReminders splits overdue, today and upcoming, each soonest first', () {
    final groups = groupReminders([
      Reminder.fromJson(row('u2', '2026-12-30')),
      Reminder.fromJson(row('o1', '2026-12-01')),
      Reminder.fromJson(row('t1', '2026-12-20')),
      Reminder.fromJson(row('u1', '2026-12-21')),
      Reminder.fromJson(row('o2', '2026-12-19')),
    ], today);
    expect(groups.overdue.map((r) => r.id).toList(), ['o1', 'o2']);
    expect(groups.today.map((r) => r.id).toList(), ['t1']);
    expect(groups.upcoming.map((r) => r.id).toList(), ['u1', 'u2']);
  });

  test('handleNotificationAction routes done and snooze, and ignores a plain tap or a bad payload', () async {
    final calls = <String>[];
    Future<void> run(String? action, String? payload) => handleNotificationAction(
          actionId: action,
          payload: payload,
          markDone: (id, dueOn) async => calls.add('done $id $dueOn'),
          snooze: (payload) async => calls.add('snooze $payload'),
        );
    await run('done', 'r1|2026-12-25');
    await run('snooze', 'r1|2026-12-25');
    await run(null, 'r1|2026-12-25');
    await run('done', 'garbage');
    await run('done', null);
    await run('done', 'r1|not-a-date');
    expect(calls, ['done r1 2026-12-25', 'snooze r1|2026-12-25']);
  });

  test('the server calls use the right routes, and already_done is not an error', () async {
    final calls = <String>[];
    ApiClient.httpClient = MockClient((request) async {
      calls.add('${request.method} ${request.url.toString().split('/api').last} ${request.body}');
      if (request.url.path.endsWith('/done')) {
        return http.Response('{"error":"x","code":"already_done","reminder":{}}', 409);
      }
      if (request.method == 'GET') return http.Response(jsonEncode([row('r1', '2026-12-25')]), 200, headers: utf8Json);
      if (request.method == 'DELETE') return http.Response('', 204);
      return http.Response(jsonEncode(row('r9', '2026-12-25')), 201, headers: utf8Json);
    });
    expect((await RemindersApi.list()).single.id, 'r1');
    await RemindersApi.list(petId: 'p1');
    await RemindersApi.create('p1', {'type': 'custom'});
    await RemindersApi.update('r9', {'title': 'x'});
    await RemindersApi.delete('r9');
    expect(await RemindersApi.done('r9', '2026-12-25'), isFalse);
    expect(calls, [
      'GET /reminders ',
      'GET /reminders?pet_id=p1 ',
      'POST /pets/p1/reminders {"type":"custom"}',
      'PUT /reminders/r9 {"title":"x"}',
      'DELETE /reminders/r9 ',
      'POST /reminders/r9/done {"due_on":"2026-12-25"}',
    ]);
  });

  test('loading the store schedules the notifications for what it loaded', () async {
    ApiClient.httpClient = MockClient((_) async => http.Response(
          jsonEncode([row('r1', '2026-12-25'), row('r2', '2026-12-01')]),
          200,
          headers: utf8Json,
        ));
    final h = Harness();
    await h.store.load();
    await h.store.whenScheduled;
    expect(h.store.reminders.length, 2);
    expect(h.scheduled.single.map((p) => p.reminderId).toList(), ['r1']);
  });

  test('a failed load keeps what was shown and schedules nothing new', () async {
    var fail = false;
    ApiClient.httpClient = MockClient((_) async {
      if (fail) throw http.ClientException('offline');
      return http.Response(jsonEncode([row('r1', '2026-12-25')]), 200, headers: utf8Json);
    });
    final h = Harness();
    await h.store.load();
    await h.store.whenScheduled;
    fail = true;
    await h.store.load();
    await h.store.whenScheduled;
    expect(h.store.reminders.single.id, 'r1');
    expect(h.store.error, isNotNull);
    expect(h.scheduled.length, 1);
  });

  test("signing out forgets the reminders and cancels this phone's notifications", () async {
    ApiClient.httpClient = MockClient((_) async => http.Response(jsonEncode([row('r1', '2026-12-25')]), 200, headers: utf8Json));
    final h = Harness();
    await h.store.load();
    await h.store.whenScheduled;
    expect(h.scheduled.last.length, 1);
    await h.store.clear();
    expect(h.store.reminders, isEmpty);
    expect(h.store.loaded, isFalse);
    expect(h.scheduled.last, isEmpty);
    // Clearing an already empty store does nothing more.
    final before = h.scheduled.length;
    await h.store.clear();
    expect(h.scheduled.length, before);
  });

  group('screens', () {
    late List<Map<String, dynamic>> server;
    late List<String> posts;

    setUp(() {
      server = [
        row('o1', '2026-12-18', title: 'Flea drops', type: 'flea_tick'),
        row('t1', '2026-12-20', title: 'Heart pill', type: 'medication'),
        row('u1', '2026-12-27', title: 'Dry food', type: 'food', extra: {'runs_out_on': '2026-12-30', 'food_bag_grams': 2000, 'food_daily_grams': 150}),
      ];
      posts = [];
      ApiClient.httpClient = MockClient((request) async {
        if (request.url.path.endsWith('/pets')) {
          return http.Response('[{"id":"p1","name":"Rex","species":"dog","role":"owner"}]', 200, headers: utf8Json);
        }
        if (request.url.path.endsWith('/done')) {
          final id = request.url.pathSegments[request.url.pathSegments.length - 2];
          posts.add('done $id ${request.body}');
          server.removeWhere((r) => r['id'] == id);
          return http.Response(jsonEncode(row(id, '2027-01-18')), 200, headers: utf8Json);
        }
        return http.Response(jsonEncode(server), 200, headers: utf8Json);
      });
    });

    testWidgets('the reminders screen shows the sections in Greek with a Done button on each row', (tester) async {
      final h = Harness();
      await tester.pumpWidget(app(const RemindersScreen(), h.store));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      for (final text in ['Εκπρόθεσμες', 'Σήμερα', 'Προσεχώς', 'Flea drops', 'Heart pill', 'Dry food']) {
        expect(find.text(text), findsOneWidget, reason: text);
      }
      expect(find.byIcon(Icons.check_circle_outline), findsNWidgets(3));
      expect(find.byType(FloatingActionButton), findsOneWidget);
    });

    testWidgets('a carer sees Done but no Add', (tester) async {
      for (final r in server) {
        r['role'] = 'carer';
      }
      final h = Harness();
      await tester.pumpWidget(app(const RemindersScreen(), h.store));
      await tester.pumpAndSettle();
      expect(find.byIcon(Icons.check_circle_outline), findsNWidgets(3));
      expect(find.byType(FloatingActionButton), findsNothing);
    });

    testWidgets('marking done calls the server with the date and the row leaves', (tester) async {
      final h = Harness();
      await tester.pumpWidget(app(const RemindersScreen(), h.store));
      await tester.pumpAndSettle();
      await tester.tap(find.byIcon(Icons.check_circle_outline).first);
      await tester.pumpAndSettle();
      expect(posts, ['done o1 {"due_on":"2026-12-18"}']);
      expect(find.text('Flea drops'), findsNothing);
      expect(find.text('Heart pill'), findsOneWidget);
    });

    testWidgets('already done by someone else refreshes the list without an error', (tester) async {
      ApiClient.httpClient = MockClient((request) async {
        if (request.url.path.endsWith('/done')) {
          server.removeAt(0);
          return http.Response('{"error":"x","code":"already_done","reminder":{}}', 409);
        }
        return http.Response(jsonEncode(server), 200, headers: utf8Json);
      });
      final h = Harness();
      await tester.pumpWidget(app(const RemindersScreen(), h.store));
      await tester.pumpAndSettle();
      await tester.tap(find.byIcon(Icons.check_circle_outline).first);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('Flea drops'), findsNothing);
      expect(find.byType(SnackBar), findsNothing);
    });

    testWidgets('the form for food asks for bag and portion and hides date and repeat', (tester) async {
      final h = Harness();
      final pet = Pet.fromJson({'id': 'p1', 'name': 'Rex', 'species': 'dog', 'role': 'owner'});
      await tester.pumpWidget(app(ReminderFormScreen(pet: pet), h.store));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('reminder-repeat')), findsOneWidget);
      expect(find.byKey(const Key('reminder-bag')), findsNothing);

      await tester.tap(find.byKey(const Key('reminder-type')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Τροφή').last);
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('reminder-bag')), findsOneWidget);
      expect(find.byKey(const Key('reminder-portion')), findsOneWidget);
      expect(find.byKey(const Key('reminder-repeat')), findsNothing);
    });

    testWidgets('the home screen shows Coming up with real reminders and the pets', (tester) async {
      final h = Harness();
      await tester.pumpWidget(app(const HomeScreen(), h.store));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('Προσεχώς'), findsOneWidget);
      expect(find.text('Flea drops'), findsOneWidget);
      expect(find.text('Rex'), findsWidgets);
      expect(find.textContaining('Walking'), findsNothing);
    });
  });
}
