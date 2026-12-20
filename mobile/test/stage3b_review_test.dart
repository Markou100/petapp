import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/core/notification_service.dart';
import 'package:petapp/features/pets/pet_model.dart';
import 'package:petapp/features/reminders/notification_plan.dart';
import 'package:petapp/features/reminders/reminder_form_screen.dart';
import 'package:petapp/features/reminders/reminder_models.dart';
import 'package:petapp/features/reminders/reminders_store.dart';
import 'package:petapp/features/timeline/entry_form_screen.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:provider/provider.dart';

const utf8Json = {'content-type': 'application/json; charset=utf-8'};
final now = DateTime(2026, 12, 20, 10, 0);

Map<String, dynamic> row(String id, String due, {Map<String, dynamic> extra = const {}}) => {
      'id': id,
      'pet_id': 'p1',
      'pet_name': 'Rex',
      'role': 'owner',
      'type': 'custom',
      'title': 'Walk',
      'notes': 'Old note',
      'time_of_day': '08:30',
      'repeat_kind': 'monthly',
      'repeat_every': null,
      'next_due_on': due,
      'remind_days_before': 3,
      'runs_out_on': null,
      'linked': false,
      ...extra,
    };

class Harness {
  final scheduled = <List<PlannedNotification>>[];
  Map<String, DateTime> snoozes = {};
  late final RemindersStore store = RemindersStore(
    schedule: (plan) async => scheduled.add(plan),
    clock: () => now,
    readSnoozes: () async => snoozes,
    writeSnoozes: (value) async => snoozes = value,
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

  test('a change sends only what the person changed', () {
    final original = Reminder.fromJson(row('r1', '2027-02-28'));
    Map<String, dynamic> body({String notes = 'Old note', DateTime? date, String repeat = 'monthly', int hour = 8}) => reminderRequest(
          type: 'custom', title: 'Walk', notes: notes, hour: hour, minute: 30,
          nextDue: date ?? DateTime(2027, 2, 28), repeatKind: repeat,
        );
    expect(reminderChanges(original, body(notes: 'New note')), {'notes': 'New note'});
    expect(reminderChanges(original, body()), isEmpty);
    expect(reminderChanges(original, body(date: DateTime(2027, 3, 5))), {'next_due_on': '2027-03-05'});
    expect(reminderChanges(original, body(repeat: 'weekly', hour: 9)), {'repeat_kind': 'weekly', 'time_of_day': '09:30'});
    expect(reminderChanges(original, body(notes: '')), {'notes': null});
  });

  test('a food reminder changed in one number sends that number only', () {
    final food = Reminder.fromJson(row('r1', '2026-12-27', extra: {
      'type': 'food', 'repeat_kind': 'none', 'food_bag_grams': 2000, 'food_daily_grams': 150, 'notes': null,
    }));
    final body = reminderRequest(
      type: 'food', title: 'Walk', hour: 8, minute: 30, bagKg: '2', dailyGrams: '200', remindDaysBefore: '3',
    );
    expect(reminderChanges(food, body), {'food_daily_grams': 200});
  });

  testWidgets('saving a form with only the notes changed does not send the date back', (tester) async {
    final sent = <Map<String, dynamic>>[];
    ApiClient.httpClient = MockClient((request) async {
      if (request.method == 'PUT') sent.add(jsonDecode(request.body) as Map<String, dynamic>);
      return http.Response(request.method == 'GET' ? '[]' : jsonEncode(row('r1', '2027-03-28')), 200, headers: utf8Json);
    });
    final h = Harness();
    final pet = Pet.fromJson({'id': 'p1', 'name': 'Rex', 'species': 'dog', 'role': 'owner'});
    await tester.pumpWidget(app(ReminderFormScreen(pet: pet, reminder: Reminder.fromJson(row('r1', '2027-02-28'))), h.store));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('reminder-notes')), 'Bring the key');
    await tester.ensureVisible(find.text('Αποθήκευση'));
    await tester.tap(find.text('Αποθήκευση'));
    await tester.pumpAndSettle();
    expect(sent, [
      {'notes': 'Bring the key'}
    ]);
  });

  test('a load that finishes after sign-out does not bring the previous person back', () async {
    final answer = Completer<http.Response>();
    ApiClient.httpClient = MockClient((_) => answer.future);
    final h = Harness();
    final loading = h.store.load();
    await h.store.clear();
    answer.complete(http.Response(jsonEncode([row('r1', '2026-12-25')]), 200, headers: utf8Json));
    await loading;
    expect(h.store.reminders, isEmpty);
    expect(h.store.loaded, isFalse);
    expect(h.scheduled.last, isEmpty);
  });

  test('sign-out cancels notifications even when nothing was loaded in this run of the app', () async {
    final h = Harness();
    await h.store.clear();
    expect(h.scheduled, [isEmpty]);
    // Asked again while still signed out: nothing more to do.
    await h.store.clear();
    expect(h.scheduled.length, 1);
  });

  test('of two overlapping loads, the later one decides what is shown and scheduled', () async {
    final first = Completer<http.Response>();
    final second = Completer<http.Response>();
    var call = 0;
    ApiClient.httpClient = MockClient((_) => (call++ == 0 ? first : second).future);
    final h = Harness();
    final a = h.store.load();
    final b = h.store.load();
    second.complete(http.Response(jsonEncode([row('new', '2026-12-26')]), 200, headers: utf8Json));
    await b;
    first.complete(http.Response(jsonEncode([row('old', '2026-12-25')]), 200, headers: utf8Json));
    await a;
    expect(h.store.reminders.single.id, 'new');
    expect(h.scheduled.last.single.reminderId, 'new');
  });

  test('a snooze survives a refresh, uses the reminder title, and ends when its time passes or the reminder moves on', () async {
    ApiClient.httpClient = MockClient((_) async => http.Response(jsonEncode([row('r1', '2026-12-20', extra: {'time_of_day': '09:00'})]), 200, headers: utf8Json));
    final h = Harness();
    await h.store.load();
    await h.store.whenScheduled;
    expect(h.scheduled.last, isEmpty); // 09:00 today has passed

    await h.store.snooze('r1|2026-12-20');
    await h.store.whenScheduled;
    expect(h.scheduled.last.single.when, DateTime(2026, 12, 20, 11, 0));
    expect(h.scheduled.last.single.title, 'Walk');
    expect(h.scheduled.last.single.payload, 'r1|2026-12-20');

    await h.store.load();
    await h.store.whenScheduled;
    expect(h.scheduled.last.single.when, DateTime(2026, 12, 20, 11, 0));

    // The reminder was done and moved to another day: the snooze for the old day is dropped.
    ApiClient.httpClient = MockClient((_) async => http.Response(jsonEncode([row('r1', '2027-01-20')]), 200, headers: utf8Json));
    await h.store.load();
    await h.store.whenScheduled;
    expect(h.scheduled.last.single.when, DateTime(2027, 1, 20, 8, 30));
    expect(h.snoozes, isEmpty);
  });

  test('an expired snooze is forgotten', () {
    final reminders = [Reminder.fromJson(row('r1', '2026-12-19'))];
    final result = planWithSnoozes(reminders, now, {'r1|2026-12-19': DateTime(2026, 12, 20, 9, 30)});
    expect(result.plan, isEmpty);
    expect(result.snoozes, isEmpty);
  });

  test('two reminders whose ids hash to the same number still get different notifications', () {
    const a = '12345678-1234-4234-8234-000008b032a9';
    const b = '12345678-1234-4234-8234-000016d9d524';
    expect(notificationIdFor(a), notificationIdFor(b));
    final plan = planNotifications([
      Reminder.fromJson(row(a, '2026-12-25')),
      Reminder.fromJson(row(b, '2026-12-26')),
    ], now);
    expect(plan.map((p) => p.id).toSet().length, 2);
  });

  test("the notification buttons are named in the app's language", () {
    final el = lookupAppLocalizations(const Locale('el'));
    final labels = notificationLabels(el);
    expect(labels.done, 'Έγινε');
    expect(labels.snooze, 'Αναβολή 1 ώρα');
    expect(labels.channel, 'Υπενθυμίσεις');
  });

  testWidgets('saving a timeline entry refreshes the reminders, so the phone reschedules', (tester) async {
    var reminderLoads = 0;
    ApiClient.httpClient = MockClient((request) async {
      if (request.url.path.endsWith('/reminders')) {
        reminderLoads += 1;
        return http.Response('[]', 200, headers: utf8Json);
      }
      return http.Response(
        '{"id":"e9","pet_id":"p1","type":"vaccination","entry_date":"2026-12-20","title":"Rabies","next_due_date":"2027-12-20","files":[]}',
        201,
        headers: utf8Json,
      );
    });
    final h = Harness();
    final pet = Pet.fromJson({'id': 'p1', 'name': 'Rex', 'species': 'dog', 'role': 'owner'});
    await tester.pumpWidget(app(EntryFormScreen(pet: pet, initialType: 'vaccination'), h.store));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('entry-title')), 'Rabies');
    await tester.ensureVisible(find.text('Αποθήκευση'));
    await tester.tap(find.text('Αποθήκευση'));
    await tester.pumpAndSettle();
    expect(reminderLoads, 1);
  });
}
