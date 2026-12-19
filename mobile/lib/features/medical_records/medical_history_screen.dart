import 'dart:io';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:file_picker/file_picker.dart';
import '../../core/api_client.dart';
import '../../core/file_upload_service.dart';

class MedicalHistoryScreen extends StatefulWidget {
  final String petId;

  const MedicalHistoryScreen({super.key, required this.petId});

  @override
  State<MedicalHistoryScreen> createState() => _MedicalHistoryScreenState();
}

class _MedicalHistoryScreenState extends State<MedicalHistoryScreen> {
  List<Map<String, dynamic>> _entries = [];
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _isLoading = true);
    try {
      final data = await ApiClient.get('/medical/pets/${widget.petId}/history');
      setState(() => _entries = List<Map<String, dynamic>>.from(data));
    } finally {
      setState(() => _isLoading = false);
    }
  }

  Future<void> _add() async {
    final result = await Navigator.push<bool>(
      context,
      MaterialPageRoute(
        builder: (_) => AddMedicalEntryScreen(petId: widget.petId),
      ),
    );
    if (result == true) {
      _load();
    }
  }

  Future<void> _delete(String id) async {
    await ApiClient.delete('/medical/history/$id');
    _load();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Medical History')),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : _entries.isEmpty
              ? const Center(child: Text('No medical history recorded'))
              : ListView.builder(
                  itemCount: _entries.length,
                  itemBuilder: (context, index) {
                    final e = _entries[index];
                    final date = DateTime.parse(e['date']);
                    final hasAttachment = e['attachment_url'] != null;
                    return ListTile(
                      leading: hasAttachment
                          ? const Icon(Icons.attach_file, color: Colors.teal)
                          : null,
                      title: Text(e['description']),
                      subtitle: Text(DateFormat('MMM d, yyyy').format(date)),
                      trailing: IconButton(
                        icon: const Icon(Icons.delete),
                        onPressed: () => _delete(e['id']),
                      ),
                    );
                  },
                ),
      floatingActionButton: FloatingActionButton(
        onPressed: _add,
        child: const Icon(Icons.add),
      ),
    );
  }
}

class AddMedicalEntryScreen extends StatefulWidget {
  final String petId;

  const AddMedicalEntryScreen({super.key, required this.petId});

  @override
  State<AddMedicalEntryScreen> createState() => _AddMedicalEntryScreenState();
}

class _AddMedicalEntryScreenState extends State<AddMedicalEntryScreen> {
  final _descController = TextEditingController();
  DateTime _date = DateTime.now();
  File? _selectedFile;
  String? _fileName;
  bool _isLoading = false;

  Future<void> _pickFile() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['pdf', 'jpg', 'jpeg', 'png'],
    );

    if (result != null && result.files.single.path != null) {
      setState(() {
        _selectedFile = File(result.files.single.path!);
        _fileName = result.files.single.name;
      });
    }
  }

  Future<void> _save() async {
    if (_descController.text.isEmpty) return;

    setState(() => _isLoading = true);

    try {
      await FileUploadService.uploadMedicalAttachment(
        widget.petId,
        _date.toIso8601String().split('T')[0],
        _descController.text,
        _selectedFile,
      );
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.toString())),
      );
    } finally {
      setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Add Medical Entry')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TextField(
              controller: _descController,
              decoration: const InputDecoration(labelText: 'Description'),
              maxLines: 3,
            ),
            const SizedBox(height: 16),
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Date'),
              subtitle: Text(DateFormat('MMM d, yyyy').format(_date)),
              trailing: const Icon(Icons.calendar_today),
              onTap: () async {
                final date = await showDatePicker(
                  context: context,
                  initialDate: _date,
                  firstDate: DateTime(2000),
                  lastDate: DateTime.now(),
                );
                if (date != null) setState(() => _date = date);
              },
            ),
            const SizedBox(height: 16),
            OutlinedButton.icon(
              onPressed: _pickFile,
              icon: const Icon(Icons.attach_file),
              label: Text(_fileName ?? 'Attach file (PDF or image)'),
            ),
            if (_selectedFile != null) ...[
              const SizedBox(height: 8),
              TextButton(
                onPressed: () => setState(() {
                  _selectedFile = null;
                  _fileName = null;
                }),
                child: const Text('Remove attachment'),
              ),
            ],
            const Spacer(),
            FilledButton(
              onPressed: _isLoading ? null : _save,
              child: _isLoading
                  ? const SizedBox(
                      height: 20,
                      width: 20,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Text('Save'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  void dispose() {
    _descController.dispose();
    super.dispose();
  }
}
