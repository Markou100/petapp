import 'package:flutter/material.dart';
import '../../core/api_client.dart';
import '../appointments/book_appointment_screen.dart';

class VetProfileScreen extends StatefulWidget {
  final String vetId;
  final String? petId;
  final String? petName;

  const VetProfileScreen({
    super.key,
    required this.vetId,
    this.petId,
    this.petName,
  });

  @override
  State<VetProfileScreen> createState() => _VetProfileScreenState();
}

class _VetProfileScreenState extends State<VetProfileScreen> {
  Map<String, dynamic>? _vet;
  List<Map<String, dynamic>> _availability = [];
  bool _isLoading = true;
  bool _isAssigning = false;

  static const _days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  @override
  void initState() {
    super.initState();
    _loadVetProfile();
  }

  Future<void> _loadVetProfile() async {
    setState(() => _isLoading = true);
    try {
      final vet = await ApiClient.get('/vets/${widget.vetId}');
      final availability = await ApiClient.get('/vets/${widget.vetId}/availability');
      setState(() {
        _vet = vet;
        _availability = List<Map<String, dynamic>>.from(availability);
      });
    } catch (e) {
      debugPrint('Error loading vet profile: $e');
    } finally {
      setState(() => _isLoading = false);
    }
  }

  Future<void> _assignVetToPet() async {
    if (widget.petId == null) return;

    setState(() => _isAssigning = true);
    try {
      await ApiClient.post('/vet/pets/${widget.petId}/vets', {
        'vet_id': widget.vetId,
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('${_vet?['name']} assigned to ${widget.petName}'),
            backgroundColor: Colors.green,
          ),
        );
        Navigator.pop(context, true); // Return success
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
    } finally {
      if (mounted) setState(() => _isAssigning = false);
    }
  }

  Map<int, List<Map<String, dynamic>>> _groupAvailabilityByDay() {
    final grouped = <int, List<Map<String, dynamic>>>{};
    for (final slot in _availability) {
      final day = slot['day_of_week'] as int;
      grouped.putIfAbsent(day, () => []).add(slot);
    }
    // Sort slots within each day
    for (final slots in grouped.values) {
      slots.sort((a, b) => (a['start_time'] as String).compareTo(b['start_time'] as String));
    }
    return grouped;
  }

  @override
  Widget build(BuildContext context) {
    if (_isLoading) {
      return Scaffold(
        appBar: AppBar(
          backgroundColor: const Color(0xFF2D6A4F),
          foregroundColor: Colors.white,
        ),
        body: const Center(child: CircularProgressIndicator()),
      );
    }

    if (_vet == null) {
      return Scaffold(
        appBar: AppBar(
          backgroundColor: const Color(0xFF2D6A4F),
          foregroundColor: Colors.white,
        ),
        body: const Center(child: Text('Vet not found')),
      );
    }

    final groupedAvailability = _groupAvailabilityByDay();

    return Scaffold(
      body: CustomScrollView(
        slivers: [
          // Header
          SliverAppBar(
            expandedHeight: 200,
            pinned: true,
            backgroundColor: const Color(0xFF2D6A4F),
            foregroundColor: Colors.white,
            flexibleSpace: FlexibleSpaceBar(
              background: Container(
                decoration: const BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Color(0xFF2D6A4F), Color(0xFF40916C)],
                  ),
                ),
                child: SafeArea(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const SizedBox(height: 40),
                      CircleAvatar(
                        radius: 40,
                        backgroundColor: Colors.white,
                        child: Text(
                          (_vet?['name'] ?? 'V')[0].toUpperCase(),
                          style: const TextStyle(
                            fontSize: 32,
                            fontWeight: FontWeight.bold,
                            color: Color(0xFF2D6A4F),
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),
                      Text(
                        _vet?['name'] ?? 'Veterinarian',
                        style: const TextStyle(
                          fontSize: 22,
                          fontWeight: FontWeight.bold,
                          color: Colors.white,
                        ),
                      ),
                      if (_vet?['clinic_name'] != null)
                        Text(
                          _vet!['clinic_name'],
                          style: const TextStyle(color: Colors.white70),
                        ),
                    ],
                  ),
                ),
              ),
            ),
          ),

          // Content
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Verification badge
                  if (_vet?['license_verified'] == true)
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 8,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.green.shade50,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: Colors.green.shade200),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.verified, color: Colors.green.shade700),
                          const SizedBox(width: 8),
                          Text(
                            'Verified Veterinarian',
                            style: TextStyle(
                              color: Colors.green.shade700,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ),
                    ),

                  const SizedBox(height: 24),

                  // Contact Info
                  _SectionTitle(title: 'Contact Information'),
                  const SizedBox(height: 12),
                  _InfoCard(
                    children: [
                      if (_vet?['office_address'] != null)
                        _InfoRow(
                          icon: Icons.location_on,
                          label: 'Address',
                          value: _vet!['office_address'],
                        ),
                      _InfoRow(
                        icon: Icons.location_city,
                        label: 'City',
                        value: '${_vet?['office_city'] ?? '-'}, ${_vet?['office_postal_code'] ?? ''}',
                      ),
                      if (_vet?['phone'] != null)
                        _InfoRow(
                          icon: Icons.phone,
                          label: 'Phone',
                          value: _vet!['phone'],
                        ),
                      if (_vet?['email'] != null)
                        _InfoRow(
                          icon: Icons.email,
                          label: 'Email',
                          value: _vet!['email'],
                        ),
                    ],
                  ),

                  const SizedBox(height: 24),

                  // Specialization
                  if (_vet?['specialization'] != null) ...[
                    _SectionTitle(title: 'Specialization'),
                    const SizedBox(height: 12),
                    Chip(
                      avatar: const Icon(Icons.medical_services, size: 18),
                      label: Text(_vet!['specialization']),
                      backgroundColor: const Color(0xFF2D6A4F).withOpacity(0.1),
                    ),
                    const SizedBox(height: 24),
                  ],

                  // Availability
                  _SectionTitle(title: 'Weekly Availability'),
                  const SizedBox(height: 12),

                  if (_availability.isEmpty)
                    Container(
                      padding: const EdgeInsets.all(20),
                      decoration: BoxDecoration(
                        color: Colors.grey.shade100,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: const Center(
                        child: Text(
                          'No availability set',
                          style: TextStyle(color: Colors.grey),
                        ),
                      ),
                    )
                  else
                    _InfoCard(
                      children: List.generate(7, (day) {
                        final slots = groupedAvailability[day] ?? [];
                        return Padding(
                          padding: const EdgeInsets.symmetric(vertical: 8),
                          child: Row(
                            children: [
                              SizedBox(
                                width: 50,
                                child: Text(
                                  _days[day],
                                  style: TextStyle(
                                    fontWeight: FontWeight.w600,
                                    color: slots.isEmpty
                                        ? Colors.grey
                                        : Colors.black,
                                  ),
                                ),
                              ),
                              Expanded(
                                child: slots.isEmpty
                                    ? Text(
                                        'Closed',
                                        style: TextStyle(color: Colors.grey[500]),
                                      )
                                    : Wrap(
                                        spacing: 8,
                                        children: slots.map((slot) {
                                          final start = (slot['start_time'] as String).substring(0, 5);
                                          final end = (slot['end_time'] as String).substring(0, 5);
                                          return Container(
                                            padding: const EdgeInsets.symmetric(
                                              horizontal: 8,
                                              vertical: 4,
                                            ),
                                            decoration: BoxDecoration(
                                              color: const Color(0xFF2D6A4F).withOpacity(0.1),
                                              borderRadius: BorderRadius.circular(4),
                                            ),
                                            child: Text(
                                              '$start - $end',
                                              style: const TextStyle(fontSize: 13),
                                            ),
                                          );
                                        }).toList(),
                                      ),
                              ),
                            ],
                          ),
                        );
                      }),
                    ),

                  const SizedBox(height: 100), // Space for bottom buttons
                ],
              ),
            ),
          ),
        ],
      ),
      bottomNavigationBar: widget.petId != null
          ? SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        onPressed: _isAssigning ? null : _assignVetToPet,
                        style: OutlinedButton.styleFrom(
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          side: const BorderSide(color: Color(0xFF2D6A4F)),
                        ),
                        child: _isAssigning
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(strokeWidth: 2),
                              )
                            : const Text('Assign to Pet'),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: ElevatedButton(
                        onPressed: _availability.isEmpty
                            ? null
                            : () => Navigator.push(
                                  context,
                                  MaterialPageRoute(
                                    builder: (_) => BookAppointmentScreen(
                                      vetId: widget.vetId,
                                      vetName: _vet?['name'] ?? 'Vet',
                                      petId: widget.petId!,
                                      petName: widget.petName ?? 'Pet',
                                    ),
                                  ),
                                ),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: const Color(0xFF2D6A4F),
                          padding: const EdgeInsets.symmetric(vertical: 14),
                        ),
                        child: const Text('Book Appointment'),
                      ),
                    ),
                  ],
                ),
              ),
            )
          : null,
    );
  }
}

class _SectionTitle extends StatelessWidget {
  final String title;

  const _SectionTitle({required this.title});

  @override
  Widget build(BuildContext context) {
    return Text(
      title,
      style: const TextStyle(
        fontSize: 18,
        fontWeight: FontWeight.bold,
      ),
    );
  }
}

class _InfoCard extends StatelessWidget {
  final List<Widget> children;

  const _InfoCard({required this.children});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.05),
            blurRadius: 10,
          ),
        ],
      ),
      child: Column(children: children),
    );
  }
}

class _InfoRow extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;

  const _InfoRow({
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
