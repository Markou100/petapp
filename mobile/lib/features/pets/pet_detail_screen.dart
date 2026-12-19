import 'dart:io';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:image_picker/image_picker.dart';
import '../../core/api_client.dart';
import 'pet_model.dart';
import 'add_pet_screen.dart';
import '../medical_records/vaccinations_screen.dart';
import '../medical_records/medical_history_screen.dart';
import '../reminders/reminders_screen.dart';
import '../vet_connection/vet_connection_screen.dart';
import '../chat/chat_screen.dart';
import '../vets/vet_search_screen.dart';
import '../appointments/appointments_screen.dart';

class PetDetailScreen extends StatefulWidget {
  final Pet pet;

  const PetDetailScreen({super.key, required this.pet});

  @override
  State<PetDetailScreen> createState() => _PetDetailScreenState();
}

class _PetDetailScreenState extends State<PetDetailScreen> {
  File? _imageFile;
  final _imagePicker = ImagePicker();

  Future<void> _pickImage() async {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (context) => Container(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text(
              'Change Photo',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 20),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceEvenly,
              children: [
                _buildPhotoOption(
                  Icons.camera_alt,
                  'Camera',
                  () async {
                    Navigator.pop(context);
                    final picked = await _imagePicker.pickImage(source: ImageSource.camera);
                    if (picked != null) {
                      setState(() => _imageFile = File(picked.path));
                    }
                  },
                ),
                _buildPhotoOption(
                  Icons.photo_library,
                  'Gallery',
                  () async {
                    Navigator.pop(context);
                    final picked = await _imagePicker.pickImage(source: ImageSource.gallery);
                    if (picked != null) {
                      setState(() => _imageFile = File(picked.path));
                    }
                  },
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildPhotoOption(IconData icon, String label, VoidCallback onTap) {
    return GestureDetector(
      onTap: onTap,
      child: Column(
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: const Color(0xFF2D6A4F).withOpacity(0.1),
              shape: BoxShape.circle,
            ),
            child: Icon(icon, color: const Color(0xFF2D6A4F), size: 32),
          ),
          const SizedBox(height: 8),
          Text(label),
        ],
      ),
    );
  }

  Future<void> _deletePet(BuildContext context) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete Pet'),
        content: Text('Are you sure you want to delete ${widget.pet.name}?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Delete', style: TextStyle(color: Colors.red)),
          ),
        ],
      ),
    );

    if (confirm == true) {
      await ApiClient.delete('/pets/${widget.pet.id}');
      if (mounted) Navigator.pop(context);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF5F5F5),
      body: CustomScrollView(
        slivers: [
          SliverAppBar(
            expandedHeight: 250,
            pinned: true,
            backgroundColor: const Color(0xFF2D6A4F),
            flexibleSpace: FlexibleSpaceBar(
              background: Stack(
                fit: StackFit.expand,
                children: [
                  _imageFile != null
                      ? Image.file(_imageFile!, fit: BoxFit.cover)
                      : Container(
                          color: const Color(0xFF2D6A4F).withOpacity(0.8),
                          child: Icon(
                            widget.pet.species.toLowerCase() == 'dog'
                                ? Icons.pets
                                : Icons.pets,
                            size: 100,
                            color: Colors.white.withOpacity(0.3),
                          ),
                        ),
                  Container(
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [
                          Colors.transparent,
                          Colors.black.withOpacity(0.7),
                        ],
                      ),
                    ),
                  ),
                  Positioned(
                    bottom: 16,
                    left: 16,
                    right: 16,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          widget.pet.name,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 28,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        Text(
                          '${widget.pet.species}${widget.pet.breed != null ? ' • ${widget.pet.breed}' : ''}',
                          style: const TextStyle(
                            color: Colors.white70,
                            fontSize: 16,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Positioned(
                    bottom: 16,
                    right: 16,
                    child: GestureDetector(
                      onTap: _pickImage,
                      child: Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          shape: BoxShape.circle,
                          boxShadow: [
                            BoxShadow(
                              color: Colors.black.withOpacity(0.2),
                              blurRadius: 8,
                            ),
                          ],
                        ),
                        child: const Icon(Icons.camera_alt, color: Color(0xFF2D6A4F)),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            actions: [
              IconButton(
                icon: const Icon(Icons.edit),
                onPressed: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => AddPetScreen(pet: widget.pet)),
                ),
              ),
              IconButton(
                icon: const Icon(Icons.delete),
                onPressed: () => _deletePet(context),
              ),
            ],
          ),
          SliverToBoxAdapter(
            child: Column(
              children: [
                const SizedBox(height: 16),
                _buildInfoCards(),
                const SizedBox(height: 16),
                _buildMenuSection(),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildInfoCards() {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Row(
        children: [
          Expanded(
            child: _buildInfoCard(
              'Age',
              widget.pet.dateOfBirth != null
                  ? _calculateAge(widget.pet.dateOfBirth!)
                  : 'Unknown',
              Icons.cake,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: _buildInfoCard(
              'Weight',
              widget.pet.weightKg != null ? '${widget.pet.weightKg} kg' : 'Unknown',
              Icons.monitor_weight,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: _buildInfoCard(
              'Gender',
              'Unknown',
              Icons.pets,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildInfoCard(String label, String value, IconData icon) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        children: [
          Icon(icon, color: const Color(0xFF2D6A4F)),
          const SizedBox(height: 8),
          Text(
            value,
            style: const TextStyle(fontWeight: FontWeight.bold),
          ),
          Text(
            label,
            style: TextStyle(color: Colors.grey[600], fontSize: 12),
          ),
        ],
      ),
    );
  }

  String _calculateAge(DateTime birthDate) {
    final now = DateTime.now();
    int years = now.year - birthDate.year;
    int months = now.month - birthDate.month;
    if (months < 0) {
      years--;
      months += 12;
    }
    if (years > 0) return '$years years';
    return '$months months';
  }

  Widget _buildMenuSection() {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        children: [
          _buildMenuItem(
            Icons.vaccines,
            'Vaccinations',
            'View vaccination records',
            const Color(0xFF2D6A4F),
            () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => VaccinationsScreen(petId: widget.pet.id)),
            ),
          ),
          _buildDivider(),
          _buildMenuItem(
            Icons.history,
            'Medical History',
            'View medical records',
            const Color(0xFFE07A5F),
            () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => MedicalHistoryScreen(petId: widget.pet.id)),
            ),
          ),
          _buildDivider(),
          _buildMenuItem(
            Icons.notifications,
            'Reminders',
            'Manage pet reminders',
            const Color(0xFF3D5A80),
            () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => RemindersScreen(petId: widget.pet.id)),
            ),
          ),
          _buildDivider(),
          _buildMenuItem(
            Icons.search,
            'Find Vet',
            'Search and book with veterinarians',
            const Color(0xFF2D6A4F),
            () => Navigator.push(
              context,
              MaterialPageRoute(
                builder: (_) => VetSearchScreen(
                  petId: widget.pet.id,
                  petName: widget.pet.name,
                ),
              ),
            ),
          ),
          _buildDivider(),
          _buildMenuItem(
            Icons.medical_services,
            'My Vets',
            'View assigned veterinarians',
            const Color(0xFF9C6644),
            () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => VetConnectionScreen(petId: widget.pet.id)),
            ),
          ),
          _buildDivider(),
          _buildMenuItem(
            Icons.calendar_today,
            'Appointments',
            'View and manage appointments',
            const Color(0xFF3D5A80),
            () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const AppointmentsScreen()),
            ),
          ),
          _buildDivider(),
          _buildMenuItem(
            Icons.chat,
            'Chat with Vet',
            'Message your veterinarian',
            const Color(0xFF6B705C),
            () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => ChatScreen(petId: widget.pet.id, petName: widget.pet.name)),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildMenuItem(IconData icon, String title, String subtitle, Color color, VoidCallback onTap) {
    return ListTile(
      leading: Container(
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(
          color: color.withOpacity(0.1),
          borderRadius: BorderRadius.circular(8),
        ),
        child: Icon(icon, color: color),
      ),
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w500)),
      subtitle: Text(subtitle, style: TextStyle(color: Colors.grey[600], fontSize: 12)),
      trailing: const Icon(Icons.chevron_right, color: Colors.grey),
      onTap: onTap,
    );
  }

  Widget _buildDivider() {
    return Divider(height: 1, indent: 70, color: Colors.grey[200]);
  }
}
