import 'package:geolocator/geolocator.dart';

typedef Place = ({double lat, double lng});

/// Remembers where the phone was a moment ago.
///
/// Asking the phone for a new position can take many seconds. A list of nearby things
/// does not need one each time it is opened, so for two minutes the last answer is used
/// again. Where exactness matters (checking in at a place, marking where a pet was last
/// seen) the phone is always asked afresh.
class PlaceCache {
  final Future<Place?> Function() _fetch;
  final DateTime Function() _clock;
  static const keepFor = Duration(minutes: 2);

  PlaceCache({required Future<Place?> Function() fetch, required DateTime Function() clock})
      : _fetch = fetch,
        _clock = clock;

  Place? _last;
  DateTime? _at;
  Future<Place?>? _asking;

  /// Asks the phone now. Several callers at the same moment share one answer.
  Future<Place?> fresh() {
    return _asking ??= _fetch().then((place) {
      if (place != null) {
        _last = place;
        _at = _clock();
      }
      return place;
    }).whenComplete(() => _asking = null);
  }

  /// The place from the last two minutes if there is one; otherwise asks the phone.
  Future<Place?> recent() async {
    final at = _at;
    if (_last != null && at != null && _clock().difference(at) < keepFor) return _last;
    return fresh();
  }
}

Future<Place?> _askPhone() async {
  try {
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) permission = await Geolocator.requestPermission();
    if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) return null;
    final position = await Geolocator.getCurrentPosition().timeout(const Duration(seconds: 15));
    return (lat: position.latitude, lng: position.longitude);
  } catch (_) {
    return null;
  }
}

final _places = PlaceCache(fetch: _askPhone, clock: DateTime.now);

/// Where the phone is, for showing what is nearby: quick, and at most two minutes old.
/// Null when the phone cannot or may not say.
Future<Place?> phonePlace() => _places.recent();

/// Where the phone is right now, for anything that records a place.
Future<Place?> freshPhonePlace() => _places.fresh();
