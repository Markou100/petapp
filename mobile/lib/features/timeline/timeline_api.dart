import 'dart:io';

import '../../core/api_client.dart';
import 'timeline_models.dart';

/// The server calls for a pet's timeline.
class TimelineApi {
  static Future<List<TimelineEntry>> list(String petId, {String? type}) async {
    final data = await ApiClient.get('/pets/$petId/timeline${type == null ? '' : '?type=$type'}');
    return (data as List).map((e) => TimelineEntry.fromJson(e as Map<String, dynamic>)).toList();
  }

  static Future<TimelineEntry> create(String petId, Map<String, dynamic> body) async {
    final data = await ApiClient.post('/pets/$petId/timeline', body);
    return TimelineEntry.fromJson(data as Map<String, dynamic>);
  }

  static Future<TimelineEntry> update(String entryId, Map<String, dynamic> body) async {
    final data = await ApiClient.put('/timeline/$entryId', body);
    return TimelineEntry.fromJson(data as Map<String, dynamic>);
  }

  static Future<void> delete(String entryId) => ApiClient.delete('/timeline/$entryId');

  static Future<TimelineEntry> attach(String entryId, File file) async {
    final data = await ApiClient.uploadFile('/timeline/$entryId/files', file, 'file');
    return TimelineEntry.fromJson(data);
  }

  static Future<void> detach(String entryId, String fileId) => ApiClient.delete('/timeline/$entryId/files/$fileId');
}
