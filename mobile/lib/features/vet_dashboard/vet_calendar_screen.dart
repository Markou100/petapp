import 'package:flutter/material.dart';
import '../../core/api_client.dart';

class VetCalendarScreen extends StatefulWidget {
  const VetCalendarScreen({super.key});

  @override
  State<VetCalendarScreen> createState() => _VetCalendarScreenState();
}

class _VetCalendarScreenState extends State<VetCalendarScreen> {
  DateTime _selectedDate = DateTime.now();
  DateTime _focusedMonth = DateTime.now();
  List<Map<String, dynamic>> _appointments = [];
  bool _isLoading = true;
  bool _isMonthView = false; // Toggle between week and month view

  @override
  void initState() {
    super.initState();
    _loadAppointments();
  }

  Future<void> _loadAppointments() async {
    setState(() => _isLoading = true);
    try {
      String startDate, endDate;

      if (_isMonthView) {
        // Get appointments for the entire month
        final firstDay = DateTime(_focusedMonth.year, _focusedMonth.month, 1);
        final lastDay = DateTime(_focusedMonth.year, _focusedMonth.month + 1, 0);
        startDate = firstDay.toIso8601String().split('T')[0];
        endDate = lastDay.toIso8601String().split('T')[0];
      } else {
        // Get appointments for the selected week
        final startOfWeek = _selectedDate.subtract(
          Duration(days: _selectedDate.weekday % 7),
        );
        final endOfWeek = startOfWeek.add(const Duration(days: 6));
        startDate = startOfWeek.toIso8601String().split('T')[0];
        endDate = endOfWeek.toIso8601String().split('T')[0];
      }

      final user = await ApiClient.get('/users/me');
      final data = await ApiClient.get(
        '/appointments/vet/${user['id']}/calendar?start_date=$startDate&end_date=$endDate',
      );

      setState(() {
        _appointments = List<Map<String, dynamic>>.from(data);
      });
    } catch (e) {
      debugPrint('Error loading calendar: $e');
    } finally {
      setState(() => _isLoading = false);
    }
  }

  List<Map<String, dynamic>> _getAppointmentsForDay(DateTime day) {
    final dateStr = '${day.year}-${day.month.toString().padLeft(2, '0')}-${day.day.toString().padLeft(2, '0')}';
    return _appointments.where((a) {
      final aptDate = a['appointment_date']?.toString().split('T')[0];
      return aptDate == dateStr;
    }).toList();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Calendar'),
        backgroundColor: const Color(0xFF2D6A4F),
        foregroundColor: Colors.white,
        automaticallyImplyLeading: false,
        actions: [
          // View toggle
          IconButton(
            icon: Icon(_isMonthView ? Icons.view_week : Icons.calendar_month),
            tooltip: _isMonthView ? 'Week View' : 'Month View',
            onPressed: () {
              setState(() {
                _isMonthView = !_isMonthView;
                if (_isMonthView) {
                  _focusedMonth = DateTime(_selectedDate.year, _selectedDate.month, 1);
                }
              });
              _loadAppointments();
            },
          ),
          IconButton(
            icon: const Icon(Icons.today),
            tooltip: 'Today',
            onPressed: () {
              setState(() {
                _selectedDate = DateTime.now();
                _focusedMonth = DateTime.now();
              });
              _loadAppointments();
            },
          ),
        ],
      ),
      body: Column(
        children: [
          // Navigation header
          _buildNavigationHeader(),

          // Calendar view
          if (_isMonthView) _buildMonthView() else _buildWeekDaysRow(),

          // Appointments list for selected day
          Expanded(
            child: _isLoading
                ? const Center(child: CircularProgressIndicator())
                : RefreshIndicator(
                    onRefresh: _loadAppointments,
                    child: _buildDayView(),
                  ),
          ),
        ],
      ),
    );
  }

  Widget _buildNavigationHeader() {
    return Container(
      color: const Color(0xFF2D6A4F),
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 12),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          IconButton(
            icon: const Icon(Icons.chevron_left, color: Colors.white),
            onPressed: () {
              setState(() {
                if (_isMonthView) {
                  _focusedMonth = DateTime(_focusedMonth.year, _focusedMonth.month - 1, 1);
                } else {
                  _selectedDate = _selectedDate.subtract(const Duration(days: 7));
                }
              });
              _loadAppointments();
            },
          ),
          Text(
            _isMonthView ? _getMonthLabel() : _getWeekLabel(),
            style: const TextStyle(
              color: Colors.white,
              fontSize: 16,
              fontWeight: FontWeight.bold,
            ),
          ),
          IconButton(
            icon: const Icon(Icons.chevron_right, color: Colors.white),
            onPressed: () {
              setState(() {
                if (_isMonthView) {
                  _focusedMonth = DateTime(_focusedMonth.year, _focusedMonth.month + 1, 1);
                } else {
                  _selectedDate = _selectedDate.add(const Duration(days: 7));
                }
              });
              _loadAppointments();
            },
          ),
        ],
      ),
    );
  }

  String _getMonthLabel() {
    final months = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ];
    return '${months[_focusedMonth.month - 1]} ${_focusedMonth.year}';
  }

  String _getWeekLabel() {
    final startOfWeek = _selectedDate.subtract(
      Duration(days: _selectedDate.weekday % 7),
    );
    final endOfWeek = startOfWeek.add(const Duration(days: 6));

    final months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];

    if (startOfWeek.month == endOfWeek.month) {
      return '${months[startOfWeek.month - 1]} ${startOfWeek.day} - ${endOfWeek.day}, ${startOfWeek.year}';
    } else {
      return '${months[startOfWeek.month - 1]} ${startOfWeek.day} - ${months[endOfWeek.month - 1]} ${endOfWeek.day}';
    }
  }

  Widget _buildMonthView() {
    final firstDayOfMonth = DateTime(_focusedMonth.year, _focusedMonth.month, 1);
    final lastDayOfMonth = DateTime(_focusedMonth.year, _focusedMonth.month + 1, 0);
    final firstWeekday = firstDayOfMonth.weekday % 7; // Sunday = 0
    final daysInMonth = lastDayOfMonth.day;
    final totalCells = ((firstWeekday + daysInMonth) / 7).ceil() * 7;

    final dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    return Container(
      color: Colors.white,
      child: Column(
        children: [
          // Day names header
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Row(
              children: dayNames.map((name) => Expanded(
                child: Center(
                  child: Text(
                    name,
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: Colors.grey.shade600,
                    ),
                  ),
                ),
              )).toList(),
            ),
          ),
          const Divider(height: 1),
          // Calendar grid
          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 7,
              childAspectRatio: 1,
            ),
            itemCount: totalCells,
            itemBuilder: (context, index) {
              final dayOffset = index - firstWeekday;
              if (dayOffset < 0 || dayOffset >= daysInMonth) {
                return const SizedBox();
              }

              final day = DateTime(_focusedMonth.year, _focusedMonth.month, dayOffset + 1);
              final isSelected = day.day == _selectedDate.day &&
                  day.month == _selectedDate.month &&
                  day.year == _selectedDate.year;
              final isToday = day.day == DateTime.now().day &&
                  day.month == DateTime.now().month &&
                  day.year == DateTime.now().year;
              final appointments = _getAppointmentsForDay(day);
              final hasAppointments = appointments.isNotEmpty;

              return GestureDetector(
                onTap: () => setState(() => _selectedDate = day),
                child: Container(
                  margin: const EdgeInsets.all(2),
                  decoration: BoxDecoration(
                    color: isSelected
                        ? const Color(0xFF2D6A4F)
                        : isToday
                            ? const Color(0xFF2D6A4F).withValues(alpha: 0.1)
                            : null,
                    borderRadius: BorderRadius.circular(8),
                    border: isToday && !isSelected
                        ? Border.all(color: const Color(0xFF2D6A4F), width: 2)
                        : null,
                  ),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(
                        '${dayOffset + 1}',
                        style: TextStyle(
                          fontWeight: isSelected || isToday ? FontWeight.bold : FontWeight.normal,
                          color: isSelected
                              ? Colors.white
                              : isToday
                                  ? const Color(0xFF2D6A4F)
                                  : Colors.black,
                        ),
                      ),
                      if (hasAppointments)
                        Container(
                          margin: const EdgeInsets.only(top: 2),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              ...appointments.take(3).map((apt) {
                                final status = apt['status'] ?? 'pending';
                                Color dotColor;
                                if (status == 'confirmed') {
                                  dotColor = Colors.green;
                                } else if (status == 'cancelled') {
                                  dotColor = Colors.red;
                                } else {
                                  dotColor = Colors.orange;
                                }
                                return Container(
                                  margin: const EdgeInsets.symmetric(horizontal: 1),
                                  width: 6,
                                  height: 6,
                                  decoration: BoxDecoration(
                                    color: isSelected ? Colors.white : dotColor,
                                    shape: BoxShape.circle,
                                  ),
                                );
                              }),
                              if (appointments.length > 3)
                                Text(
                                  '+${appointments.length - 3}',
                                  style: TextStyle(
                                    fontSize: 8,
                                    color: isSelected ? Colors.white70 : Colors.grey,
                                  ),
                                ),
                            ],
                          ),
                        ),
                    ],
                  ),
                ),
              );
            },
          ),
        ],
      ),
    );
  }

  Widget _buildWeekDaysRow() {
    final startOfWeek = _selectedDate.subtract(
      Duration(days: _selectedDate.weekday % 7),
    );

    final dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    return Container(
      padding: const EdgeInsets.symmetric(vertical: 8),
      decoration: BoxDecoration(
        color: Colors.white,
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.05),
            blurRadius: 4,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Row(
        children: List.generate(7, (index) {
          final day = startOfWeek.add(Duration(days: index));
          final isSelected = day.day == _selectedDate.day &&
              day.month == _selectedDate.month;
          final isToday = day.day == DateTime.now().day &&
              day.month == DateTime.now().month &&
              day.year == DateTime.now().year;
          final hasAppointments = _getAppointmentsForDay(day).isNotEmpty;

          return Expanded(
            child: GestureDetector(
              onTap: () => setState(() => _selectedDate = day),
              child: Container(
                padding: const EdgeInsets.symmetric(vertical: 8),
                decoration: BoxDecoration(
                  color: isSelected
                      ? const Color(0xFF2D6A4F)
                      : Colors.transparent,
                  borderRadius: BorderRadius.circular(8),
                ),
                margin: const EdgeInsets.symmetric(horizontal: 4),
                child: Column(
                  children: [
                    Text(
                      dayNames[index],
                      style: TextStyle(
                        fontSize: 12,
                        color: isSelected ? Colors.white70 : Colors.grey,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      day.day.toString(),
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.bold,
                        color: isSelected
                            ? Colors.white
                            : isToday
                                ? const Color(0xFF2D6A4F)
                                : Colors.black,
                      ),
                    ),
                    if (hasAppointments)
                      Container(
                        margin: const EdgeInsets.only(top: 4),
                        width: 6,
                        height: 6,
                        decoration: BoxDecoration(
                          color: isSelected ? Colors.white : const Color(0xFF2D6A4F),
                          shape: BoxShape.circle,
                        ),
                      ),
                  ],
                ),
              ),
            ),
          );
        }),
      ),
    );
  }

  Widget _buildDayView() {
    final dayAppointments = _getAppointmentsForDay(_selectedDate);
    final dateStr = _formatSelectedDate();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Selected date header
        Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Text(
                dateStr,
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.bold,
                ),
              ),
              const Spacer(),
              if (dayAppointments.isNotEmpty)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                  decoration: BoxDecoration(
                    color: const Color(0xFF2D6A4F).withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    '${dayAppointments.length} appointment${dayAppointments.length > 1 ? 's' : ''}',
                    style: const TextStyle(
                      color: Color(0xFF2D6A4F),
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
            ],
          ),
        ),

        Expanded(
          child: dayAppointments.isEmpty
              ? Center(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(Icons.event_available, size: 64, color: Colors.grey.shade300),
                      const SizedBox(height: 16),
                      const Text(
                        'No appointments',
                        style: TextStyle(fontSize: 18, color: Colors.grey),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        'Your day is free!',
                        style: TextStyle(color: Colors.grey.shade500),
                      ),
                    ],
                  ),
                )
              : ListView.builder(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  itemCount: dayAppointments.length,
                  itemBuilder: (context, index) {
                    final apt = dayAppointments[index];
                    return _AppointmentCard(appointment: apt);
                  },
                ),
        ),
      ],
    );
  }

  String _formatSelectedDate() {
    final weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    final months = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ];
    return '${weekdays[_selectedDate.weekday % 7]}, ${months[_selectedDate.month - 1]} ${_selectedDate.day}';
  }
}

class _AppointmentCard extends StatelessWidget {
  final Map<String, dynamic> appointment;

  const _AppointmentCard({required this.appointment});

  @override
  Widget build(BuildContext context) {
    final status = appointment['status'] ?? 'pending';
    final statusColor = status == 'confirmed'
        ? Colors.green
        : status == 'completed'
            ? Colors.blue
            : status == 'cancelled'
                ? Colors.red
                : Colors.orange;

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      elevation: 2,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Time column
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(
                color: const Color(0xFF2D6A4F).withValues(alpha: 0.1),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Column(
                children: [
                  Text(
                    appointment['start_time']?.substring(0, 5) ?? '',
                    style: const TextStyle(
                      fontWeight: FontWeight.bold,
                      color: Color(0xFF2D6A4F),
                    ),
                  ),
                  const Text('|', style: TextStyle(color: Colors.grey)),
                  Text(
                    appointment['end_time']?.substring(0, 5) ?? '',
                    style: const TextStyle(
                      fontWeight: FontWeight.bold,
                      color: Color(0xFF2D6A4F),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 16),

            // Info column
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          appointment['pet_name'] ?? 'Pet',
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: statusColor.withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          status.toString().toUpperCase(),
                          style: TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.bold,
                            color: statusColor,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Row(
                    children: [
                      Icon(Icons.person_outline, size: 14, color: Colors.grey.shade500),
                      const SizedBox(width: 4),
                      Text(
                        appointment['owner_name'] ?? 'Unknown',
                        style: TextStyle(color: Colors.grey.shade600),
                      ),
                    ],
                  ),
                  if (appointment['notes'] != null && appointment['notes'].toString().isNotEmpty) ...[
                    const SizedBox(height: 8),
                    Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: Colors.grey.shade50,
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Row(
                        children: [
                          Icon(Icons.notes, size: 14, color: Colors.grey.shade500),
                          const SizedBox(width: 6),
                          Expanded(
                            child: Text(
                              appointment['notes'],
                              style: TextStyle(
                                fontSize: 12,
                                color: Colors.grey.shade700,
                                fontStyle: FontStyle.italic,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
