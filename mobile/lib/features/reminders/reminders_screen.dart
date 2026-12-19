import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../../core/api_client.dart';
import '../../core/notification_service.dart';

class RemindersScreen extends StatefulWidget {
  final String? petId;

  const RemindersScreen({super.key, this.petId});

  @override
  State<RemindersScreen> createState() => _RemindersScreenState();
}

class _RemindersScreenState extends State<RemindersScreen> {
  List<Map<String, dynamic>> _reminders = [];
  List<Map<String, dynamic>> _dueVaccinations = [];
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    NotificationService.requestPermissions();
    _load();
  }

  Future<void> _load() async {
    setState(() => _isLoading = true);
    try {
      final reminders = await ApiClient.get('/reminders');
      final dueVacc = await ApiClient.get('/reminders/due-vaccinations');
      setState(() {
        _reminders = List<Map<String, dynamic>>.from(reminders);
        _dueVaccinations = List<Map<String, dynamic>>.from(dueVacc);
      });
      _scheduleNotifications();
    } finally {
      setState(() => _isLoading = false);
    }
  }

  Future<void> _scheduleNotifications() async {
    await NotificationService.cancelAllReminders();

    for (var i = 0; i < _reminders.length; i++) {
      final r = _reminders[i];
      final date = DateTime.parse(r['date']);
      if (date.isAfter(DateTime.now())) {
        await NotificationService.scheduleReminder(
          id: i,
          title: 'Reminder: ${r['title']}',
          body: r['pet_name'] != null ? 'For ${r['pet_name']}' : 'Pet reminder',
          scheduledDate: DateTime(date.year, date.month, date.day, 9, 0),
        );
      }
    }

    for (var i = 0; i < _dueVaccinations.length; i++) {
      final v = _dueVaccinations[i];
      final date = DateTime.parse(v['next_due_date']);
      if (date.isAfter(DateTime.now())) {
        await NotificationService.scheduleReminder(
          id: 1000 + i,
          title: 'Vaccination Due: ${v['vaccine_name']}',
          body: '${v['pet_name']} needs vaccination',
          scheduledDate: DateTime(date.year, date.month, date.day, 9, 0),
        );
      }
    }
  }

  Future<void> _add() async {
    final result = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (_) => _ReminderDialog(petId: widget.petId),
    );
    if (result != null) {
      await ApiClient.post('/reminders', result);
      _load();
    }
  }

  Future<void> _delete(String id) async {
    await ApiClient.delete('/reminders/$id');
    _load();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Reminders')),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              children: [
                if (_dueVaccinations.isNotEmpty) ...[
                  const Padding(
                    padding: EdgeInsets.all(16),
                    child: Text('Upcoming Vaccinations', style: TextStyle(fontWeight: FontWeight.bold)),
                  ),
                  ..._dueVaccinations.map((v) {
                    final nextDue = DateTime.parse(v['next_due_date']);
                    return ListTile(
                      leading: const Icon(Icons.vaccines, color: Colors.orange),
                      title: Text('${v['pet_name']}: ${v['vaccine_name']}'),
                      subtitle: Text('Due: ${DateFormat('MMM d, yyyy').format(nextDue)}'),
                    );
                  }),
                  const Divider(),
                ],
                const Padding(
                  padding: EdgeInsets.all(16),
                  child: Text('Manual Reminders', style: TextStyle(fontWeight: FontWeight.bold)),
                ),
                if (_reminders.isEmpty)
                  const Center(child: Padding(
                    padding: EdgeInsets.all(16),
                    child: Text('No reminders'),
                  ))
                else
                  ..._reminders.map((r) {
                    final date = DateTime.parse(r['date']);
                    return ListTile(
                      title: Text(r['title']),
                      subtitle: Text(
                        '${DateFormat('MMM d, yyyy').format(date)}'
                        '${r['pet_name'] != null ? ' - ${r['pet_name']}' : ''}',
                      ),
                      trailing: IconButton(
                        icon: const Icon(Icons.delete),
                        onPressed: () => _delete(r['id']),
                      ),
                    );
                  }),
              ],
            ),
      floatingActionButton: FloatingActionButton(
        onPressed: _add,
        child: const Icon(Icons.add),
      ),
    );
  }
}

class _ReminderDialog extends StatefulWidget {
  final String? petId;

  const _ReminderDialog({this.petId});

  @override
  State<_ReminderDialog> createState() => _ReminderDialogState();
}

class _ReminderDialogState extends State<_ReminderDialog> {
  final _titleController = TextEditingController();
  DateTime _date = DateTime.now().add(const Duration(days: 1));

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Add Reminder'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          TextField(
            controller: _titleController,
            decoration: const InputDecoration(labelText: 'Title'),
          ),
          const SizedBox(height: 16),
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Date'),
            subtitle: Text(DateFormat('MMM d, yyyy').format(_date)),
            onTap: () async {
              final date = await showDatePicker(
                context: context,
                initialDate: _date,
                firstDate: DateTime.now(),
                lastDate: DateTime(2100),
              );
              if (date != null) setState(() => _date = date);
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
            if (_titleController.text.isEmpty) return;
            Navigator.pop(context, {
              'title': _titleController.text,
              'date': _date.toIso8601String().split('T')[0],
              'pet_id': widget.petId,
            });
          },
          child: const Text('Add'),
        ),
      ],
    );
  }
}
