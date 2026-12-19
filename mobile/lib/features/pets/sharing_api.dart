import '../../core/api_client.dart';

class PetMember {
  final String userId;
  final String role;
  final String? name;

  /// Present only when the signed-in person is an owner of the pet.
  final String? email;

  const PetMember({required this.userId, required this.role, this.name, this.email});

  factory PetMember.fromJson(Map<String, dynamic> json) => PetMember(
        userId: json['user_id'],
        role: json['role'],
        name: json['name'],
        email: json['email'],
      );

  String get displayName {
    final n = name?.trim() ?? '';
    if (n.isNotEmpty) return n;
    return email ?? '—';
  }
}

class PetInvitation {
  final String id;
  final String role;

  /// Only present right after the invitation is created; the server never shows it again.
  final String? code;
  final DateTime? expiresAt;

  const PetInvitation({required this.id, required this.role, this.code, this.expiresAt});

  factory PetInvitation.fromJson(Map<String, dynamic> json) => PetInvitation(
        id: json['id'],
        role: json['role'],
        code: json['code'],
        expiresAt: json['expires_at'] is String ? DateTime.tryParse(json['expires_at']) : null,
      );
}

/// Shows an invitation code the way it is printed: `XXXX-XXXX-XXXX`, whatever was typed.
String formatInviteCode(String typed) {
  final clean = typed.toUpperCase().replaceAll(RegExp(r'[^A-Z0-9]'), '');
  final kept = clean.length > 12 ? clean.substring(0, 12) : clean;
  final groups = <String>[];
  for (var i = 0; i < kept.length; i += 4) {
    groups.add(kept.substring(i, i + 4 > kept.length ? kept.length : i + 4));
  }
  return groups.join('-');
}

/// The server calls for sharing a pet.
class SharingApi {
  static Future<List<PetMember>> members(String petId) async {
    final data = await ApiClient.get('/pets/$petId/members');
    return (data as List).map((e) => PetMember.fromJson(e as Map<String, dynamic>)).toList();
  }

  static Future<List<PetInvitation>> invitations(String petId) async {
    final data = await ApiClient.get('/pets/$petId/invitations');
    return (data as List).map((e) => PetInvitation.fromJson(e as Map<String, dynamic>)).toList();
  }

  static Future<PetInvitation> invite(String petId, String role) async {
    final data = await ApiClient.post('/pets/$petId/invitations', {'role': role});
    return PetInvitation.fromJson(data as Map<String, dynamic>);
  }

  static Future<void> revoke(String petId, String invitationId) =>
      ApiClient.delete('/pets/$petId/invitations/$invitationId');

  static Future<void> removeMember(String petId, String userId) => ApiClient.delete('/pets/$petId/members/$userId');

  static Future<void> setRole(String petId, String userId, String role) =>
      ApiClient.put('/pets/$petId/members/$userId', {'role': role});

  static Future<void> leave(String petId) => ApiClient.post('/pets/$petId/members/leave', {});

  /// Joins the pet an invitation code is for and returns that pet's id.
  static Future<String> join(String code) async {
    final data = await ApiClient.post('/invitations/accept', {'code': formatInviteCode(code)});
    return data['pet_id'] as String;
  }
}
