import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../../core/api_client.dart';

class VaccinationsScreen extends StatefulWidget {
  final String petId;

  const VaccinationsScreen({super.key, required this.petId});

  @override
  State<VaccinationsScreen> createState() => _VaccinationsScreenState();
}

class _VaccinationsScreenState extends State<VaccinationsScreen> {
  List<Map<String, dynamic>> _vaccinations = [];
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _isLoading = true);
    try {
      final data = await ApiClient.get('/medical/pets/${widget.petId}/vaccinations');
      setState(() => _vaccinations = List<Map<String, dynamic>>.from(data));
    } finally {
      setState(() => _isLoading = false);
    }
  }

  Future<void> _add() async {
    final result = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (_) => _VaccinationDialog(),
    );
    if (result != null) {
      await ApiClient.post('/medical/pets/${widget.petId}/vaccinations', result);
      _load();
    }
  }

  Future<void> _delete(String id) async {
    await ApiClient.delete('/medical/vaccinations/$id');
    _load();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Vaccinations')),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : _vaccinations.isEmpty
              ? const Center(child: Text('No vaccinations recorded'))
              : ListView.builder(
                  itemCount: _vaccinations.length,
                  itemBuilder: (context, index) {
                    final v = _vaccinations[index];
                    final dateAdmin = DateTime.parse(v['date_administered']);
                    final nextDue = v['next_due_date'] != null ? DateTime.parse(v['next_due_date']) : null;
                    return ListTile(
                      title: Text(v['vaccine_name']),
                      subtitle: Text(
                        'Given: ${DateFormat('MMM d, yyyy').format(dateAdmin)}'
                        '${nextDue != null ? '\nNext: ${DateFormat('MMM d, yyyy').format(nextDue)}' : ''}',
                      ),
                      trailing: IconButton(
                        icon: const Icon(Icons.delete),
                        onPressed: () => _delete(v['id']),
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

class _VaccinationDialog extends StatefulWidget {
  @override
  State<_VaccinationDialog> createState() => _VaccinationDialogState();
}

class _VaccinationDialogState extends State<_VaccinationDialog> {
  final _nameController = TextEditingController();
  DateTime _dateAdministered = DateTime.now();
  DateTime? _nextDueDate;

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Add Vaccination'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          TextField(
            controller: _nameController,
            decoration: const InputDecoration(labelText: 'Vaccine Name'),
          ),
          const SizedBox(height: 16),
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Date Administered'),
            subtitle: Text(DateFormat('MMM d, yyyy').format(_dateAdministered)),
            onTap: () async {
              final date = await showDatePicker(
                context: context,
                initialDate: _dateAdministered,
                firstDate: DateTime(2000),
                lastDate: DateTime.now(),
              );
              if (date != null) setState(() => _dateAdministered = date);
            },
          ),
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Next Due Date (optional)'),
            subtitle: Text(_nextDueDate != null
                ? DateFormat('MMM d, yyyy').format(_nextDueDate!)
                : 'Not set'),
            onTap: () async {
              final date = await showDatePicker(
                context: context,
                initialDate: _nextDueDate ?? DateTime.now().add(const Duration(days: 365)),
                firstDate: DateTime.now(),
                lastDate: DateTime(2100),
              );
              if (date != null) setState(() => _nextDueDate = date);
            },
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        TextButton(
          onPressed: () {
            if (_nameController.text.isEmpty) return;
            Navigator.pop(context, {
              'vaccine_name': _nameController.text,
              'date_administered': _dateAdministered.toIso8601String().split('T')[0],
              'next_due_date': _nextDueDate?.toIso8601String().split('T')[0],
            });
          },
          child: const Text('Add'),
        ),
      ],
    );
  }
}
