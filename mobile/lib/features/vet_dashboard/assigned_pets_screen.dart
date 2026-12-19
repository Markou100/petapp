import 'package:flutter/material.dart';
import '../../core/api_client.dart';
import 'vet_pet_detail_screen.dart';
import '../chat/chat_screen.dart';

class AssignedPetsScreen extends StatefulWidget {
  const AssignedPetsScreen({super.key});

  @override
  State<AssignedPetsScreen> createState() => _AssignedPetsScreenState();
}

class _AssignedPetsScreenState extends State<AssignedPetsScreen> {
  List<Map<String, dynamic>> _pets = [];
  bool _isLoading = true;
  String _searchQuery = '';

  @override
  void initState() {
    super.initState();
    _loadPets();
  }

  Future<void> _loadPets() async {
    setState(() => _isLoading = true);
    try {
      final data = await ApiClient.get('/vet/assigned-pets');
      setState(() {
        _pets = List<Map<String, dynamic>>.from(data);
      });
    } catch (e) {
      debugPrint('Error loading assigned pets: $e');
    } finally {
      setState(() => _isLoading = false);
    }
  }

  List<Map<String, dynamic>> get _filteredPets {
    if (_searchQuery.isEmpty) return _pets;
    final query = _searchQuery.toLowerCase();
    return _pets.where((pet) {
      final name = (pet['name'] ?? '').toString().toLowerCase();
      final ownerName = (pet['owner_name'] ?? '').toString().toLowerCase();
      final species = (pet['species'] ?? '').toString().toLowerCase();
      return name.contains(query) ||
          ownerName.contains(query) ||
          species.contains(query);
    }).toList();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF5F5F5),
      appBar: AppBar(
        title: const Text('My Patients'),
        backgroundColor: const Color(0xFF2D6A4F),
        foregroundColor: Colors.white,
        automaticallyImplyLeading: false,
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(60),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
            child: TextField(
              onChanged: (value) => setState(() => _searchQuery = value),
              decoration: InputDecoration(
                hintText: 'Search patients or owners...',
                prefixIcon: const Icon(Icons.search, color: Colors.grey),
                filled: true,
                fillColor: Colors.white,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide: BorderSide.none,
                ),
                contentPadding: const EdgeInsets.symmetric(horizontal: 16),
              ),
            ),
          ),
        ),
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _loadPets,
              child: _filteredPets.isEmpty
                  ? _buildEmptyState()
                  : ListView.builder(
                      padding: const EdgeInsets.all(16),
                      itemCount: _filteredPets.length,
                      itemBuilder: (context, index) {
                        final pet = _filteredPets[index];
                        return _PatientCard(
                          pet: pet,
                          onTap: () => Navigator.push(
                            context,
                            MaterialPageRoute(
                              builder: (_) => VetPetDetailScreen(
                                petId: pet['id'],
                                petName: pet['name'] ?? 'Pet',
                              ),
                            ),
                          ),
                          onChat: () => Navigator.push(
                            context,
                            MaterialPageRoute(
                              builder: (_) => ChatScreen(
                                petId: pet['id'],
                                petName: pet['name'] ?? 'Pet',
                              ),
                            ),
                          ),
                          onViewOwner: () => _showOwnerDetails(pet),
                        );
                      },
                    ),
            ),
    );
  }

  Widget _buildEmptyState() {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Container(
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              color: const Color(0xFF2D6A4F).withValues(alpha: 0.1),
              shape: BoxShape.circle,
            ),
            child: const Icon(
              Icons.pets,
              size: 64,
              color: Color(0xFF2D6A4F),
            ),
          ),
          const SizedBox(height: 24),
          Text(
            _searchQuery.isEmpty
                ? 'No patients assigned yet'
                : 'No patients found',
            style: const TextStyle(
              fontSize: 20,
              fontWeight: FontWeight.bold,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            _searchQuery.isEmpty
                ? 'Pet owners will assign you to their pets'
                : 'Try a different search term',
            style: TextStyle(color: Colors.grey.shade600),
          ),
        ],
      ),
    );
  }

  void _showOwnerDetails(Map<String, dynamic> pet) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (context) => DraggableScrollableSheet(
        initialChildSize: 0.5,
        minChildSize: 0.3,
        maxChildSize: 0.7,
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

            // Owner header
            Row(
              children: [
                CircleAvatar(
                  radius: 35,
                  backgroundColor: Colors.blue.shade100,
                  child: Text(
                    (pet['owner_name'] ?? 'O')[0].toUpperCase(),
                    style: TextStyle(
                      fontSize: 28,
                      fontWeight: FontWeight.bold,
                      color: Colors.blue.shade700,
                    ),
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        pet['owner_name'] ?? 'Pet Owner',
                        style: const TextStyle(
                          fontSize: 22,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      Text(
                        'Owner of ${pet['name'] ?? 'Pet'}',
                        style: TextStyle(color: Colors.grey.shade600),
                      ),
                    ],
                  ),
                ),
              ],
            ),

            const SizedBox(height: 24),
            const Divider(),
            const SizedBox(height: 16),

            // Contact info
            const Text(
              'Contact Information',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: 12),

            _OwnerInfoRow(
              icon: Icons.email_outlined,
              label: 'Email',
              value: pet['owner_email'] ?? 'Not provided',
              onTap: pet['owner_email'] != null
                  ? () {
                      // Could launch email app
                    }
                  : null,
            ),

            if (pet['owner_phone'] != null)
              _OwnerInfoRow(
                icon: Icons.phone_outlined,
                label: 'Phone',
                value: pet['owner_phone'],
                onTap: () {
                  // Could launch phone app
                },
              ),

            const SizedBox(height: 24),

            // Actions
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () {
                      Navigator.pop(context);
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => ChatScreen(
                            petId: pet['id'],
                            petName: pet['name'] ?? 'Pet',
                          ),
                        ),
                      );
                    },
                    icon: const Icon(Icons.chat_outlined),
                    label: const Text('Message'),
                    style: OutlinedButton.styleFrom(
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      side: const BorderSide(color: Color(0xFF2D6A4F)),
                      foregroundColor: const Color(0xFF2D6A4F),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: ElevatedButton.icon(
                    onPressed: () {
                      Navigator.pop(context);
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => VetPetDetailScreen(
                            petId: pet['id'],
                            petName: pet['name'] ?? 'Pet',
                          ),
                        ),
                      );
                    },
                    icon: const Icon(Icons.pets),
                    label: const Text('View Pet'),
                    style: ElevatedButton.styleFrom(
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      backgroundColor: const Color(0xFF2D6A4F),
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _PatientCard extends StatelessWidget {
  final Map<String, dynamic> pet;
  final VoidCallback onTap;
  final VoidCallback onChat;
  final VoidCallback onViewOwner;

  const _PatientCard({
    required this.pet,
    required this.onTap,
    required this.onChat,
    required this.onViewOwner,
  });

  @override
  Widget build(BuildContext context) {
    final species = pet['species'] ?? 'pet';
    final icon = species == 'dog'
        ? Icons.pets
        : species == 'cat'
            ? Icons.catching_pokemon
            : Icons.pets;

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      elevation: 2,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            children: [
              Row(
                children: [
                  // Pet avatar
                  Container(
                    width: 60,
                    height: 60,
                    decoration: BoxDecoration(
                      color: const Color(0xFF2D6A4F).withValues(alpha: 0.1),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: pet['photo_url'] != null
                        ? ClipRRect(
                            borderRadius: BorderRadius.circular(12),
                            child: Image.network(
                              ApiClient.getImageUrl(pet['photo_url']),
                              fit: BoxFit.cover,
                              errorBuilder: (_, __, ___) =>
                                  Icon(icon, size: 30, color: const Color(0xFF2D6A4F)),
                            ),
                          )
                        : Icon(icon, size: 30, color: const Color(0xFF2D6A4F)),
                  ),
                  const SizedBox(width: 16),

                  // Pet info
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          pet['name'] ?? 'Unknown',
                          style: const TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          '${species[0].toUpperCase()}${species.substring(1)}${pet['breed'] != null ? ' - ${pet['breed']}' : ''}',
                          style: TextStyle(color: Colors.grey.shade600),
                        ),
                      ],
                    ),
                  ),

                  const Icon(Icons.chevron_right, color: Colors.grey),
                ],
              ),

              const SizedBox(height: 12),
              const Divider(height: 1),
              const SizedBox(height: 12),

              // Owner info row
              Row(
                children: [
                  // Owner avatar
                  CircleAvatar(
                    radius: 16,
                    backgroundColor: Colors.blue.shade100,
                    child: Text(
                      (pet['owner_name'] ?? 'O')[0].toUpperCase(),
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.bold,
                        color: Colors.blue.shade700,
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),

                  // Owner name
                  Expanded(
                    child: GestureDetector(
                      onTap: onViewOwner,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            pet['owner_name'] ?? 'Unknown owner',
                            style: const TextStyle(fontWeight: FontWeight.w500),
                          ),
                          Text(
                            pet['owner_email'] ?? '',
                            style: TextStyle(
                              fontSize: 12,
                              color: Colors.grey.shade600,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),

                  // Action buttons
                  IconButton(
                    onPressed: onViewOwner,
                    icon: const Icon(Icons.person_outline),
                    tooltip: 'View Owner',
                    color: Colors.blue,
                  ),
                  IconButton(
                    onPressed: onChat,
                    icon: const Icon(Icons.chat_outlined),
                    tooltip: 'Chat',
                    color: const Color(0xFF2D6A4F),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _OwnerInfoRow extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;
  final VoidCallback? onTap;

  const _OwnerInfoRow({
    required this.icon,
    required this.label,
    required this.value,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: Colors.grey.shade100,
                borderRadius: BorderRadius.circular(8),
              ),
              child: Icon(icon, size: 20, color: Colors.grey.shade600),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    label,
                    style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                  ),
                  Text(
                    value,
                    style: const TextStyle(fontSize: 15),
                  ),
                ],
              ),
            ),
            if (onTap != null)
              Icon(Icons.chevron_right, color: Colors.grey.shade400),
          ],
        ),
      ),
    );
  }
}
