import '../../core/api_client.dart';
import '../../core/location.dart';

DateTime? _date(dynamic value) => value is String ? DateTime.tryParse(value) : null;

class Sighting {
  final String id;
  final String source;
  final String? message;
  final String? contact;
  final double? lat;
  final double? lng;
  final DateTime? createdAt;

  const Sighting({required this.id, required this.source, this.message, this.contact, this.lat, this.lng, this.createdAt});

  factory Sighting.fromJson(Map<String, dynamic> json) => Sighting(
        id: json['id'],
        source: json['source'] ?? 'link',
        message: json['message'],
        contact: json['contact'],
        lat: (json['lat'] as num?)?.toDouble(),
        lng: (json['lng'] as num?)?.toDouble(),
        createdAt: _date(json['created_at']),
      );

  bool get hasPlace => lat != null && lng != null;
}

/// The open report of a missing pet, as its members see it.
class LostReport {
  final String id;
  final String url;
  final String posterUrl;
  final DateTime? lastSeenAt;
  final String? description;
  final List<Sighting> sightings;
  final double? lat;
  final double? lng;

  const LostReport({required this.id, required this.url, required this.posterUrl, this.lastSeenAt, this.description, this.sightings = const [], this.lat, this.lng});

  factory LostReport.fromJson(Map<String, dynamic> json) => LostReport(
        id: json['id'],
        url: json['url'] ?? '',
        posterUrl: json['poster_url'] ?? '',
        lastSeenAt: _date(json['last_seen_at']),
        description: json['description'],
        lat: (json['lat'] as num?)?.toDouble(),
        lng: (json['lng'] as num?)?.toDouble(),
        sightings: ((json['sightings'] as List?) ?? const []).map((s) => Sighting.fromJson(s as Map<String, dynamic>)).toList(),
      );
}

/// Someone else's missing pet, near a person who agreed to help.
class NearbyLost {
  final String id;
  final String petName;
  final double distanceKm;
  final String url;
  final String? description;
  final DateTime? lastSeenAt;

  const NearbyLost({required this.id, required this.petName, required this.distanceKm, required this.url, this.description, this.lastSeenAt});

  factory NearbyLost.fromJson(Map<String, dynamic> json) => NearbyLost(
        id: json['id'],
        petName: json['pet_name'] ?? '',
        distanceKm: (json['distance_km'] as num?)?.toDouble() ?? 0,
        url: json['url'] ?? '',
        description: json['description'],
        lastSeenAt: _date(json['last_seen_at']),
      );
}

class LostApi {
  static Future<LostReport?> report(String petId) async {
    final data = await ApiClient.get('/pets/$petId/lost');
    return data is Map<String, dynamic> ? LostReport.fromJson(data) : null;
  }

  static Future<void> markLost(String petId, {required DateTime lastSeenAt, required Place at, String? description}) =>
      ApiClient.post('/pets/$petId/lost', {
        'last_seen_at': lastSeenAt.toUtc().toIso8601String(),
        'lat': at.lat,
        'lng': at.lng,
        if (description != null && description.isNotEmpty) 'description': description,
      });

  static Future<void> markFound(String petId) => ApiClient.post('/pets/$petId/lost/found', {});

  static Future<bool> helpEnabled() async => (await ApiClient.get('/users/me/help') as Map<String, dynamic>)['enabled'] == true;

  static Future<bool> setHelp(bool enabled, {Place? at}) async {
    final data = await ApiClient.put('/users/me/help', {
      'enabled': enabled,
      if (at != null) 'lat': at.lat,
      if (at != null) 'lng': at.lng,
    }) as Map<String, dynamic>;
    return data['enabled'] == true;
  }

  static Future<List<NearbyLost>> nearby() async {
    final data = await ApiClient.get('/lost/nearby') as List;
    return data.map((n) => NearbyLost.fromJson(n as Map<String, dynamic>)).toList();
  }

  static Future<void> sendSighting(String reportId, {String? message, Place? at}) => ApiClient.post('/lost/$reportId/sightings', {
        if (message != null && message.isNotEmpty) 'message': message,
        if (at != null) 'lat': at.lat,
        if (at != null) 'lng': at.lng,
      });
}
