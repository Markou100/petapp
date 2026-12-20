import '../../core/api_client.dart';
import 'reminder_models.dart';

/// The server calls for reminders.
class RemindersApi {
  static Future<List<Reminder>> list({String? petId}) async {
    final data = await ApiClient.get('/reminders${petId == null ? '' : '?pet_id=$petId'}');
    return (data as List).map((e) => Reminder.fromJson(e as Map<String, dynamic>)).toList();
  }

  static Future<void> create(String petId, Map<String, dynamic> body) => ApiClient.post('/pets/$petId/reminders', body);

  static Future<void> update(String id, Map<String, dynamic> body) => ApiClient.put('/reminders/$id', body);

  static Future<void> delete(String id) => ApiClient.delete('/reminders/$id');

  /// Marks the occurrence due on [dueOn] done. Returns false when someone had
  /// already done it, which is not an error: the list just needs refreshing.
  static Future<bool> done(String id, String dueOn) async {
    try {
      await ApiClient.post('/reminders/$id/done', {'due_on': dueOn});
      return true;
    } on ApiException catch (e) {
      if (e.code == 'already_done') return false;
      rethrow;
    }
  }
}
