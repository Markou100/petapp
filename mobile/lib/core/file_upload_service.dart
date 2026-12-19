import 'dart:io';
import 'package:http/http.dart' as http;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:path/path.dart' as path;

class FileUploadService {
  // Use 10.0.2.2 for Android emulator, localhost for iOS simulator
  static const String baseUrl = 'http://10.0.2.2:3000/api';
  static const _storage = FlutterSecureStorage();

  static Future<Map<String, dynamic>> uploadPetPhoto(String petId, File file) async {
    return _uploadFile('/pets/$petId', file, 'photo');
  }

  static Future<Map<String, dynamic>> uploadMedicalAttachment(
    String petId,
    String date,
    String description,
    File? file,
  ) async {
    final token = await _storage.read(key: 'token');
    final uri = Uri.parse('$baseUrl/medical/pets/$petId/history');
    final request = http.MultipartRequest('POST', uri);

    request.headers['Authorization'] = 'Bearer $token';
    request.fields['date'] = date;
    request.fields['description'] = description;

    if (file != null) {
      request.files.add(await http.MultipartFile.fromPath(
        'attachment',
        file.path,
        filename: path.basename(file.path),
      ));
    }

    final streamedResponse = await request.send();
    final response = await http.Response.fromStream(streamedResponse);

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return {'success': true};
    }
    throw Exception('Upload failed');
  }

  static Future<Map<String, dynamic>> uploadChatImage(String petId, File file) async {
    final token = await _storage.read(key: 'token');
    final uri = Uri.parse('$baseUrl/chat/pets/$petId/messages');
    final request = http.MultipartRequest('POST', uri);

    request.headers['Authorization'] = 'Bearer $token';
    request.files.add(await http.MultipartFile.fromPath(
      'image',
      file.path,
      filename: path.basename(file.path),
    ));

    final streamedResponse = await request.send();
    final response = await http.Response.fromStream(streamedResponse);

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return {'success': true};
    }
    throw Exception('Upload failed');
  }

  static Future<Map<String, dynamic>> _uploadFile(String endpoint, File file, String fieldName) async {
    final token = await _storage.read(key: 'token');
    final uri = Uri.parse('$baseUrl$endpoint');
    final request = http.MultipartRequest('PUT', uri);

    request.headers['Authorization'] = 'Bearer $token';
    request.files.add(await http.MultipartFile.fromPath(
      fieldName,
      file.path,
      filename: path.basename(file.path),
    ));

    final streamedResponse = await request.send();
    final response = await http.Response.fromStream(streamedResponse);

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return {'success': true};
    }
    throw Exception('Upload failed');
  }
}
