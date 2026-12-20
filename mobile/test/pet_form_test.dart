import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/features/pets/add_pet_screen.dart';
import 'package:petapp/features/pets/pet_detail_screen.dart';
import 'package:petapp/features/pets/pet_model.dart';
import 'package:petapp/l10n/app_localizations.dart';

Widget app(Widget home) => MaterialApp(
      locale: const Locale('el'),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: home,
    );

Pet pet(String role, {String? deceasedAt}) => Pet.fromJson({
      'id': 'p1',
      'name': 'Rex',
      'species': 'dog',
      'role': role,
      'members_count': 2,
      'deceased_at': deceasedAt,
    });

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({'token': 'abc'});
  });

  testWidgets('the form offers all eight species in Greek', (tester) async {
    await tester.pumpWidget(app(const AddPetScreen()));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Σκύλος'));
    await tester.pumpAndSettle();
    for (final name in ['Σκύλος', 'Γάτα', 'Κουνέλι', 'Πουλί', 'Τρωκτικό', 'Ερπετό', 'Ψάρι', 'Άλλο']) {
      expect(find.text(name), findsWidgets, reason: name);
    }
  });

  testWidgets('saving sends the new fields', (tester) async {
    late Map<String, dynamic> sent;
    ApiClient.httpClient = MockClient((request) async {
      sent = jsonDecode(request.body) as Map<String, dynamic>;
      return http.Response('{"id":"p9","name":"Luna","species":"dog","role":"owner"}', 201);
    });
    await tester.pumpWidget(app(const AddPetScreen()));
    await tester.pumpAndSettle();

    await tester.enterText(find.byKey(const Key('pet-name')), 'Luna');
    await tester.enterText(find.byKey(const Key('pet-colour')), 'λευκό');
    await tester.enterText(find.byKey(const Key('pet-microchip')), '900123456789012');
    await tester.ensureVisible(find.text('Αποθήκευση'));
    await tester.tap(find.text('Αποθήκευση'));
    await tester.pumpAndSettle();

    expect(sent['name'], 'Luna');
    expect(sent['species'], 'dog');
    expect(sent['colour'], 'λευκό');
    expect(sent['microchip'], '900123456789012');
    expect(sent.containsKey('neutered'), isTrue);
  });

  testWidgets('a wrong microchip is refused on the phone with the Greek message', (tester) async {
    var requests = 0;
    ApiClient.httpClient = MockClient((_) async {
      requests += 1;
      return http.Response('{}', 201);
    });
    await tester.pumpWidget(app(const AddPetScreen()));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('pet-name')), 'Luna');
    await tester.enterText(find.byKey(const Key('pet-microchip')), '12345');
    await tester.ensureVisible(find.text('Αποθήκευση'));
    await tester.tap(find.text('Αποθήκευση'));
    await tester.pumpAndSettle();
    expect(find.text('Ο αριθμός microchip έχει 15 ψηφία'), findsOneWidget);
    expect(requests, 0);
  });

  testWidgets('an owner sees edit and delete on the pet screen', (tester) async {
    await tester.pumpWidget(app(PetDetailScreen(pet: pet('owner'))));
    await tester.pumpAndSettle();
    expect(find.byIcon(Icons.edit), findsOneWidget);
    expect(find.text('Εμφάνιση σε κτηνίατρο'), findsOneWidget);
    // The list is long; the last actions are built once scrolled to.
    await tester.scrollUntilVisible(find.text('Διαγραφή κατοικιδίου'), 200, scrollable: find.byType(Scrollable).first);
    expect(find.text('Διαγραφή κατοικιδίου'), findsOneWidget);
    expect(find.text('Κοινή χρήση'), findsOneWidget);
    expect(find.text('Κωδικός κολάρου'), findsOneWidget);
  });

  testWidgets('a carer sees no edit or delete action, and a shared label', (tester) async {
    await tester.pumpWidget(app(PetDetailScreen(pet: pet('carer'))));
    await tester.pumpAndSettle();
    expect(find.byIcon(Icons.edit), findsNothing);
    expect(find.text('Διαγραφή κατοικιδίου'), findsNothing);
    expect(find.text('Κοινόχρηστο με εσάς'), findsOneWidget);
    expect(find.text('Εμφάνιση σε κτηνίατρο'), findsNothing);
    await tester.scrollUntilVisible(find.text('Αποχώρηση από αυτό το κατοικίδιο'), 200, scrollable: find.byType(Scrollable).first);
    expect(find.text('Αποχώρηση από αυτό το κατοικίδιο'), findsOneWidget);
    expect(find.text('Κωδικός κολάρου'), findsOneWidget);
  });

  testWidgets('a pet that has passed away says so', (tester) async {
    await tester.pumpWidget(app(PetDetailScreen(pet: pet('owner', deceasedAt: '2026-11-30'))));
    await tester.pumpAndSettle();
    expect(find.textContaining('Έχει φύγει από τη ζωή'), findsOneWidget);
  });
}
