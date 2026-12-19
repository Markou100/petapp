import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/api_client.dart';
import '../pets/pet_model.dart';
import '../pets/add_pet_screen.dart';
import '../pets/pet_detail_screen.dart';
import 'weight_tracker_screen.dart';
import 'quality_of_life_screen.dart';
import 'schedule_screen.dart';
import 'medical_records_screen.dart';
import '../appointments/appointments_screen.dart';
import '../vets/vet_search_screen.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  List<Pet> _pets = [];
  bool _isLoading = true;
  int _selectedActivityFilter = 0;

  @override
  void initState() {
    super.initState();
    _loadPets();
  }

  Future<void> _loadPets() async {
    setState(() => _isLoading = true);
    try {
      final data = await ApiClient.get('/pets');
      setState(() {
        _pets = (data as List).map((e) => Pet.fromJson(e)).toList();
      });
    } finally {
      setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF5F5F5),
      body: SafeArea(
        child: _isLoading
            ? const Center(child: CircularProgressIndicator())
            : RefreshIndicator(
                onRefresh: _loadPets,
                child: SingleChildScrollView(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _buildHeader(),
                      const SizedBox(height: 20),
                      _buildPetsRow(),
                      const SizedBox(height: 20),
                      _buildActivitiesSection(),
                      const SizedBox(height: 20),
                      _buildFeatureGrid(),
                      const SizedBox(height: 80),
                    ],
                  ),
                ),
              ),
      ),
    );
  }

  Widget _buildHeader() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Happy Pets, Happier You',
          style: Theme.of(context).textTheme.titleLarge?.copyWith(
                fontWeight: FontWeight.bold,
                color: Colors.black87,
              ),
        ),
        const SizedBox(height: 2),
        Text(
          "Let's Get Started!",
          style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: Colors.grey[600],
              ),
        ),
      ],
    );
  }

  Widget _buildPetsRow() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Your Pets',
          style: Theme.of(context).textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.w600,
              ),
        ),
        const SizedBox(height: 8),
        SizedBox(
          height: 70,
          child: ListView(
            scrollDirection: Axis.horizontal,
            children: [
              ..._pets.map((pet) => _buildPetAvatar(pet)),
              _buildAddPetAvatar(),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildPetAvatar(Pet pet) {
    return GestureDetector(
      onTap: () async {
        await Navigator.push(
          context,
          MaterialPageRoute(builder: (_) => PetDetailScreen(pet: pet)),
        );
        _loadPets();
      },
      child: Padding(
        padding: const EdgeInsets.only(right: 12),
        child: Column(
          children: [
            CircleAvatar(
              radius: 24,
              backgroundColor: const Color(0xFF2D6A4F),
              child: Text(
                pet.name[0].toUpperCase(),
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 16,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
            const SizedBox(height: 4),
            Text(
              pet.name,
              style: const TextStyle(fontSize: 11),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildAddPetAvatar() {
    return GestureDetector(
      onTap: () async {
        await Navigator.push(
          context,
          MaterialPageRoute(builder: (_) => const AddPetScreen()),
        );
        _loadPets();
      },
      child: Padding(
        padding: const EdgeInsets.only(right: 12),
        child: Column(
          children: [
            CircleAvatar(
              radius: 24,
              backgroundColor: Colors.grey[200],
              child: const Icon(Icons.add, color: Colors.grey, size: 20),
            ),
            const SizedBox(height: 4),
            const Text(
              'Add New',
              style: TextStyle(fontSize: 11, color: Colors.grey),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildActivitiesSection() {
    final filters = ['All', 'Alone', 'With Others'];
    final activities = [
      {'title': 'Walking', 'time': '3:00 PM', 'icon': Icons.directions_walk},
      {'title': 'Training', 'time': '4:00 PM', 'icon': Icons.school},
      {'title': 'Playdate', 'time': '5:00 PM', 'icon': Icons.pets},
      {'title': 'Feeding', 'time': '6:00 PM', 'icon': Icons.restaurant},
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Activities',
          style: Theme.of(context).textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.w600,
              ),
        ),
        const SizedBox(height: 8),
        SizedBox(
          height: 28,
          child: ListView(
            scrollDirection: Axis.horizontal,
            children: filters.asMap().entries.map((entry) {
              final isSelected = _selectedActivityFilter == entry.key;
              return Padding(
                padding: const EdgeInsets.only(right: 8),
                child: GestureDetector(
                  onTap: () => setState(() => _selectedActivityFilter = entry.key),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                    decoration: BoxDecoration(
                      color: isSelected ? const Color(0xFF2D6A4F) : Colors.white,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: isSelected ? const Color(0xFF2D6A4F) : Colors.grey[300]!,
                      ),
                    ),
                    child: Text(
                      entry.value,
                      style: TextStyle(
                        color: isSelected ? Colors.white : Colors.black87,
                        fontSize: 12,
                      ),
                    ),
                  ),
                ),
              );
            }).toList(),
          ),
        ),
        const SizedBox(height: 12),
        SizedBox(
          height: 70,
          child: ListView(
            scrollDirection: Axis.horizontal,
            children: [
              ...activities.map((a) => _buildActivityCard(
                    a['title'] as String,
                    a['time'] as String,
                    a['icon'] as IconData,
                  )),
              _buildAddActivityCard(),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildActivityCard(String title, String time, IconData icon) {
    return Container(
      width: 70,
      margin: const EdgeInsets.only(right: 8),
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(10),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.05),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(icon, size: 18, color: const Color(0xFF2D6A4F)),
          const SizedBox(height: 4),
          Text(
            title,
            style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 10),
            overflow: TextOverflow.ellipsis,
          ),
          Text(
            time,
            style: TextStyle(color: Colors.grey[600], fontSize: 9),
          ),
        ],
      ),
    );
  }

  Widget _buildAddActivityCard() {
    return Container(
      width: 70,
      margin: const EdgeInsets.only(right: 8),
      decoration: BoxDecoration(
        border: Border.all(color: Colors.grey[300]!),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Container(
            padding: const EdgeInsets.all(6),
            decoration: BoxDecoration(
              color: const Color(0xFF2D6A4F),
              borderRadius: BorderRadius.circular(6),
            ),
            child: const Icon(Icons.add, color: Colors.white, size: 14),
          ),
          const SizedBox(height: 4),
          const Text(
            'Add',
            style: TextStyle(fontSize: 10, color: Colors.grey),
          ),
        ],
      ),
    );
  }

  Widget _buildFeatureGrid() {
    final features = [
      {
        'title': 'Weight\nTracker',
        'icon': Icons.monitor_weight_outlined,
        'color': const Color(0xFF2D6A4F),
        'value': '44 lbs',
        'screen': const WeightTrackerScreen(),
      },
      {
        'title': 'My\nAppointments',
        'icon': Icons.event_outlined,
        'color': const Color(0xFF3D5A80),
        'value': 'View all',
        'screen': const AppointmentsScreen(),
      },
      {
        'title': 'Find\nVet',
        'icon': Icons.search_outlined,
        'color': const Color(0xFF40916C),
        'value': 'Search',
        'screen': const VetSearchScreen(),
      },
      {
        'title': 'Medical\nRecords',
        'icon': Icons.medical_services_outlined,
        'color': const Color(0xFF9C6644),
        'value': 'View all',
        'screen': const MedicalRecordsScreen(),
      },
    ];

    return GridView.count(
      crossAxisCount: 2,
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      crossAxisSpacing: 12,
      mainAxisSpacing: 12,
      childAspectRatio: 1,
      children: features.map((f) => _buildFeatureBox(
            f['title'] as String,
            f['icon'] as IconData,
            f['color'] as Color,
            f['value'] as String,
            f['screen'] as Widget,
          )).toList(),
    );
  }

  Widget _buildFeatureBox(
    String title,
    IconData icon,
    Color color,
    String value,
    Widget screen,
  ) {
    return GestureDetector(
      onTap: () => Navigator.push(
        context,
        MaterialPageRoute(builder: (_) => screen),
      ),
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withOpacity(0.05),
              blurRadius: 10,
              offset: const Offset(0, 2),
            ),
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: color.withOpacity(0.15),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(icon, color: color, size: 24),
            ),
            const Spacer(),
            Text(
              value,
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.bold,
                color: color,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              title,
              style: TextStyle(
                fontSize: 12,
                color: Colors.grey[600],
                height: 1.2,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
