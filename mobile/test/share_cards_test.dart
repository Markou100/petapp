import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:petapp/features/cards/occasions.dart';
import 'package:petapp/features/cards/share_card.dart';
import 'package:petapp/features/cards/share_card_screen.dart';
import 'package:petapp/features/pets/pet_model.dart';
import 'package:petapp/l10n/app_localizations.dart';

Pet pet({DateTime? born, DateTime? joined, DateTime? died, String role = 'owner', String name = 'Rex'}) =>
    Pet(id: 'p1', name: name, species: 'dog', dateOfBirth: born, joinedOn: joined, deceasedAt: died, role: role);

Widget app(Widget home) => MaterialApp(
      locale: const Locale('el'),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: home,
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => FlutterSecureStorage.setMockInitialValues({'token': 'abc'}));

  group('occasions', () {
    final today = DateTime(2026, 12, 20);

    test('a birthday today, with the age', () {
      final found = occasionsToday(pet(born: DateTime(2022, 12, 20)), today);
      expect(found, [const Occasion(OccasionKind.birthday, 4)]);
    });

    test('nothing on other days, in the year the pet was born, or without a date', () {
      expect(occasionsToday(pet(born: DateTime(2022, 12, 19)), today), isEmpty);
      expect(occasionsToday(pet(born: DateTime(2026, 12, 20)), today), isEmpty);
      expect(occasionsToday(pet(), today), isEmpty);
    });

    test('the anniversary of joining the family', () {
      expect(occasionsToday(pet(joined: DateTime(2025, 12, 20)), today), [const Occasion(OccasionKind.anniversary, 1)]);
      expect(occasionsToday(pet(born: DateTime(2020, 12, 20), joined: DateTime(2021, 12, 20)), today).map((o) => o.kind),
          [OccasionKind.birthday, OccasionKind.anniversary]);
    });

    test('a pet born on 29 February has its day on 28 February in other years, and on the 29th in leap years', () {
      final leapling = pet(born: DateTime(2024, 2, 29));
      expect(occasionsToday(leapling, DateTime(2026, 2, 28)), [const Occasion(OccasionKind.birthday, 2)]);
      expect(occasionsToday(leapling, DateTime(2026, 3, 1)), isEmpty);
      expect(occasionsToday(leapling, DateTime(2028, 2, 29)), [const Occasion(OccasionKind.birthday, 4)]);
      expect(occasionsToday(leapling, DateTime(2028, 2, 28)), isEmpty);
    });

    test('never for a pet that has passed away, or one the person does not own', () {
      expect(occasionsToday(pet(born: DateTime(2022, 12, 20), died: DateTime(2025, 1, 1)), today), isEmpty);
      expect(occasionsToday(pet(born: DateTime(2022, 12, 20), role: 'carer'), today), isEmpty);
    });

    test('a places milestone is the highest one reached', () {
      expect(placesMilestone(0), isNull);
      expect(placesMilestone(1), 1);
      expect(placesMilestone(4), 1);
      expect(placesMilestone(5), 5);
      expect(placesMilestone(12), 10);
      expect(placesMilestone(300), 25);
    });

    test('the cards on offer for a pet: today’s occasions and the milestone, for owners of living pets only', () {
      final cards = cardsFor(pet(born: DateTime(2022, 12, 20)), today, placesVisited: 6);
      expect(cards, [const Occasion(OccasionKind.birthday, 4), const Occasion(OccasionKind.places, 5)]);
      expect(cardsFor(pet(role: 'carer'), today, placesVisited: 6), isEmpty);
      expect(cardsFor(pet(died: DateTime(2025, 1, 1)), today, placesVisited: 6), isEmpty);
      expect(cardsFor(pet(), today, placesVisited: 0), isEmpty);
    });
  });

  testWidgets('the card shows the pet’s name, the line and the app mark, in both shapes', (tester) async {
    for (final shape in CardShape.values) {
      await tester.pumpWidget(app(Scaffold(body: Center(child: ShareCard(petName: 'Rex', line: 'Σήμερα γίνεται 4!', shape: shape, photo: null)))));
      expect(find.text('Rex'), findsOneWidget);
      expect(find.text('Σήμερα γίνεται 4!'), findsOneWidget);
      expect(find.textContaining('PetApp'), findsOneWidget);
      final size = tester.getSize(find.byType(ShareCard));
      expect((size.width / size.height).toStringAsFixed(2), shape == CardShape.square ? '1.00' : (9 / 16).toStringAsFixed(2));
      expect(tester.takeException(), isNull);
    }
  });

  testWidgets('the screen writes the line for the occasion, lets the owner change shape, and hands the picture to the share menu', (tester) async {
    final shared = <Uint8List>[];
    await tester.pumpWidget(app(ShareCardScreen(
      pet: pet(born: DateTime(2022, 12, 20)),
      occasion: const Occasion(OccasionKind.birthday, 4),
      render: (_) async => Uint8List.fromList([1, 2, 3]),
      share: (png) async => shared.add(png),
    )));
    await tester.pumpAndSettle();
    expect(find.textContaining('4'), findsWidgets);
    expect(find.text('Rex'), findsOneWidget);

    await tester.tap(find.text('Τετράγωνο'));
    await tester.pumpAndSettle();
    final size = tester.getSize(find.byType(ShareCard));
    expect((size.width / size.height).toStringAsFixed(2), '1.00');

    await tester.tap(find.text('Κοινοποίηση'));
    await tester.pumpAndSettle();
    expect(shared.single, [1, 2, 3]);
  });

  testWidgets('if the picture cannot be made, the owner is told and nothing is shared', (tester) async {
    final shared = <Uint8List>[];
    await tester.pumpWidget(app(ShareCardScreen(
      pet: pet(),
      occasion: const Occasion(OccasionKind.places, 5),
      render: (_) async => null,
      share: (png) async => shared.add(png),
    )));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Κοινοποίηση'));
    await tester.pumpAndSettle();
    expect(shared, isEmpty);
    expect(find.byType(SnackBar), findsOneWidget);
  });

  testWidgets('the card is really turned into a PNG picture', (tester) async {
    final shared = <Uint8List>[];
    await tester.pumpWidget(app(ShareCardScreen(
      pet: pet(),
      occasion: const Occasion(OccasionKind.places, 5),
      share: (png) async => shared.add(png),
    )));
    await tester.pumpAndSettle();
    // Making a picture needs the real engine clock, which tests hold still by default.
    await tester.runAsync(() async {
      await tester.tap(find.text('Κοινοποίηση'));
      await Future<void>.delayed(const Duration(milliseconds: 500));
    });
    await tester.pumpAndSettle();
    expect(shared.length, 1);
    // Every PNG file starts with these bytes.
    expect(shared.single.sublist(0, 4), [0x89, 0x50, 0x4e, 0x47]);
    expect(shared.single.length, greaterThan(1000));
    // The picture is always 1080 wide, whatever the size of the phone's screen (bytes 16-19 of a PNG).
    final width = ByteData.sublistView(shared.single, 16, 20).getUint32(0);
    expect(width, 1080);
  });

  test('a pet carries the day it joined the family to and from the server', () {
    final p = Pet.fromJson({'id': 'p1', 'name': 'Rex', 'species': 'dog', 'joined_on': '2024-03-15'});
    expect(p.joinedOn, DateTime(2024, 3, 15));
    expect(petRequest(name: 'Rex', species: 'dog', joinedOn: DateTime(2024, 3, 15))['joined_on'], '2024-03-15');
    expect(petRequest(name: 'Rex', species: 'dog')['joined_on'], isNull);
  });
}
