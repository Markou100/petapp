import 'dart:math' as math;

import '../../core/api_client.dart';
import '../../core/location.dart';

/// A shop or a pet-friendly place, as the map shows it.
class Listing {
  final String type;
  final String id;
  final String name;
  final String? kind;
  final String? description;
  final String? address;
  final String? city;
  final String? phone;
  final String? hours;
  final double? lat;
  final double? lng;
  final String? photoUrl;
  final List<String> brands;
  final String? petsAllowed;
  final bool waterBowl;
  final String? sizeLimit;
  final bool visited;

  const Listing({
    required this.type,
    required this.id,
    required this.name,
    this.kind,
    this.description,
    this.address,
    this.city,
    this.phone,
    this.hours,
    this.lat,
    this.lng,
    this.photoUrl,
    this.brands = const [],
    this.petsAllowed,
    this.waterBowl = false,
    this.sizeLimit,
    this.visited = false,
  });

  factory Listing.fromJson(Map<String, dynamic> json) => Listing(
        type: json['type'] ?? 'place',
        id: json['id'],
        name: json['name'] ?? '',
        kind: json['kind'],
        description: json['description'],
        address: json['address'],
        city: json['city'],
        phone: json['phone'],
        hours: json['hours'],
        lat: (json['lat'] as num?)?.toDouble(),
        lng: (json['lng'] as num?)?.toDouble(),
        photoUrl: json['photo_url'],
        brands: ((json['brands'] as List?) ?? const []).map((b) => '$b').toList(),
        petsAllowed: json['pets_allowed'],
        waterBowl: json['water_bowl'] == true,
        sizeLimit: json['size_limit'],
        visited: json['visited'] == true,
      );

  bool get isPlace => type == 'place';
  bool get petsInside => petsAllowed == 'inside';
  bool get hasPosition => lat != null && lng != null;

  /// Metres from a point, or null when the listing has no place on the map.
  double? metresFrom(Place from) {
    if (!hasPosition) return null;
    double rad(double d) => d * math.pi / 180;
    final h = math.pow(math.sin(rad(lat! - from.lat) / 2), 2) +
        math.cos(rad(from.lat)) * math.cos(rad(lat!)) * math.pow(math.sin(rad(lng! - from.lng) / 2), 2);
    return 6371000 * 2 * math.asin(math.min(1, math.sqrt(h)));
  }
}

String formatDistance(double metres) => metres < 1000 ? '${metres.round()} m' : '${(metres / 1000).toStringAsFixed(1)} km';

final _code = RegExp(r'^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$');

/// The sticker code inside what the camera read: the bare code, or a link ending in
/// `/p/<code>`. Anything else is not a PetApp sticker and is never sent anywhere.
String? stickerCode(String scanned) {
  final text = scanned.trim();
  if (_code.hasMatch(text)) return text;
  final uri = Uri.tryParse(text);
  if (uri == null || uri.pathSegments.length != 2 || uri.pathSegments.first != 'p') return null;
  final code = uri.pathSegments.last.toUpperCase();
  return _code.hasMatch(code) ? code : null;
}

class CheckinResult {
  final bool awarded;
  final int points;
  final int total;
  final String checkinId;
  final bool askFeedback;
  final String listingName;

  const CheckinResult({
    required this.awarded,
    required this.points,
    required this.total,
    required this.checkinId,
    required this.askFeedback,
    required this.listingName,
  });

  factory CheckinResult.fromJson(Map<String, dynamic> json) => CheckinResult(
        awarded: json['awarded'] == true,
        points: (json['points'] as num?)?.toInt() ?? 0,
        total: (json['total'] as num?)?.toInt() ?? 0,
        checkinId: json['checkin_id'] ?? '',
        askFeedback: json['ask_feedback'] == true,
        listingName: (json['listing'] as Map?)?['name'] ?? '',
      );
}

class PlacesApi {
  static Future<List<Listing>> map() async {
    final data = await ApiClient.get('/map') as List;
    return data.map((l) => Listing.fromJson(l as Map<String, dynamic>)).toList();
  }

  static Future<({int total, int visits})> points() async {
    final data = await ApiClient.get('/users/me/points') as Map<String, dynamic>;
    return (total: (data['total'] as num?)?.toInt() ?? 0, visits: (data['visits'] as num?)?.toInt() ?? 0);
  }

  static Future<CheckinResult> checkIn(String code, Place at) async =>
      CheckinResult.fromJson(await ApiClient.post('/checkins', {'code': code, 'lat': at.lat, 'lng': at.lng}) as Map<String, dynamic>);

  static Future<void> feedback(String checkinId, bool asDescribed) =>
      ApiClient.post('/checkins/$checkinId/feedback', {'as_described': asDescribed});

  static Future<void> report(Listing listing, String reason) =>
      ApiClient.post('/listings/${listing.type}/${listing.id}/reports', {'reason': reason});
}
