import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/features/pets/add_pet_screen.dart';
import 'package:petapp/features/pets/pet_model.dart';
import 'package:petapp/features/timeline/entry_form_screen.dart';
import 'package:petapp/features/timeline/timeline_models.dart';
import 'package:petapp/features/timeline/weight_chart.dart';
import 'package:petapp/l10n/app_localizations.dart';

Widget app(Widget home) => MaterialApp(
      locale: const Locale('el'),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: home,
    );

Pet pet({String? weight}) =>
    Pet.fromJson({'id': 'p1', 'name': 'Rex', 'species': 'dog', 'role': 'owner', 'weight_kg': weight});

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({'token': 'abc'});
  });

  test('chart positions count calendar days, also across the clock change', () {
    // In Greece the clocks go forward on 29 March 2026: local midnights are 23 hours apart.
    expect(daysBetween(DateTime(2026, 3, 29), DateTime(2026, 3, 30)), 1);
    expect(daysBetween(DateTime(2026, 3, 28), DateTime(2026, 3, 30)), 2);
    expect(daysBetween(DateTime(2026, 10, 25), DateTime(2026, 10, 26)), 1);
    expect(daysBetween(DateTime(2026, 1, 1), DateTime(2027, 1, 1)), 365);
    expect(daysBetween(DateTime(2026, 1, 1), DateTime(2026, 1, 1)), 0);
  });

  test('chart points are placed in date order, keeping the given order within a day', () {
    final spots = chartSpots([
      WeightPoint(DateTime(2026, 3, 30), 12),
      WeightPoint(DateTime(2026, 3, 28), 10),
      WeightPoint(DateTime(2026, 3, 29), 11),
      WeightPoint(DateTime(2026, 3, 29), 11.5),
    ]);
    expect(spots.map((s) => [s.x, s.y]).toList(), [
      [0, 10],
      [1, 11],
      [1, 11.5],
      [2, 12],
    ]);
  });

  test('a weight must survive rounding to two decimals', () {
    expect(parseWeight('0,001'), isNull);
    expect(parseWeight('0.004'), isNull);
    expect(parseWeight('0,01'), 0.01);
    expect(parseWeight('12,345'), 12.35);
    expect(parseWeight('500'), 500);
    expect(parseWeight('500,01'), isNull);
    expect(parseWeight('1e2'), isNull);
    expect(parseWeight('-3'), isNull);
    expect(weightIsValid('0,001'), isFalse);
    expect(weightIsValid('12,5'), isTrue);
  });

  test('the profile sends a weight only when it was changed on the form', () {
    final untouched = petRequest(name: 'Rex', species: 'dog', weightKg: '10', initialWeightKg: '10');
    expect(untouched.containsKey('weight_kg'), isFalse);
    final changed = petRequest(name: 'Rex', species: 'dog', weightKg: '11,5', initialWeightKg: '10');
    expect(changed['weight_kg'], 11.5);
    final fresh = petRequest(name: 'Rex', species: 'dog', weightKg: '8');
    expect(fresh['weight_kg'], 8);
    final emptyNew = petRequest(name: 'Rex', species: 'dog', weightKg: '');
    expect(emptyNew.containsKey('weight_kg'), isFalse);
  });

  testWidgets('saving a pet without touching its weight does not send the weight', (tester) async {
    late Map<String, dynamic> sent;
    ApiClient.httpClient = MockClient((request) async {
      sent = jsonDecode(request.body) as Map<String, dynamic>;
      return http.Response('{"id":"p1","name":"Rex","species":"dog","role":"owner"}', 200);
    });
    await tester.pumpWidget(app(AddPetScreen(pet: pet(weight: '10.00'))));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('pet-colour')), 'καφέ');
    await tester.ensureVisible(find.text('Αποθήκευση'));
    await tester.tap(find.text('Αποθήκευση'));
    await tester.pumpAndSettle();
    expect(sent['colour'], 'καφέ');
    expect(sent.containsKey('weight_kg'), isFalse);
  });

  testWidgets('the type cannot be changed while a new entry is being saved, and follows the saved entry', (tester) async {
    final answer = Completer<http.Response>();
    ApiClient.httpClient = MockClient((_) => answer.future);
    await tester.pumpWidget(app(EntryFormScreen(pet: pet(), initialType: 'note')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('entry-title')), 'Σημείωση');
    await tester.ensureVisible(find.text('Αποθήκευση'));
    await tester.tap(find.text('Αποθήκευση'));
    await tester.pump();

    // While the request is in flight the form is locked.
    final dropdown = tester.widget<DropdownButtonFormField<String>>(find.byKey(const Key('entry-type')));
    expect(dropdown.onChanged, isNull);
    expect(tester.widget<TextFormField>(find.byKey(const Key('entry-title'))).enabled, isFalse);

    answer.complete(http.Response(
      '{"id":"e9","pet_id":"p1","type":"note","entry_date":"2026-01-10","title":"Σημείωση","files":[]}',
      201,
      headers: {'content-type': 'application/json; charset=utf-8'},
    ));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('entry-title')), findsOneWidget);
    expect(find.byKey(const Key('entry-weight')), findsNothing);
  });

  testWidgets('a carer can read a long note: the fields are read-only, not disabled, and unbounded', (tester) async {
    final entry = TimelineEntry.fromJson({
      'id': 'e1',
      'pet_id': 'p1',
      'type': 'note',
      'entry_date': '2025-06-01',
      'title': 'A long history entry',
      'notes': List.filled(60, 'Line of the vet report.').join('\n'),
      'files': [],
    });
    final carerPet = Pet.fromJson({'id': 'p1', 'name': 'Rex', 'species': 'dog', 'role': 'carer'});
    await tester.pumpWidget(app(EntryFormScreen(pet: carerPet, entry: entry)));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    final notes = tester.widget<TextField>(
      find.descendant(of: find.byKey(const Key('entry-notes')), matching: find.byType(TextField)),
    );
    expect(notes.readOnly, isTrue);
    expect(notes.enabled, isNot(false));
    expect(notes.maxLines, isNull);
    expect(find.text('Αποθήκευση'), findsNothing);
    expect(find.textContaining('Δεν δίνει ιατρικές συμβουλές'), findsOneWidget);
  });

  testWidgets('an entry with a next-due date far in the future opens its date picker without failing', (tester) async {
    final entry = TimelineEntry.fromJson({
      'id': 'e1',
      'pet_id': 'p1',
      'type': 'vaccination',
      'entry_date': '2020-01-10',
      'title': 'Rabies',
      'next_due_date': '2045-01-10',
      'files': [],
    });
    await tester.pumpWidget(app(EntryFormScreen(pet: pet(), entry: entry)));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Επόμενη ημερομηνία'));
    await tester.tap(find.text('Επόμενη ημερομηνία'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.byType(DatePickerDialog), findsOneWidget);
  });
}
