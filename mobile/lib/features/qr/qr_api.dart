import '../../core/api_client.dart';

DateTime? _date(dynamic value) => value is String ? DateTime.tryParse(value) : null;

/// A temporary link that shows a vet the pet's record.
class VetCode {
  final String id;
  final String status;

  /// Present only while the code works.
  final String? url;
  final DateTime? expiresAt;
  final int openCount;
  final DateTime? firstOpenedAt;
  final DateTime? lastOpenedAt;

  const VetCode({
    required this.id,
    required this.status,
    this.url,
    this.expiresAt,
    this.openCount = 0,
    this.firstOpenedAt,
    this.lastOpenedAt,
  });

  factory VetCode.fromJson(Map<String, dynamic> json) => VetCode(
        id: json['id'],
        status: json['status'] ?? 'active',
        url: json['url'],
        expiresAt: _date(json['expires_at']),
        openCount: (json['open_count'] as num?)?.toInt() ?? 0,
        firstOpenedAt: _date(json['first_opened_at']),
        lastOpenedAt: _date(json['last_opened_at']),
      );

  /// Works right now: the server said so, it has a link, and its time has not passed.
  bool get isActive =>
      status == 'active' && url != null && (expiresAt == null || expiresAt!.isAfter(DateTime.now()));
}

class CollarCode {
  final String code;
  final String url;
  final String? phone;

  const CollarCode({required this.code, required this.url, this.phone});

  factory CollarCode.fromJson(Map<String, dynamic> json) =>
      CollarCode(code: json['code'], url: json['url'], phone: json['phone']);
}

class FoundReport {
  final String id;
  final String? message;
  final String? contact;
  final double? lat;
  final double? lng;
  final DateTime? createdAt;

  const FoundReport({required this.id, this.message, this.contact, this.lat, this.lng, this.createdAt});

  factory FoundReport.fromJson(Map<String, dynamic> json) => FoundReport(
        id: json['id'],
        message: json['message'],
        contact: json['contact'],
        lat: (json['lat'] as num?)?.toDouble(),
        lng: (json['lng'] as num?)?.toDouble(),
        createdAt: _date(json['created_at']),
      );
}

class QrApi {
  static Future<List<VetCode>> vetCodes(String petId) async {
    final data = await ApiClient.get('/pets/$petId/vet-codes') as List;
    return data.map((c) => VetCode.fromJson(c as Map<String, dynamic>)).toList();
  }

  static Future<void> createVetCode(String petId) => ApiClient.post('/pets/$petId/vet-codes', {});

  static Future<void> cancelVetCode(String id) => ApiClient.delete('/vet-codes/$id');

  static Future<CollarCode> collarCode(String petId) async =>
      CollarCode.fromJson(await ApiClient.get('/pets/$petId/collar-code') as Map<String, dynamic>);

  static Future<CollarCode> replaceCollarCode(String petId) async =>
      CollarCode.fromJson(await ApiClient.post('/pets/$petId/collar-code/replace', {}) as Map<String, dynamic>);

  static Future<CollarCode> setCollarPhone(String petId, String? phone) async =>
      CollarCode.fromJson(await ApiClient.put('/pets/$petId/collar-code/phone', {'phone': phone}) as Map<String, dynamic>);

  static Future<List<FoundReport>> foundReports(String petId) async {
    final data = await ApiClient.get('/pets/$petId/found-reports') as List;
    return data.map((r) => FoundReport.fromJson(r as Map<String, dynamic>)).toList();
  }
}
