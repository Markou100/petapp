import 'package:flutter/material.dart';
import '../../core/api_client.dart';

class AppointmentsScreen extends StatefulWidget {
  const AppointmentsScreen({super.key});

  @override
  State<AppointmentsScreen> createState() => _AppointmentsScreenState();
}

class _AppointmentsScreenState extends State<AppointmentsScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  List<Map<String, dynamic>> _appointments = [];
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    _loadAppointments();
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _loadAppointments() async {
    setState(() => _isLoading = true);
    try {
      final data = await ApiClient.get('/appointments');
      setState(() {
        _appointments = List<Map<String, dynamic>>.from(data);
      });
    } catch (e) {
      debugPrint('Error loading appointments: $e');
    } finally {
      setState(() => _isLoading = false);
    }
  }

  List<Map<String, dynamic>> _getUpcoming() {
    final now = DateTime.now();
    return _appointments.where((a) {
      final date = DateTime.parse(a['appointment_date']);
      final status = a['status'];
      return date.isAfter(now.subtract(const Duration(days: 1))) &&
          status != 'cancelled' &&
          status != 'completed';
    }).toList()
      ..sort((a, b) =>
          a['appointment_date'].compareTo(b['appointment_date']));
  }

  List<Map<String, dynamic>> _getPast() {
    final now = DateTime.now();
    return _appointments.where((a) {
      final date = DateTime.parse(a['appointment_date']);
      final status = a['status'];
      return date.isBefore(now) || status == 'completed' || status == 'cancelled';
    }).toList()
      ..sort((a, b) =>
          b['appointment_date'].compareTo(a['appointment_date']));
  }

  Future<void> _cancelAppointment(String id) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Cancel Appointment?'),
        content: const Text(
          'Are you sure you want to cancel this appointment? This action cannot be undone.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('No, Keep It'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(context, true),
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            child: const Text('Yes, Cancel'),
          ),
        ],
      ),
    );

    if (confirmed != true) return;

    try {
      await ApiClient.put('/appointments/$id/cancel', {
        'reason': 'Cancelled by pet owner',
      });
      _loadAppointments();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Appointment cancelled')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(e.toString().replaceFirst('Exception: ', '')),
            backgroundColor: Colors.red,
          ),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('My Appointments'),
        backgroundColor: const Color(0xFF2D6A4F),
        foregroundColor: Colors.white,
        bottom: TabBar(
          controller: _tabController,
          indicatorColor: Colors.white,
          labelColor: Colors.white,
          unselectedLabelColor: Colors.white70,
          tabs: const [
            Tab(text: 'Upcoming'),
            Tab(text: 'Past'),
          ],
        ),
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _loadAppointments,
              child: TabBarView(
                controller: _tabController,
                children: [
                  _buildAppointmentList(_getUpcoming(), isUpcoming: true),
                  _buildAppointmentList(_getPast(), isUpcoming: false),
                ],
              ),
            ),
    );
  }

  Widget _buildAppointmentList(
    List<Map<String, dynamic>> appointments, {
    required bool isUpcoming,
  }) {
    if (appointments.isEmpty) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(
              isUpcoming ? Icons.event_available : Icons.history,
              size: 64,
              color: Colors.grey[400],
            ),
            const SizedBox(height: 16),
            Text(
              isUpcoming ? 'No upcoming appointments' : 'No past appointments',
              style: TextStyle(
                fontSize: 18,
                color: Colors.grey[600],
              ),
            ),
            if (isUpcoming) ...[
              const SizedBox(height: 8),
              Text(
                'Book an appointment with a vet',
                style: TextStyle(color: Colors.grey[500]),
              ),
            ],
          ],
        ),
      );
    }

    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: appointments.length,
      itemBuilder: (context, index) {
        final apt = appointments[index];
        return _AppointmentCard(
          appointment: apt,
          isUpcoming: isUpcoming,
          onCancel: isUpcoming && apt['status'] != 'cancelled'
              ? () => _cancelAppointment(apt['id'])
              : null,
          onTap: () => _showAppointmentDetails(apt),
        );
      },
    );
  }

  void _showAppointmentDetails(Map<String, dynamic> apt) {
    final status = apt['status'] ?? 'pending';

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (context) => DraggableScrollableSheet(
        initialChildSize: 0.6,
        minChildSize: 0.4,
        maxChildSize: 0.9,
        expand: false,
        builder: (context, scrollController) => ListView(
          controller: scrollController,
          padding: const EdgeInsets.all(20),
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: Colors.grey.shade300,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            const SizedBox(height: 20),

            // Status badge
            Center(
              child: _StatusBadge(status: status),
            ),
            const SizedBox(height: 20),

            // Pet info
            Row(
              children: [
                CircleAvatar(
                  radius: 30,
                  backgroundColor: const Color(0xFF2D6A4F).withOpacity(0.1),
                  child: const Icon(Icons.pets, color: Color(0xFF2D6A4F)),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        apt['pet_name'] ?? 'Pet',
                        style: const TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      Text(
                        'with ${apt['vet_name'] ?? 'Vet'}',
                        style: TextStyle(color: Colors.grey[600]),
                      ),
                    ],
                  ),
                ),
              ],
            ),

            const SizedBox(height: 24),
            const Divider(),
            const SizedBox(height: 16),

            // Details
            _DetailRow(
              icon: Icons.calendar_today,
              label: 'Date',
              value: _formatDate(apt['appointment_date']),
            ),
            _DetailRow(
              icon: Icons.access_time,
              label: 'Time',
              value: '${apt['start_time']?.substring(0, 5)} - ${apt['end_time']?.substring(0, 5)}',
            ),
            if (apt['clinic_name'] != null)
              _DetailRow(
                icon: Icons.local_hospital,
                label: 'Clinic',
                value: apt['clinic_name'],
              ),
            if (apt['notes'] != null && apt['notes'].toString().isNotEmpty)
              _DetailRow(
                icon: Icons.notes,
                label: 'Notes',
                value: apt['notes'],
              ),

            if (status == 'cancelled' && apt['cancellation_reason'] != null)
              _DetailRow(
                icon: Icons.info_outline,
                label: 'Cancellation Reason',
                value: apt['cancellation_reason'],
              ),

            const SizedBox(height: 24),

            if (status != 'cancelled' && status != 'completed') ...[
              OutlinedButton(
                onPressed: () {
                  Navigator.pop(context);
                  _cancelAppointment(apt['id']);
                },
                style: OutlinedButton.styleFrom(
                  foregroundColor: Colors.red,
                  side: const BorderSide(color: Colors.red),
                  padding: const EdgeInsets.symmetric(vertical: 14),
                ),
                child: const Text('Cancel Appointment'),
              ),
            ],
          ],
        ),
      ),
    );
  }

  String _formatDate(String? dateStr) {
    if (dateStr == null) return '-';
    final date = DateTime.parse(dateStr);
    final months = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ];
    final weekdays = [
      'Sunday', 'Monday', 'Tuesday', 'Wednesday',
      'Thursday', 'Friday', 'Saturday',
    ];
    return '${weekdays[date.weekday % 7]}, ${months[date.month - 1]} ${date.day}, ${date.year}';
  }
}

class _AppointmentCard extends StatelessWidget {
  final Map<String, dynamic> appointment;
  final bool isUpcoming;
  final VoidCallback? onCancel;
  final VoidCallback onTap;

  const _AppointmentCard({
    required this.appointment,
    required this.isUpcoming,
    this.onCancel,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final status = appointment['status'] ?? 'pending';
    final date = DateTime.parse(appointment['appointment_date']);
    final months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              // Date box
              Container(
                width: 60,
                padding: const EdgeInsets.symmetric(vertical: 12),
                decoration: BoxDecoration(
                  color: status == 'cancelled'
                      ? Colors.grey.shade200
                      : const Color(0xFF2D6A4F).withOpacity(0.1),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Column(
                  children: [
                    Text(
                      months[date.month - 1],
                      style: TextStyle(
                        fontSize: 12,
                        color: status == 'cancelled'
                            ? Colors.grey
                            : const Color(0xFF2D6A4F),
                      ),
                    ),
                    Text(
                      date.day.toString(),
                      style: TextStyle(
                        fontSize: 24,
                        fontWeight: FontWeight.bold,
                        color: status == 'cancelled'
                            ? Colors.grey
                            : const Color(0xFF2D6A4F),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 16),

              // Info
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            appointment['pet_name'] ?? 'Pet',
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.bold,
                              decoration: status == 'cancelled'
                                  ? TextDecoration.lineThrough
                                  : null,
                            ),
                          ),
                        ),
                        _StatusBadge(status: status, small: true),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'with ${appointment['vet_name'] ?? 'Vet'}',
                      style: TextStyle(color: Colors.grey[600]),
                    ),
                    const SizedBox(height: 4),
                    Row(
                      children: [
                        Icon(Icons.access_time, size: 14, color: Colors.grey[400]),
                        const SizedBox(width: 4),
                        Text(
                          '${appointment['start_time']?.substring(0, 5)}',
                          style: TextStyle(fontSize: 13, color: Colors.grey[600]),
                        ),
                      ],
                    ),
                  ],
                ),
              ),

              if (onCancel != null)
                IconButton(
                  icon: const Icon(Icons.close, color: Colors.red),
                  onPressed: onCancel,
                  tooltip: 'Cancel',
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _StatusBadge extends StatelessWidget {
  final String status;
  final bool small;

  const _StatusBadge({required this.status, this.small = false});

  @override
  Widget build(BuildContext context) {
    final color = switch (status) {
      'confirmed' => Colors.green,
      'completed' => Colors.blue,
      'cancelled' => Colors.red,
      _ => Colors.orange,
    };

    final label = switch (status) {
      'pending' => 'Pending',
      'confirmed' => 'Confirmed',
      'completed' => 'Completed',
      'cancelled' => 'Cancelled',
      _ => status,
    };

    return Container(
      padding: EdgeInsets.symmetric(
        horizontal: small ? 8 : 12,
        vertical: small ? 4 : 6,
      ),
      decoration: BoxDecoration(
        color: color.withOpacity(0.1),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: small ? 11 : 13,
          fontWeight: FontWeight.bold,
          color: color,
        ),
      ),
    );
  }
}

class _DetailRow extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;

  const _DetailRow({
    required this.icon,
    required this.label,
    required this.value,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(
        children: [
          Icon(icon, size: 20, color: Colors.grey),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  style: TextStyle(fontSize: 12, color: Colors.grey[600]),
                ),
                Text(value, style: const TextStyle(fontSize: 15)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
