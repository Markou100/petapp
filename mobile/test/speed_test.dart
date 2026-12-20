import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/core/authed_image.dart';
import 'package:petapp/core/lazy_indexed_stack.dart';
import 'package:petapp/features/auth/auth_provider.dart';
import 'package:petapp/features/reminders/notification_plan.dart';
import 'package:petapp/features/reminders/reminders_store.dart';

http.Response json(Object? body, [int status = 200]) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8'});

Map<String, dynamic> reminder(String id, {int inDays = 1}) => {
      'id': id, 'pet_id': 'p1', 'pet_name': 'Rex', 'type': 'custom', 'title': 'Walk $id', 'repeat_kind': 'none',
      'next_due_on': DateTime.now().add(Duration(days: inDays)).toIso8601String().substring(0, 10), 'can_edit': true,
    };

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() {
    FlutterSecureStorage.setMockInitialValues({'token': 'abc'});
    ApiClient.requestTimeout = const Duration(seconds: 15);
  });

  group('a request that never answers', () {
    test('gives up after the time allowed, instead of leaving the screen waiting for ever', () async {
      ApiClient.requestTimeout = const Duration(milliseconds: 50);
      ApiClient.httpClient = MockClient((request) => Completer<http.Response>().future);
      for (final call in [() => ApiClient.get('/pets'), () => ApiClient.post('/pets', {}), () => ApiClient.put('/pets/1', {}), () => ApiClient.delete('/pets/1')]) {
        await expectLater(call(), throwsA(isA<TimeoutException>()));
      }
    });

    test('a slow answer inside the time allowed still arrives', () async {
      ApiClient.requestTimeout = const Duration(milliseconds: 500);
      ApiClient.httpClient = MockClient((request) async {
        await Future<void>.delayed(const Duration(milliseconds: 30));
        return json([1]);
      });
      expect(await ApiClient.get('/pets'), [1]);
    });
  });

  group('pet photos', () {
    testWidgets('with the sign-in already known, the picture is asked for at once, sized for where it is shown', (tester) async {
      await ApiClient.getToken();
      await tester.pumpWidget(const MaterialApp(home: SizedBox(width: 56, height: 56, child: AuthedImage('/api/files/abc', placeholder: Text('placeholder'), cacheWidth: 168))));
      // First frame: no wait for storage, so no placeholder-only frame.
      final image = tester.widget<Image>(find.byType(Image));
      expect(image.image, isA<ResizeImage>());
      expect((image.image as ResizeImage).width, 168);
      expect(image.gaplessPlayback, isTrue);
    });

    testWidgets('an address on another site never gets the sign-in', (tester) async {
      await ApiClient.getToken();
      await tester.pumpWidget(const MaterialApp(home: AuthedImage('https://evil.example/x.png', placeholder: Text('placeholder'))));
      expect(find.byType(Image), findsNothing);
      expect(find.text('placeholder'), findsOneWidget);
    });
  });

  group('opening the app', () {
    test('someone already signed in gets in at once; the server is asked in the background', () async {
      final answer = Completer<http.Response>();
      ApiClient.httpClient = MockClient((request) => answer.future);
      final auth = AuthProvider();
      await Future<void>.delayed(const Duration(milliseconds: 20));
      expect(auth.isLoading, isFalse);
      expect(auth.isAuthenticated, isTrue);
      answer.complete(json({'id': 'u1', 'email': 'maria@example.com'}));
      await Future<void>.delayed(const Duration(milliseconds: 20));
      expect(auth.user?['email'], 'maria@example.com');
    });

    test('who they are is remembered from last time, so screens that need it do not wait', () async {
      FlutterSecureStorage.setMockInitialValues({'token': 'abc', 'user': jsonEncode({'id': 'u1', 'email': 'maria@example.com', 'name': 'Maria'})});
      ApiClient.httpClient = MockClient((request) => Completer<http.Response>().future);
      final auth = AuthProvider();
      await Future<void>.delayed(const Duration(milliseconds: 20));
      expect(auth.user?['name'], 'Maria');
    });

    test('a sign-in the server no longer accepts is ended when the answer comes', () async {
      ApiClient.httpClient = MockClient((request) async => json({'error': 'Invalid token', 'code': 'invalid_token'}, 401));
      final auth = AuthProvider();
      await Future<void>.delayed(const Duration(milliseconds: 50));
      expect(auth.isAuthenticated, isFalse);
      expect(await ApiClient.getToken(), isNull);
    });

    test('with no sign-in stored, nobody is let in', () async {
      FlutterSecureStorage.setMockInitialValues({});
      ApiClient.httpClient = MockClient((request) async => json({}));
      final auth = AuthProvider();
      await Future<void>.delayed(const Duration(milliseconds: 20));
      expect(auth.isLoading, isFalse);
      expect(auth.isAuthenticated, isFalse);
    });
  });

  testWidgets('tabs are built when first opened and then kept, so going back to one shows it at once', (tester) async {
    final built = <int>[];
    Widget tab(int n) => Builder(builder: (context) {
          built.add(n);
          return _Counter(label: 'tab $n');
        });
    Widget stack(int index) => MaterialApp(home: LazyIndexedStack(index: index, builders: [(_) => tab(0), (_) => tab(1), (_) => tab(2)]));

    await tester.pumpWidget(stack(0));
    expect(built.toSet(), {0});
    await tester.tap(find.text('tab 0: 0'));
    await tester.pump();
    expect(find.text('tab 0: 1'), findsOneWidget);

    await tester.pumpWidget(stack(1));
    expect(built.toSet(), {0, 1});
    expect(find.text('tab 1: 0'), findsOneWidget);
    expect(find.text('tab 0: 1'), findsNothing);

    await tester.pumpWidget(stack(0));
    // The first tab was not thrown away: its state is still there.
    expect(find.text('tab 0: 1'), findsOneWidget);
    expect(built.toSet(), {0, 1});
  });

  group('reminders', () {
    late List<List<PlannedNotification>> scheduled;
    late Completer<void>? scheduleGate;
    late List<Map<String, dynamic>> server;
    late List<String> calls;
    Completer<http.Response>? doneGate;

    RemindersStore makeStore() => RemindersStore(
          schedule: (plan) async {
            if (scheduleGate != null) await scheduleGate!.future;
            scheduled.add(plan);
          },
          readSnoozes: () async => {},
          writeSnoozes: (_) async {},
        );

    setUp(() {
      scheduled = [];
      scheduleGate = null;
      doneGate = null;
      calls = [];
      server = [reminder('r1'), reminder('r2', inDays: 2)];
      ApiClient.httpClient = MockClient((request) async {
        calls.add('${request.method} ${request.url.path}');
        if (request.method == 'POST') {
          if (doneGate != null) return doneGate!.future;
          server.removeWhere((r) => request.url.path.contains(r['id'] as String));
          return json({'ok': true});
        }
        return json(server);
      });
    });

    test('loading does not wait for the phone to schedule its notifications', () async {
      scheduleGate = Completer<void>();
      final store = makeStore();
      await store.load().timeout(const Duration(seconds: 1));
      expect(store.reminders.length, 2);
      expect(scheduled, isEmpty);
      scheduleGate!.complete();
      await store.whenScheduled;
      expect(scheduled.length, 1);
    });

    test('loading again with nothing changed does not reschedule', () async {
      final store = makeStore();
      await store.load();
      await store.whenScheduled;
      await store.load();
      await store.load();
      await store.whenScheduled;
      expect(scheduled.length, 1);

      server.add(reminder('r3', inDays: 3));
      await store.load();
      await store.whenScheduled;
      expect(scheduled.length, 2);
    });

    test('after signing out and in again, notifications are scheduled afresh', () async {
      final store = makeStore();
      await store.load();
      await store.whenScheduled;
      await store.clear();
      await store.load();
      await store.whenScheduled;
      // Scheduled, cleared (an empty plan), scheduled again.
      expect(scheduled.map((p) => p.isEmpty), [false, true, false]);
    });

    test('marking done takes the reminder off the list at once, before the server answers', () async {
      final store = makeStore();
      await store.load();
      doneGate = Completer<http.Response>();
      var changes = 0;
      store.addListener(() => changes += 1);
      final done = store.markDoneById('r1', '2026-12-21');
      await Future<void>.delayed(Duration.zero);
      expect(store.reminders.map((r) => r.id), ['r2']);
      expect(changes, 1);
      server.removeWhere((r) => r['id'] == 'r1');
      doneGate!.complete(json({'ok': true}));
      await done;
      expect(store.reminders.map((r) => r.id), ['r2']);
    });

    test('if the server refuses, the reminder comes back and the failure is reported', () async {
      final store = makeStore();
      await store.load();
      doneGate = Completer<http.Response>()..complete(json({'error': 'x', 'code': 'validation_failed'}, 400));
      await expectLater(store.markDoneById('r1', '2026-12-21'), throwsA(isA<ApiException>()));
      expect(store.reminders.map((r) => r.id).toSet(), {'r1', 'r2'});
    });
  });
}

class _Counter extends StatefulWidget {
  final String label;
  const _Counter({required this.label});

  @override
  State<_Counter> createState() => _CounterState();
}

class _CounterState extends State<_Counter> {
  int _taps = 0;

  @override
  Widget build(BuildContext context) => GestureDetector(onTap: () => setState(() => _taps += 1), child: Text('${widget.label}: $_taps'));
}
