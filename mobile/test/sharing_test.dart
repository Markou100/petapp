import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:petapp/core/api_client.dart';
import 'package:petapp/features/pets/join_pet_screen.dart';
import 'package:petapp/features/pets/pet_model.dart';
import 'package:petapp/features/pets/sharing_api.dart';
import 'package:petapp/features/pets/sharing_screen.dart';
import 'package:petapp/l10n/app_localizations.dart';

Widget app(Widget home) => MaterialApp(
      locale: const Locale('el'),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: home,
    );

final rex = Pet.fromJson({'id': 'p1', 'name': 'Rex', 'species': 'dog', 'role': 'owner', 'members_count': 2});

const members = '[{"user_id":"u1","role":"owner","name":"Maria","email":"maria@example.com"},'
    '{"user_id":"u2","role":"carer","name":null,"email":"nikos@example.com"}]';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({'token': 'abc'});
  });

  test('formatInviteCode groups 12 characters and ignores dashes, spaces and case', () {
    expect(formatInviteCode('abcdefgh2345'), 'ABCD-EFGH-2345');
    expect(formatInviteCode('ABCD-EFGH-2345'), 'ABCD-EFGH-2345');
    expect(formatInviteCode(' abcd efgh 2345 '), 'ABCD-EFGH-2345');
    expect(formatInviteCode('abcde'), 'ABCD-E');
    expect(formatInviteCode('abcdefgh2345zzzz'), 'ABCD-EFGH-2345');
    expect(formatInviteCode(''), '');
  });

  test('inviting posts the role and returns the code', () async {
    late http.Request seen;
    ApiClient.httpClient = MockClient((request) async {
      seen = request;
      return http.Response('{"id":"i1","role":"carer","code":"ABCD-EFGH-2345","expires_at":"2026-12-27T10:00:00Z"}', 201);
    });
    final invitation = await SharingApi.invite('p1', 'carer');
    expect(seen.method, 'POST');
    expect(seen.url.path, endsWith('/pets/p1/invitations'));
    expect(jsonDecode(seen.body), {'role': 'carer'});
    expect(invitation.code, 'ABCD-EFGH-2345');
    expect(invitation.role, 'carer');
  });

  test('joining sends the code as typed and returns the pet id', () async {
    late http.Request seen;
    ApiClient.httpClient = MockClient((request) async {
      seen = request;
      return http.Response('{"pet_id":"p1","role":"carer"}', 200);
    });
    final petId = await SharingApi.join('abcd-efgh-2345');
    expect(seen.url.path, endsWith('/invitations/accept'));
    expect(jsonDecode(seen.body), {'code': 'ABCD-EFGH-2345'});
    expect(petId, 'p1');
  });

  test('members, remove, role change, revoke and leave call the right routes', () async {
    final calls = <String>[];
    ApiClient.httpClient = MockClient((request) async {
      calls.add('${request.method} ${request.url.path.split('/api').last} ${request.body}');
      if (request.method == 'GET' && request.url.path.endsWith('/members')) return http.Response(members, 200);
      if (request.method == 'GET') return http.Response('[]', 200);
      if (request.method == 'PUT') return http.Response('{"user_id":"u2","role":"owner"}', 200);
      return http.Response('', 204);
    });
    final list = await SharingApi.members('p1');
    expect(list.map((m) => m.displayName).toList(), ['Maria', 'nikos@example.com']);
    await SharingApi.removeMember('p1', 'u2');
    await SharingApi.setRole('p1', 'u2', 'owner');
    await SharingApi.revoke('p1', 'i1');
    await SharingApi.leave('p1');
    expect(calls, [
      'GET /pets/p1/members ',
      'DELETE /pets/p1/members/u2 ',
      'PUT /pets/p1/members/u2 {"role":"owner"}',
      'DELETE /pets/p1/invitations/i1 ',
      'POST /pets/p1/members/leave {}',
    ]);
  });

  testWidgets('the sharing screen lists members with their roles in Greek', (tester) async {
    ApiClient.httpClient = MockClient((request) async {
      if (request.url.path.endsWith('/members')) return http.Response(members, 200);
      return http.Response('[]', 200);
    });
    await tester.pumpWidget(app(SharingScreen(pet: rex)));
    await tester.pumpAndSettle();
    expect(find.text('Maria'), findsOneWidget);
    expect(find.text('nikos@example.com'), findsOneWidget);
    expect(find.text('Ιδιοκτήτης'), findsOneWidget);
    expect(find.text('Φροντιστής'), findsOneWidget);
    expect(find.text('Πρόσκληση'), findsOneWidget);
  });

  testWidgets('last_owner from the server is explained in Greek', (tester) async {
    ApiClient.httpClient = MockClient((request) async {
      if (request.method == 'GET' && request.url.path.endsWith('/members')) return http.Response(members, 200);
      if (request.method == 'GET') return http.Response('[]', 200);
      return http.Response('{"error":"A pet must keep at least one owner","code":"last_owner"}', 400);
    });
    await tester.pumpWidget(app(SharingScreen(pet: rex)));
    await tester.pumpAndSettle();
    await tester.tap(find.byIcon(Icons.more_vert).first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Ορισμός ως φροντιστή'));
    await tester.pumpAndSettle();
    expect(find.textContaining('χρειάζεται τουλάχιστον έναν ιδιοκτήτη'), findsOneWidget);
  });

  testWidgets('the join screen formats the code as it is typed and shows a wrong code in Greek', (tester) async {
    ApiClient.httpClient = MockClient(
      (_) async => http.Response('{"error":"x","code":"invalid_invitation"}', 400),
    );
    await tester.pumpWidget(app(const JoinPetScreen()));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'abcdefgh2345');
    await tester.pump();
    expect(find.text('ABCD-EFGH-2345'), findsOneWidget);
    await tester.tap(find.text('Συμμετοχή'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Ο κωδικός δεν ισχύει'), findsOneWidget);
  });
}
