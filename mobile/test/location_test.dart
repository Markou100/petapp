import 'package:flutter_test/flutter_test.dart';
import 'package:petapp/core/location.dart';

void main() {
  test('a place found a moment ago is used again for lists, instead of waiting for the satellites each time', () async {
    var asked = 0;
    var now = DateTime(2026, 12, 20, 10, 0);
    final places = PlaceCache(fetch: () async {
      asked += 1;
      return (lat: 37.97 + asked, lng: 23.73);
    }, clock: () => now);

    final first = await places.recent();
    now = now.add(const Duration(seconds: 90));
    expect(await places.recent(), first);
    expect(asked, 1);

    // After two minutes it is asked for again.
    now = now.add(const Duration(seconds: 40));
    expect((await places.recent())!.lat, 37.97 + 2);
    expect(asked, 2);
  });

  test('where exactness matters (checking in, marking a pet missing) the phone is always asked afresh', () async {
    var asked = 0;
    final places = PlaceCache(fetch: () async {
      asked += 1;
      return (lat: 37.97, lng: 23.73);
    }, clock: DateTime.now);
    await places.recent();
    await places.fresh();
    await places.fresh();
    expect(asked, 3);
    // A fresh place serves the next list too.
    await places.recent();
    expect(asked, 3);
  });

  test('no place is never remembered: the next ask tries again', () async {
    var asked = 0;
    final places = PlaceCache(fetch: () async {
      asked += 1;
      return asked == 1 ? null : (lat: 37.97, lng: 23.73);
    }, clock: DateTime.now);
    expect(await places.recent(), isNull);
    expect(await places.recent(), isNotNull);
  });

  test('two screens asking at the same moment share one answer', () async {
    var asked = 0;
    final places = PlaceCache(fetch: () async {
      asked += 1;
      await Future<void>.delayed(const Duration(milliseconds: 20));
      return (lat: 37.97, lng: 23.73);
    }, clock: DateTime.now);
    await Future.wait([places.recent(), places.recent(), places.recent()]);
    expect(asked, 1);
  });
}
