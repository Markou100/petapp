import 'package:flutter/material.dart';
import '../../core/api_client.dart';
import 'vet_profile_screen.dart';

class VetSearchScreen extends StatefulWidget {
  final String? petId;
  final String? petName;

  const VetSearchScreen({super.key, this.petId, this.petName});

  @override
  State<VetSearchScreen> createState() => _VetSearchScreenState();
}

class _VetSearchScreenState extends State<VetSearchScreen> {
  final _searchController = TextEditingController();
  List<Map<String, dynamic>> _vets = [];
  bool _isLoading = true;
  String? _selectedCity;
  String? _selectedSpecialization;

  final List<String> _cities = [
    'Athens',
    'Thessaloniki',
    'Patras',
    'Heraklion',
    'Larissa',
    'Volos',
    'Ioannina',
    'Chania',
  ];

  final List<String> _specializations = [
    'General',
    'Surgery',
    'Dermatology',
    'Cardiology',
    'Orthopedics',
    'Dentistry',
    'Exotic Animals',
  ];

  @override
  void initState() {
    super.initState();
    _searchVets();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _searchVets() async {
    setState(() => _isLoading = true);
    try {
      String query = '/vets?';
      if (_searchController.text.isNotEmpty) {
        query += 'name=${Uri.encodeComponent(_searchController.text)}&';
      }
      if (_selectedCity != null) {
        query += 'city=${Uri.encodeComponent(_selectedCity!)}&';
      }
      if (_selectedSpecialization != null) {
        query += 'specialization=${Uri.encodeComponent(_selectedSpecialization!)}&';
      }

      final data = await ApiClient.get(query);
      setState(() {
        _vets = List<Map<String, dynamic>>.from(data);
      });
    } catch (e) {
      debugPrint('Error searching vets: $e');
    } finally {
      setState(() => _isLoading = false);
    }
  }

  void _showFilters() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (context) => StatefulBuilder(
        builder: (context, setModalState) => Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'Filters',
                    style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
                  ),
                  TextButton(
                    onPressed: () {
                      setModalState(() {
                        _selectedCity = null;
                        _selectedSpecialization = null;
                      });
                      setState(() {});
                    },
                    child: const Text('Clear All'),
                  ),
                ],
              ),
              const SizedBox(height: 20),

              const Text('City', style: TextStyle(fontWeight: FontWeight.w600)),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: _cities.map((city) => FilterChip(
                  label: Text(city),
                  selected: _selectedCity == city,
                  onSelected: (selected) {
                    setModalState(() {
                      _selectedCity = selected ? city : null;
                    });
                    setState(() {});
                  },
                  selectedColor: const Color(0xFF2D6A4F).withOpacity(0.2),
                  checkmarkColor: const Color(0xFF2D6A4F),
                )).toList(),
              ),

              const SizedBox(height: 20),

              const Text('Specialization', style: TextStyle(fontWeight: FontWeight.w600)),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: _specializations.map((spec) => FilterChip(
                  label: Text(spec),
                  selected: _selectedSpecialization == spec,
                  onSelected: (selected) {
                    setModalState(() {
                      _selectedSpecialization = selected ? spec : null;
                    });
                    setState(() {});
                  },
                  selectedColor: const Color(0xFF2D6A4F).withOpacity(0.2),
                  checkmarkColor: const Color(0xFF2D6A4F),
                )).toList(),
              ),

              const SizedBox(height: 24),

              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: () {
                    Navigator.pop(context);
                    _searchVets();
                  },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF2D6A4F),
                    padding: const EdgeInsets.symmetric(vertical: 14),
                  ),
                  child: const Text('Apply Filters'),
                ),
              ),
              const SizedBox(height: 20),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.petName != null
            ? 'Find Vet for ${widget.petName}'
            : 'Find a Veterinarian'),
        backgroundColor: const Color(0xFF2D6A4F),
        foregroundColor: Colors.white,
      ),
      body: Column(
        children: [
          // Search bar
          Container(
            padding: const EdgeInsets.all(16),
            color: const Color(0xFF2D6A4F),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _searchController,
                    decoration: InputDecoration(
                      hintText: 'Search by name or clinic...',
                      prefixIcon: const Icon(Icons.search),
                      filled: true,
                      fillColor: Colors.white,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: BorderSide.none,
                      ),
                      contentPadding: const EdgeInsets.symmetric(horizontal: 16),
                    ),
                    onSubmitted: (_) => _searchVets(),
                  ),
                ),
                const SizedBox(width: 12),
                Container(
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: IconButton(
                    icon: Badge(
                      isLabelVisible: _selectedCity != null || _selectedSpecialization != null,
                      child: const Icon(Icons.tune),
                    ),
                    onPressed: _showFilters,
                  ),
                ),
              ],
            ),
          ),

          // Active filters
          if (_selectedCity != null || _selectedSpecialization != null)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: Row(
                children: [
                  if (_selectedCity != null)
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: Chip(
                        label: Text(_selectedCity!),
                        deleteIcon: const Icon(Icons.close, size: 18),
                        onDeleted: () {
                          setState(() => _selectedCity = null);
                          _searchVets();
                        },
                      ),
                    ),
                  if (_selectedSpecialization != null)
                    Chip(
                      label: Text(_selectedSpecialization!),
                      deleteIcon: const Icon(Icons.close, size: 18),
                      onDeleted: () {
                        setState(() => _selectedSpecialization = null);
                        _searchVets();
                      },
                    ),
                ],
              ),
            ),

          // Results
          Expanded(
            child: _isLoading
                ? const Center(child: CircularProgressIndicator())
                : _vets.isEmpty
                    ? Center(
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Icon(Icons.search_off, size: 64, color: Colors.grey[400]),
                            const SizedBox(height: 16),
                            Text(
                              'No veterinarians found',
                              style: TextStyle(
                                fontSize: 18,
                                color: Colors.grey[600],
                              ),
                            ),
                            const SizedBox(height: 8),
                            Text(
                              'Try adjusting your filters',
                              style: TextStyle(color: Colors.grey[500]),
                            ),
                          ],
                        ),
                      )
                    : RefreshIndicator(
                        onRefresh: _searchVets,
                        child: ListView.builder(
                          padding: const EdgeInsets.all(16),
                          itemCount: _vets.length,
                          itemBuilder: (context, index) {
                            final vet = _vets[index];
                            return _VetCard(
                              vet: vet,
                              onTap: () => Navigator.push(
                                context,
                                MaterialPageRoute(
                                  builder: (_) => VetProfileScreen(
                                    vetId: vet['id'],
                                    petId: widget.petId,
                                    petName: widget.petName,
                                  ),
                                ),
                              ),
                            );
                          },
                        ),
                      ),
          ),
        ],
      ),
    );
  }
}

class _VetCard extends StatelessWidget {
  final Map<String, dynamic> vet;
  final VoidCallback onTap;

  const _VetCard({required this.vet, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              // Avatar
              CircleAvatar(
                radius: 30,
                backgroundColor: const Color(0xFF2D6A4F).withOpacity(0.1),
                child: Text(
                  (vet['name'] ?? 'V')[0].toUpperCase(),
                  style: const TextStyle(
                    fontSize: 24,
                    fontWeight: FontWeight.bold,
                    color: Color(0xFF2D6A4F),
                  ),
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
                            vet['name'] ?? 'Unknown',
                            style: const TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ),
                        if (vet['license_verified'] == true)
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 2,
                            ),
                            decoration: BoxDecoration(
                              color: Colors.green.shade100,
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  Icons.verified,
                                  size: 14,
                                  color: Colors.green.shade700,
                                ),
                                const SizedBox(width: 4),
                                Text(
                                  'Verified',
                                  style: TextStyle(
                                    fontSize: 11,
                                    color: Colors.green.shade700,
                                  ),
                                ),
                              ],
                            ),
                          ),
                      ],
                    ),
                    if (vet['clinic_name'] != null) ...[
                      const SizedBox(height: 4),
                      Text(
                        vet['clinic_name'],
                        style: TextStyle(color: Colors.grey[600]),
                      ),
                    ],
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        if (vet['office_city'] != null) ...[
                          Icon(Icons.location_on, size: 16, color: Colors.grey[400]),
                          const SizedBox(width: 4),
                          Text(
                            vet['office_city'],
                            style: TextStyle(fontSize: 13, color: Colors.grey[600]),
                          ),
                          const SizedBox(width: 12),
                        ],
                        if (vet['specialization'] != null) ...[
                          Icon(Icons.medical_services, size: 16, color: Colors.grey[400]),
                          const SizedBox(width: 4),
                          Text(
                            vet['specialization'],
                            style: TextStyle(fontSize: 13, color: Colors.grey[600]),
                          ),
                        ],
                      ],
                    ),
                  ],
                ),
              ),

              const Icon(Icons.chevron_right, color: Colors.grey),
            ],
          ),
        ),
      ),
    );
  }
}
