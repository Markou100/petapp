import 'package:http/http.dart' as http;

import '../../core/api_client.dart';
import '../../core/config.dart';
import '../../core/location.dart';

typedef PickedPhoto = ({List<int> bytes, String name});

/// A pet someone found that nobody has reported missing.
class FoundPost {
  final String id;
  final String? description;
  final String? contact;
  final String? species;
  final String? photoUrl;
  final int? distanceKm;
  final bool mine;
  final DateTime? createdAt;

  const FoundPost({required this.id, this.description, this.contact, this.species, this.photoUrl, this.distanceKm, this.mine = false, this.createdAt});

  factory FoundPost.fromJson(Map<String, dynamic> json) => FoundPost(
        id: json['id'],
        description: json['description'],
        contact: json['contact'],
        species: json['species'],
        photoUrl: json['photo_url'],
        distanceKm: (json['distance_km'] as num?)?.round(),
        mine: json['mine'] == true,
        createdAt: json['created_at'] is String ? DateTime.tryParse(json['created_at']) : null,
      );
}

class FoundPostsApi {
  static Future<List<FoundPost>> near(Place at) async {
    final data = await ApiClient.get('/found-posts?lat=${at.lat}&lng=${at.lng}') as List;
    return data.map((p) => FoundPost.fromJson(p as Map<String, dynamic>)).toList();
  }

  /// The person's own open posts, wherever they are now.
  static Future<List<FoundPost>> mine() async {
    final data = await ApiClient.get('/found-posts/mine') as List;
    return data.map((p) => FoundPost.fromJson(p as Map<String, dynamic>)).toList();
  }

  static Future<void> report(String id, String reason) => ApiClient.post('/found-posts/$id/report', {'reason': reason});

  static Future<void> close(String id) => ApiClient.post('/found-posts/$id/close', {});

  /// Posts a found pet: its photo, where the phone is, and what the finder wrote.
  static Future<void> create({required PickedPhoto photo, required Place at, String? description, String? contact}) async {
    final request = http.MultipartRequest('POST', Uri.parse('$apiBaseUrl/found-posts'));
    final token = await ApiClient.getToken();
    if (token != null) request.headers['Authorization'] = 'Bearer $token';
    request.fields['lat'] = '${at.lat}';
    request.fields['lng'] = '${at.lng}';
    if (description != null && description.isNotEmpty) request.fields['description'] = description;
    if (contact != null && contact.isNotEmpty) request.fields['contact'] = contact;
    request.files.add(http.MultipartFile.fromBytes('photo', photo.bytes, filename: photo.name));
    final response = await http.Response.fromStream(await ApiClient.httpClient.send(request));
    ApiClient.handleResponse(response);
  }
}
