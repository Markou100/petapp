import 'dart:convert';

import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/features/pets/pet_model.dart';
import 'package:petapp/features/timeline/entry_form_screen.dart';
import 'package:petapp/features/timeline/timeline_api.dart';
import 'package:petapp/features/timeline/timeline_models.dart';
import 'package:petapp/features/timeline/timeline_screen.dart';
import 'package:petapp/features/timeline/weight_chart.dart';
import 'package:petapp/l10n/app_localizations.dart';

Widget app(Widget home) => MaterialApp(
      locale: const Locale('el'),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: home,
    );

Pet pet(String role) => Pet.fromJson({'id': 'p1', 'name': 'Rex', 'species': 'dog', 'role': role});

const utf8Json = {'content-type': 'application/json; charset=utf-8'};

const entriesJson = '''
[{"id":"e3","pet_id":"p1","type":"weight","entry_date":"2026-04-01","title":null,"notes":null,"weight_kg":12.4,"next_due_date":null,"files":[]},
 {"id":"e2","pet_id":"p1","type":"weight","entry_date":"2026-02-01","title":null,"notes":null,"weight_kg":11.0,"next_due_date":null,"files":[]},
 {"id":"e1","pet_id":"p1","type":"vaccination","entry_date":"2026-01-10","title":"Rabies","notes":"Left shoulder","weight_kg":null,"next_due_date":"2027-01-10",
  "files":[{"id":"f1","url":"/api/files/f1","mime":"application/pdf","name":"card.pdf"}]}]''';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({'token': 'abc'});
  });

  test('TimelineEntry.fromJson reads every field and its files', () {
    final entries = (jsonDecode(entriesJson) as List).map((e) => TimelineEntry.fromJson(e)).toList();
    expect(entries[0].type, 'weight');
    expect(entries[0].weightKg, 12.4);
    expect(entries[0].date, DateTime(2026, 4, 1));
    final vaccination = entries[2];
    expect(vaccination.title, 'Rabies');
    expect(vaccination.notes, 'Left shoulder');
    expect(vaccination.nextDue, DateTime(2027, 1, 10));
    expect(vaccination.files.single.name, 'card.pdf');
    expect(vaccination.files.single.isImage, isFalse);
    expect(vaccination.files.single.url, '/api/files/f1');
  });

  test('entryRequest sends only the fields of its type, and null for cleared ones', () {
    expect(
      entryRequest(type: 'weight', date: DateTime(2026, 4, 1), title: 'ignored', notes: '', weightKg: '12,4', nextDue: DateTime(2027)),
      {'type': 'weight', 'entry_date': '2026-04-01', 'notes': null, 'weight_kg': 12.4},
    );
    expect(
      entryRequest(type: 'vaccination', date: DateTime(2026, 1, 10), title: ' Rabies ', notes: 'x', weightKg: '5', nextDue: DateTime(2027, 1, 10)),
      {'type': 'vaccination', 'entry_date': '2026-01-10', 'title': 'Rabies', 'notes': 'x', 'next_due_date': '2027-01-10'},
    );
    expect(
      entryRequest(type: 'note', date: DateTime(2026, 1, 10), title: 'Hello', notes: '', weightKg: '', nextDue: DateTime(2027)),
      {'type': 'note', 'entry_date': '2026-01-10', 'title': 'Hello', 'notes': null},
    );
    expect(
      entryRequest(type: 'medication', date: DateTime(2026, 1, 10), title: 'Drops', notes: '', weightKg: '', nextDue: null)['next_due_date'],
      isNull,
    );
  });

  test('entryProblem names what is wrong, or nothing', () {
    final d = DateTime(2026, 1, 10);
    expect(entryProblem(type: 'weight', date: d, title: '', weightKg: ''), EntryProblem.weightNeeded);
    expect(entryProblem(type: 'weight', date: d, title: '', weightKg: 'abc'), EntryProblem.weightNeeded);
    expect(entryProblem(type: 'weight', date: d, title: '', weightKg: '12,5'), isNull);
    expect(entryProblem(type: 'note', date: d, title: '  ', weightKg: ''), EntryProblem.titleNeeded);
    expect(entryProblem(type: 'note', date: d, title: 'Ok', weightKg: ''), isNull);
    expect(
      entryProblem(type: 'vaccination', date: d, title: 'Rabies', weightKg: '', nextDue: DateTime(2026, 1, 9)),
      EntryProblem.nextDueBeforeDate,
    );
    expect(entryProblem(type: 'vaccination', date: d, title: 'Rabies', weightKg: '', nextDue: d), isNull);
  });

  test('the server calls use the right routes', () async {
    final calls = <String>[];
    ApiClient.httpClient = MockClient((request) async {
      calls.add('${request.method} ${request.url.toString().split('/api').last} ${request.body}');
      if (request.method == 'GET') return http.Response(entriesJson, 200, headers: utf8Json);
      if (request.method == 'DELETE') return http.Response('', 204);
      return http.Response('{"id":"e9","pet_id":"p1","type":"note","entry_date":"2026-01-10","title":"Hi","files":[]}', 201);
    });
    expect((await TimelineApi.list('p1')).length, 3);
    await TimelineApi.list('p1', type: 'weight');
    final created = await TimelineApi.create('p1', {'type': 'note', 'entry_date': '2026-01-10', 'title': 'Hi'});
    expect(created.id, 'e9');
    await TimelineApi.update('e9', {'title': 'Hello'});
    await TimelineApi.delete('e9');
    await TimelineApi.detach('e9', 'f1');
    expect(calls, [
      'GET /pets/p1/timeline ',
      'GET /pets/p1/timeline?type=weight ',
      'POST /pets/p1/timeline {"type":"note","entry_date":"2026-01-10","title":"Hi"}',
      'PUT /timeline/e9 {"title":"Hello"}',
      'DELETE /timeline/e9 ',
      'DELETE /timeline/e9/files/f1 ',
    ]);
  });

  testWidgets('the timeline shows entries and the disclaimer in Greek', (tester) async {
    ApiClient.httpClient = MockClient((_) async => http.Response(entriesJson, 200, headers: utf8Json));
    await tester.pumpWidget(app(TimelineScreen(pet: pet('owner'))));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text('Rabies'), findsOneWidget);
    expect(find.textContaining('12,4'), findsWidgets);
    expect(find.textContaining('Δεν δίνει ιατρικές συμβουλές'), findsOneWidget);
    expect(find.byType(FloatingActionButton), findsOneWidget);
  });

  testWidgets('a carer sees no Add button', (tester) async {
    ApiClient.httpClient = MockClient((_) async => http.Response(entriesJson, 200, headers: utf8Json));
    await tester.pumpWidget(app(TimelineScreen(pet: pet('carer'))));
    await tester.pumpAndSettle();
    expect(find.text('Rabies'), findsOneWidget);
    expect(find.byType(FloatingActionButton), findsNothing);
  });

  testWidgets('the weight filter shows a chart with two weight entries', (tester) async {
    ApiClient.httpClient = MockClient((_) async => http.Response(entriesJson, 200, headers: utf8Json));
    await tester.pumpWidget(app(TimelineScreen(pet: pet('owner'))));
    await tester.pumpAndSettle();
    expect(find.byType(WeightChart), findsNothing);
    // The chips scroll sideways; bring this one into view first.
    await tester.ensureVisible(find.widgetWithText(ChoiceChip, 'Βάρος'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(ChoiceChip, 'Βάρος'));
    await tester.pumpAndSettle();
    expect(find.byType(WeightChart), findsOneWidget);
    expect(find.byType(LineChart), findsOneWidget);
    expect(find.text('Rabies'), findsNothing);
  });

  testWidgets('the weight chart needs at least two points', (tester) async {
    await tester.pumpWidget(app(Scaffold(
      body: WeightChart(points: [WeightPoint(DateTime(2026, 1, 1), 10)]),
    )));
    expect(find.byType(LineChart), findsNothing);
    await tester.pumpWidget(app(Scaffold(
      body: WeightChart(points: [WeightPoint(DateTime(2026, 3, 1), 12), WeightPoint(DateTime(2026, 1, 1), 10)]),
    )));
    expect(find.byType(LineChart), findsOneWidget);
  });

  testWidgets('choosing Weight in the form shows the weight field and hides the title', (tester) async {
    await tester.pumpWidget(app(EntryFormScreen(pet: pet('owner'))));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('entry-title')), findsOneWidget);
    expect(find.byKey(const Key('entry-weight')), findsNothing);

    await tester.tap(find.byKey(const Key('entry-type')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Βάρος').last);
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('entry-weight')), findsOneWidget);
    expect(find.byKey(const Key('entry-title')), findsNothing);
  });

  testWidgets('saving a note sends it and a missing title is refused in Greek', (tester) async {
    final bodies = <Map<String, dynamic>>[];
    ApiClient.httpClient = MockClient((request) async {
      bodies.add(jsonDecode(request.body) as Map<String, dynamic>);
      return http.Response('{"id":"e9","pet_id":"p1","type":"note","entry_date":"2026-01-10","title":"Hi","files":[]}', 201);
    });
    await tester.pumpWidget(app(EntryFormScreen(pet: pet('owner'), initialType: 'note')));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Αποθήκευση'));
    await tester.tap(find.text('Αποθήκευση'));
    await tester.pumpAndSettle();
    expect(find.text('Υποχρεωτικό πεδίο'), findsOneWidget);
    expect(bodies, isEmpty);

    await tester.enterText(find.byKey(const Key('entry-title')), 'Νέα τροφή');
    await tester.ensureVisible(find.text('Αποθήκευση'));
    await tester.tap(find.text('Αποθήκευση'));
    await tester.pumpAndSettle();
    expect(bodies.single['title'], 'Νέα τροφή');
    expect(bodies.single['type'], 'note');
  });
}
