import 'package:flutter/material.dart';
import '../../core/api_client.dart';

class VetPetDetailScreen extends StatefulWidget {
  final String petId;
  final String petName;

  const VetPetDetailScreen({
    super.key,
    required this.petId,
    required this.petName,
  });

  @override
  State<VetPetDetailScreen> createState() => _VetPetDetailScreenState();
}

class _VetPetDetailScreenState extends State<VetPetDetailScreen>
    with SingleTickerProviderStateMixin {
  Map<String, dynamic>? _pet;
  List<Map<String, dynamic>> _vaccinations = [];
  List<Map<String, dynamic>> _medicalHistory = [];
  bool _isLoading = true;
  late TabController _tabController;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this);
    _loadData();
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _loadData() async {
    setState(() => _isLoading = true);
    try {
      final results = await Future.wait([
        ApiClient.get('/vet/pets/${widget.petId}'),
        ApiClient.get('/pets/${widget.petId}/vaccinations'),
        ApiClient.get('/pets/${widget.petId}/medical-records'),
      ]);
      setState(() {
        _pet = results[0] as Map<String, dynamic>;
        _vaccinations = List<Map<String, dynamic>>.from(results[1] as List);
        _medicalHistory = List<Map<String, dynamic>>.from(results[2] as List);
      });
    } catch (e) {
      debugPrint('Error loading pet data: $e');
    } finally {
      setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : CustomScrollView(
              slivers: [
                SliverAppBar(
                  expandedHeight: 180,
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
                              radius: 35,
                              backgroundColor: Colors.white,
                              child: Text(
                                (widget.petName)[0].toUpperCase(),
                                style: const TextStyle(
                                  fontSize: 28,
                                  fontWeight: FontWeight.bold,
                                  color: Color(0xFF2D6A4F),
                                ),
                              ),
                            ),
                            const SizedBox(height: 10),
                            Text(
                              widget.petName,
                              style: const TextStyle(
                                fontSize: 20,
                                fontWeight: FontWeight.bold,
                                color: Colors.white,
                              ),
                            ),
                            if (_pet != null)
                              Text(
                                '${_pet!['species'] ?? ''} ${_pet!['breed'] != null ? '- ${_pet!['breed']}' : ''}',
                                style: const TextStyle(color: Colors.white70),
                              ),
                          ],
                        ),
                      ),
                    ),
                  ),
                  bottom: TabBar(
                    controller: _tabController,
                    indicatorColor: Colors.white,
                    labelColor: Colors.white,
                    unselectedLabelColor: Colors.white70,
                    tabs: const [
                      Tab(text: 'Info'),
                      Tab(text: 'Vaccinations'),
                      Tab(text: 'History'),
                    ],
                  ),
                ),
                SliverFillRemaining(
                  child: TabBarView(
                    controller: _tabController,
                    children: [
                      _buildInfoTab(),
                      _buildVaccinationsTab(),
                      _buildHistoryTab(),
                    ],
                  ),
                ),
              ],
            ),
    );
  }

  Widget _buildInfoTab() {
    if (_pet == null) {
      return const Center(child: Text('No pet information'));
    }

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildInfoCard('Basic Information', [
            _InfoRow(label: 'Name', value: _pet!['name'] ?? '-'),
            _InfoRow(label: 'Species', value: _pet!['species'] ?? '-'),
            _InfoRow(label: 'Breed', value: _pet!['breed'] ?? '-'),
            _InfoRow(
              label: 'Date of Birth',
              value: _pet!['date_of_birth'] != null
                  ? _formatDate(_pet!['date_of_birth'])
                  : '-',
            ),
            _InfoRow(
              label: 'Weight',
              value: _pet!['weight_kg'] != null
                  ? '${_pet!['weight_kg']} kg'
                  : '-',
            ),
          ]),
          const SizedBox(height: 16),
          _buildInfoCard('Owner Information', [
            _InfoRow(label: 'Owner', value: _pet!['owner_name'] ?? '-'),
            _InfoRow(label: 'Email', value: _pet!['owner_email'] ?? '-'),
          ]),
          if (_pet!['allergies'] != null || _pet!['notes'] != null) ...[
            const SizedBox(height: 16),
            _buildInfoCard('Medical Notes', [
              if (_pet!['allergies'] != null)
                _InfoRow(label: 'Allergies', value: _pet!['allergies']),
              if (_pet!['notes'] != null)
                _InfoRow(label: 'Notes', value: _pet!['notes']),
            ]),
          ],
        ],
      ),
    );
  }

  Widget _buildVaccinationsTab() {
    if (_vaccinations.isEmpty) {
      return const Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.vaccines, size: 64, color: Colors.grey),
            SizedBox(height: 16),
            Text(
              'No vaccination records',
              style: TextStyle(fontSize: 18, color: Colors.grey),
            ),
          ],
        ),
      );
    }

    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: _vaccinations.length,
      itemBuilder: (context, index) {
        final vax = _vaccinations[index];
        return Card(
          margin: const EdgeInsets.only(bottom: 12),
          child: ListTile(
            leading: Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: const Color(0xFF2D6A4F).withValues(alpha: 0.1),
                borderRadius: BorderRadius.circular(8),
              ),
              child: const Icon(Icons.vaccines, color: Color(0xFF2D6A4F)),
            ),
            title: Text(
              vax['vaccine_name'] ?? 'Unknown',
              style: const TextStyle(fontWeight: FontWeight.bold),
            ),
            subtitle: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Given: ${_formatDate(vax['date_administered'])}'),
                if (vax['next_due_date'] != null)
                  Text(
                    'Next due: ${_formatDate(vax['next_due_date'])}',
                    style: TextStyle(
                      color: _isOverdue(vax['next_due_date'])
                          ? Colors.red
                          : Colors.grey[600],
                    ),
                  ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildHistoryTab() {
    if (_medicalHistory.isEmpty) {
      return const Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.history, size: 64, color: Colors.grey),
            SizedBox(height: 16),
            Text(
              'No medical history',
              style: TextStyle(fontSize: 18, color: Colors.grey),
            ),
          ],
        ),
      );
    }

    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: _medicalHistory.length,
      itemBuilder: (context, index) {
        final record = _medicalHistory[index];
        final type = record['record_type'] ?? 'other';
        final color = _getRecordColor(type);

        return Card(
          margin: const EdgeInsets.only(bottom: 12),
          child: ExpansionTile(
            leading: Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: color.withValues(alpha: 0.1),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Icon(_getRecordIcon(type), color: color),
            ),
            title: Text(
              record['title'] ?? type.toUpperCase(),
              style: const TextStyle(fontWeight: FontWeight.bold),
            ),
            subtitle: Text(_formatDate(record['record_date'])),
            children: [
              Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (record['description'] != null)
                      Text(record['description']),
                    if (record['veterinarian'] != null) ...[
                      const SizedBox(height: 8),
                      Text(
                        'Veterinarian: ${record['veterinarian']}',
                        style: TextStyle(color: Colors.grey[600]),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildInfoCard(String title, List<Widget> children) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.05),
            blurRadius: 10,
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: const TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.bold,
            ),
          ),
          const Divider(),
          ...children,
        ],
      ),
    );
  }

  String _formatDate(String? dateStr) {
    if (dateStr == null) return '-';
    final date = DateTime.tryParse(dateStr);
    if (date == null) return dateStr;
    final months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];
    return '${months[date.month - 1]} ${date.day}, ${date.year}';
  }

  bool _isOverdue(String? dateStr) {
    if (dateStr == null) return false;
    final date = DateTime.tryParse(dateStr);
    if (date == null) return false;
    return date.isBefore(DateTime.now());
  }

  IconData _getRecordIcon(String type) {
    switch (type) {
      case 'checkup':
        return Icons.medical_services;
      case 'surgery':
        return Icons.healing;
      case 'illness':
        return Icons.sick;
      case 'injury':
        return Icons.warning;
      case 'medication':
        return Icons.medication;
      default:
        return Icons.description;
    }
  }

  Color _getRecordColor(String type) {
    switch (type) {
      case 'checkup':
        return const Color(0xFF2D6A4F);
      case 'surgery':
        return Colors.purple;
      case 'illness':
        return Colors.orange;
      case 'injury':
        return Colors.red;
      case 'medication':
        return Colors.blue;
      default:
        return Colors.grey;
    }
  }
}

class _InfoRow extends StatelessWidget {
  final String label;
  final String value;

  const _InfoRow({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 100,
            child: Text(
              label,
              style: TextStyle(color: Colors.grey[600]),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(fontWeight: FontWeight.w500),
            ),
          ),
        ],
      ),
    );
  }
}
