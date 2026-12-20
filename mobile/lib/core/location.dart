import 'package:geolocator/geolocator.dart';

typedef Place = ({double lat, double lng});

/// Where the phone is, or null when it cannot or may not say. Never waits long.
Future<Place?> phonePlace() async {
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
