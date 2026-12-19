import 'package:flutter/material.dart';
import '../../core/api_client.dart';

class AvailabilityScreen extends StatefulWidget {
  const AvailabilityScreen({super.key});

  @override
  State<AvailabilityScreen> createState() => _AvailabilityScreenState();
}

class _AvailabilityScreenState extends State<AvailabilityScreen> {
  List<Map<String, dynamic>> _availability = [];
  bool _isLoading = true;

  static const _days = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];

  @override
  void initState() {
    super.initState();
    _loadAvailability();
  }

  Future<void> _loadAvailability() async {
    setState(() => _isLoading = true);
    try {
      final user = await ApiClient.get('/users/me');
      final data = await ApiClient.get('/vets/${user['id']}/availability');
      setState(() {
        _availability = List<Map<String, dynamic>>.from(data);
      });
    } catch (e) {
      debugPrint('Error loading availability: $e');
    } finally {
      setState(() => _isLoading = false);
    }
  }

  Future<void> _addSlot(int dayOfWeek, TimeOfDay startTime, TimeOfDay endTime) async {
    try {
      await ApiClient.post('/vets/availability', {
        'day_of_week': dayOfWeek,
        'start_time': '${startTime.hour.toString().padLeft(2, '0')}:${startTime.minute.toString().padLeft(2, '0')}',
        'end_time': '${endTime.hour.toString().padLeft(2, '0')}:${endTime.minute.toString().padLeft(2, '0')}',
      });
      _loadAvailability();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Availability added')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e'), backgroundColor: Colors.red),
        );
      }
    }
  }

  Future<void> _deleteSlot(String id) async {
    try {
      await ApiClient.delete('/vets/availability/$id');
      _loadAvailability();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e'), backgroundColor: Colors.red),
        );
      }
    }
  }

  void _showAddSlotDialog() {
    int selectedDay = 1; // Monday
    TimeOfDay startTime = const TimeOfDay(hour: 9, minute: 0);
    TimeOfDay endTime = const TimeOfDay(hour: 17, minute: 0);

    showDialog(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Add Availability'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<int>(
                value: selectedDay,
                decoration: const InputDecoration(
                  labelText: 'Day',
                  border: OutlineInputBorder(),
                ),
                items: List.generate(7, (i) => DropdownMenuItem(
                  value: i,
                  child: Text(_days[i]),
                )),
                onChanged: (v) => setDialogState(() => selectedDay = v!),
              ),
              const SizedBox(height: 16),
              Row(
                children: [
                  Expanded(
                    child: InkWell(
                      onTap: () async {
                        final time = await showTimePicker(
                          context: context,
                          initialTime: startTime,
                        );
                        if (time != null) {
                          setDialogState(() => startTime = time);
                        }
                      },
                      child: InputDecorator(
                        decoration: const InputDecoration(
                          labelText: 'Start',
                          border: OutlineInputBorder(),
                        ),
                        child: Text(startTime.format(context)),
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: InkWell(
                      onTap: () async {
                        final time = await showTimePicker(
                          context: context,
                          initialTime: endTime,
                        );
                        if (time != null) {
                          setDialogState(() => endTime = time);
                        }
                      },
                      child: InputDecorator(
                        decoration: const InputDecoration(
                          labelText: 'End',
                          border: OutlineInputBorder(),
                        ),
                        child: Text(endTime.format(context)),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: () {
                Navigator.pop(context);
                _addSlot(selectedDay, startTime, endTime);
              },
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF2D6A4F),
              ),
              child: const Text('Add'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    // Group availability by day
    final byDay = <int, List<Map<String, dynamic>>>{};
    for (final slot in _availability) {
      final day = slot['day_of_week'] as int;
      byDay.putIfAbsent(day, () => []).add(slot);
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Manage Availability'),
        backgroundColor: const Color(0xFF2D6A4F),
        foregroundColor: Colors.white,
      ),
      floatingActionButton: FloatingActionButton(
        onPressed: _showAddSlotDialog,
        backgroundColor: const Color(0xFF2D6A4F),
        child: const Icon(Icons.add),
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _loadAvailability,
              child: ListView.builder(
                padding: const EdgeInsets.all(16),
                itemCount: 7,
                itemBuilder: (context, index) {
                  final slots = byDay[index] ?? [];
                  return Card(
                    margin: const EdgeInsets.only(bottom: 12),
                    child: ExpansionTile(
                      leading: CircleAvatar(
                        backgroundColor: slots.isNotEmpty
                            ? const Color(0xFF2D6A4F)
                            : Colors.grey.shade300,
                        child: Text(
                          _days[index][0],
                          style: TextStyle(
                            color: slots.isNotEmpty ? Colors.white : Colors.grey,
                          ),
                        ),
                      ),
                      title: Text(_days[index]),
                      subtitle: Text(
                        slots.isEmpty
                            ? 'Not available'
                            : '${slots.length} time slot${slots.length > 1 ? 's' : ''}',
                        style: TextStyle(
                          color: slots.isEmpty ? Colors.grey : Colors.green,
                        ),
                      ),
                      children: [
                        if (slots.isEmpty)
                          const Padding(
                            padding: EdgeInsets.all(16),
                            child: Text(
                              'No availability set for this day',
                              style: TextStyle(color: Colors.grey),
                            ),
                          )
                        else
                          ...slots.map((slot) => ListTile(
                                leading: const Icon(Icons.access_time),
                                title: Text(
                                  '${slot['start_time']} - ${slot['end_time']}',
                                ),
                                trailing: IconButton(
                                  icon: const Icon(Icons.delete, color: Colors.red),
                                  onPressed: () => _deleteSlot(slot['id']),
                                ),
                              )),
                      ],
                    ),
                  );
                },
              ),
            ),
    );
  }
}
