import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:petapp/core/lock_gate.dart';
import 'package:petapp/l10n/app_localizations.dart';

class Fakes {
  bool enabled = false;
  bool available = true;
  bool unlockSucceeds = false;
  int signOuts = 0;
  DateTime clock = DateTime(2026, 12, 19, 12, 0);
}

Widget app(Fakes f, {bool? signedIn = true}) => MaterialApp(
      locale: const Locale('el'),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      builder: (context, child) => LockGate(
        signedIn: signedIn,
        isEnabled: () async => f.enabled,
        isAvailable: () async => f.available,
        authenticate: (_) async => f.unlockSucceeds,
        onSignOut: () async => f.signOuts += 1,
        now: () => f.clock,
        child: child!,
      ),
      home: Builder(
        builder: (context) => Scaffold(
          body: TextButton(
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const Scaffold(body: Text('Secret page'))),
            ),
            child: const Text('Open'),
          ),
        ),
      ),
    );

Future<void> background(WidgetTester tester, Fakes f, Duration away) async {
  tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
  await tester.pump();
  f.clock = f.clock.add(away);
  tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
  await tester.pumpAndSettle();
}

const lockTitle = 'Ξεκλείδωμα PetApp';

void main() {
  testWidgets('a screen opened on top of home is covered when the app returns after 5 minutes', (tester) async {
    final f = Fakes();
    await tester.pumpWidget(app(f));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();
    expect(find.text('Secret page'), findsOneWidget);

    f.enabled = true;
    await background(tester, f, const Duration(minutes: 6));

    expect(find.text(lockTitle), findsOneWidget);
    expect(find.text('Secret page'), findsNothing);
  });

  testWidgets('unlocking shows the same screen again', (tester) async {
    final f = Fakes();
    await tester.pumpWidget(app(f));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();
    f.enabled = true;
    await background(tester, f, const Duration(minutes: 6));

    f.unlockSucceeds = true;
    await tester.tap(find.text('Ξεκλείδωμα'));
    await tester.pumpAndSettle();
    expect(find.text(lockTitle), findsNothing);
    expect(find.text('Secret page'), findsOneWidget);
  });

  testWidgets('does not lock after 4 minutes away', (tester) async {
    final f = Fakes()..enabled = false;
    await tester.pumpWidget(app(f));
    await tester.pumpAndSettle();
    f.enabled = true;
    await background(tester, f, const Duration(minutes: 4));
    expect(find.text(lockTitle), findsNothing);
    expect(find.text('Open'), findsOneWidget);
  });

  testWidgets('does not lock when the owner has not turned the lock on', (tester) async {
    final f = Fakes();
    await tester.pumpWidget(app(f));
    await tester.pumpAndSettle();
    await background(tester, f, const Duration(hours: 3));
    expect(find.text(lockTitle), findsNothing);
  });

  testWidgets('locks when the app is opened with a saved sign-in', (tester) async {
    final f = Fakes()..enabled = true;
    await tester.pumpWidget(app(f));
    await tester.pumpAndSettle();
    expect(find.text(lockTitle), findsOneWidget);
    expect(find.text('Open'), findsNothing);
  });

  testWidgets('never locks while signed out', (tester) async {
    final f = Fakes()..enabled = true;
    await tester.pumpWidget(app(f, signedIn: false));
    await tester.pumpAndSettle();
    expect(find.text(lockTitle), findsNothing);
    await background(tester, f, const Duration(hours: 1));
    expect(find.text(lockTitle), findsNothing);
    expect(find.text('Open'), findsOneWidget);
  });

  testWidgets('sign out on the lock screen signs out', (tester) async {
    final f = Fakes()..enabled = true;
    await tester.pumpWidget(app(f));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Αποσύνδεση'));
    await tester.pumpAndSettle();
    expect(f.signOuts, 1);
  });

  testWidgets('shows nothing of the app while the saved sign-in is still being checked', (tester) async {
    final f = Fakes()..enabled = true;
    await tester.pumpWidget(app(f, signedIn: null));
    await tester.pump();
    expect(find.text('Open'), findsNothing);
  });
}
