import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:petapp/main.dart' as app;

// Opens the real app against a running server and walks through its screens, taking a
// picture of each. Run with:
//   flutter drive --driver test_driver/integration_test.dart --target integration_test/walkthrough_test.dart \
//     --dart-define=API_BASE_URL=http://localhost:3000/api --dart-define=DEMO_TOKEN=<a session token>
// The server needs an account with pets and records for the pictures to show anything.
void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  const token = String.fromEnvironment('DEMO_TOKEN');
  const shotUrl = String.fromEnvironment('SHOT_URL');
  const petName = String.fromEnvironment('DEMO_PET', defaultValue: 'Ρεξ');

  testWidgets('walk through the app', (tester) async {
    final l10n = lookupAppLocalizations(const Locale('el'));
    final problems = <String>[];
    var shot = 0;

    // Screens with a spinner or a map never "settle": give them a fixed time instead.
    Future<void> wait([int seconds = 2]) async {
      for (var i = 0; i < seconds * 5; i++) {
        await tester.pump(const Duration(milliseconds: 200));
      }
    }

    Future<void> picture(String name) async {
      shot += 1;
      final file = '${shot.toString().padLeft(2, '0')}-$name';
      // With a helper listening on the computer, it photographs the simulator's screen at
      // this very moment (system dialogs and the map included). Otherwise the app
      // photographs itself, and the pictures are handed over when the walkthrough ends.
      if (shotUrl.isEmpty) {
        await binding.takeScreenshot(file);
        return;
      }
      await tester.runAsync(() async {
        final client = HttpClient();
        try {
          final request = await client.getUrl(Uri.parse('$shotUrl?name=$file'));
          await (await request.close()).drain<void>();
        } finally {
          client.close();
        }
      });
    }

    Future<bool> tap(Finder what, String label) async {
      try {
        if (what.evaluate().isEmpty) {
          await tester.scrollUntilVisible(what, 250, scrollable: find.byType(Scrollable).first, maxScrolls: 20);
        }
        await tester.ensureVisible(what.first);
        await tester.pump(const Duration(milliseconds: 200));
        await tester.tap(what.first, warnIfMissed: false);
        await wait();
        return true;
      } catch (e) {
        problems.add('could not open "$label": ${e.toString().split('\n').first}');
        return false;
      }
    }

    // Goes back the way the system's back gesture does, wherever the page is scrolled to.
    Future<void> back() async {
      await Navigator.of(tester.element(find.byType(Scaffold).last)).maybePop();
      await wait(1);
    }

    /// Opens a row, takes its picture, and comes back.
    Future<void> visit(String label, String name) async {
      if (await tap(find.text(label), label)) {
        await picture(name);
        final failure = tester.takeException();
        if (failure != null) problems.add('"$label" raised: ${failure.toString().split('\n').first}');
        await back();
      }
    }

    // The helper, if there is one, allows location for the freshly installed app, so no
    // system prompt covers the pictures.
    if (shotUrl.isNotEmpty) {
      final client = HttpClient();
      try {
        await (await (await client.getUrl(Uri.parse('${shotUrl.replaceFirst('/shot', '/grant')}'))).close()).drain<void>();
      } catch (_) {
      } finally {
        client.close();
      }
    }
    await ApiClient.setToken(token);
    // The pictures are taken in Greek, whatever language the phone is set to.
    await const FlutterSecureStorage().write(key: 'locale', value: 'el');
    app.main();
    await wait(4);
    await picture('home');

    // The "+" in the middle of the bottom bar.
    if (await tap(find.bySemanticsLabel(l10n.quickAdd), l10n.quickAdd)) {
      await picture('quick-add');
      await tester.tapAt(const Offset(20, 80));
      await wait(1);
    }

    // One pet, screen by screen.
    if (await tap(find.text(petName), petName)) {
      await picture('pet');
      await visit(l10n.timeline, 'timeline');
      await visit(l10n.reminders, 'reminders');
      await visit(l10n.tileVet, 'vet-code');
      await visit(l10n.tileCollar, 'collar-code');
      await visit(l10n.tileLost, 'lost-pet');
      await visit(l10n.tileCard, 'share-cards');
      await visit(l10n.tileWishes, 'wish-list');
      await visit(l10n.sharing, 'sharing');
      await picture('pet-lower-part');
      await back();
    }

    // The tabs.
    if (await tap(find.text(l10n.navMap), l10n.navMap)) {
      await wait(3);
      await picture('map');
      if (await tap(find.text('Καφέ Πλατεία'), 'a place on the map')) {
        await picture('place-details');
        await tester.tapAt(const Offset(20, 80));
        await wait(1);
      }
    }
    if (await tap(find.text(l10n.navOffers), l10n.navOffers)) {
      await picture('offers');
      if (await tap(find.text('Maxi Adult 15kg'), 'an offer')) {
        await picture('offer-with-code');
        await back();
      }
    }
    if (await tap(find.text(l10n.navProfile), l10n.navProfile)) {
      await picture('profile');
      await visit(l10n.notifSettings, 'notification-settings');
      if (await tap(find.byIcon(Icons.settings), 'settings')) {
        await picture('settings');
        await visit(l10n.helpTitle, 'lost-pets-near-you');
        await back();
      }
    }

    // Anything that would not open is reported, after every picture that could be taken was.
    expect(problems, isEmpty, reason: problems.join('\n'));
  });
}
