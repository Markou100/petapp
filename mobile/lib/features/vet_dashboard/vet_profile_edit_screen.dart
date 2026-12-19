import 'dart:io';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';
import '../../core/api_client.dart';
import '../auth/auth_provider.dart';

class VetProfileEditScreen extends StatefulWidget {
  const VetProfileEditScreen({super.key});

  @override
  State<VetProfileEditScreen> createState() => _VetProfileEditScreenState();
}

class _VetProfileEditScreenState extends State<VetProfileEditScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameController = TextEditingController();
  final _clinicController = TextEditingController();
  final _specializationController = TextEditingController();
  final _addressController = TextEditingController();
  final _cityController = TextEditingController();
  final _postalCodeController = TextEditingController();
  final _phoneController = TextEditingController();
  final _contactInfoController = TextEditingController();

  final _imagePicker = ImagePicker();
  File? _selectedImage;
  String? _currentPhotoUrl;
  int _slotDuration = 30;
  bool _isLoading = true;
  bool _isSaving = false;
  bool _isUploadingPhoto = false;

  @override
  void initState() {
    super.initState();
    _loadProfile();
  }

  @override
  void dispose() {
    _nameController.dispose();
    _clinicController.dispose();
    _specializationController.dispose();
    _addressController.dispose();
    _cityController.dispose();
    _postalCodeController.dispose();
    _phoneController.dispose();
    _contactInfoController.dispose();
    super.dispose();
  }

  Future<void> _loadProfile() async {
    try {
      final user = await ApiClient.get('/users/me');
      setState(() {
        _nameController.text = user['name'] ?? '';
        _clinicController.text = user['clinic_name'] ?? '';
        _specializationController.text = user['specialization'] ?? '';
        _addressController.text = user['office_address'] ?? '';
        _cityController.text = user['office_city'] ?? '';
        _postalCodeController.text = user['office_postal_code'] ?? '';
        _phoneController.text = user['phone'] ?? '';
        _contactInfoController.text = user['contact_info'] ?? '';
        _slotDuration = user['slot_duration'] ?? 30;
        _currentPhotoUrl = user['photo_url'];
      });
    } catch (e) {
      debugPrint('Error loading profile: $e');
    } finally {
      setState(() => _isLoading = false);
    }
  }

  Future<void> _pickImage(ImageSource source) async {
    try {
      final picked = await _imagePicker.pickImage(
        source: source,
        maxWidth: 800,
        maxHeight: 800,
        imageQuality: 85,
      );
      if (picked != null) {
        setState(() => _selectedImage = File(picked.path));
        await _uploadPhoto();
      }
    } catch (e) {
      debugPrint('Error picking image: $e');
    }
  }

  void _showImagePicker() {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (context) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text(
                'Update Profile Photo',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 20),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                children: [
                  _ImageSourceButton(
                    icon: Icons.camera_alt,
                    label: 'Camera',
                    onTap: () {
                      Navigator.pop(context);
                      _pickImage(ImageSource.camera);
                    },
                  ),
                  _ImageSourceButton(
                    icon: Icons.photo_library,
                    label: 'Gallery',
                    onTap: () {
                      Navigator.pop(context);
                      _pickImage(ImageSource.gallery);
                    },
                  ),
                ],
              ),
              const SizedBox(height: 16),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _uploadPhoto() async {
    if (_selectedImage == null) return;

    setState(() => _isUploadingPhoto = true);
    try {
      final result = await ApiClient.uploadFile(
        '/vets/photo',
        _selectedImage!,
        'photo',
      );
      setState(() {
        _currentPhotoUrl = result['photo_url'];
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Photo updated successfully')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _isUploadingPhoto = false);
    }
  }

  Future<void> _saveProfile() async {
    if (!_formKey.currentState!.validate()) return;

    setState(() => _isSaving = true);
    try {
      await ApiClient.put('/vets/profile', {
        'name': _nameController.text.trim(),
        'clinic_name': _clinicController.text.trim(),
        'specialization': _specializationController.text.trim(),
        'office_address': _addressController.text.trim(),
        'office_city': _cityController.text.trim(),
        'office_postal_code': _postalCodeController.text.trim(),
        'phone': _phoneController.text.trim(),
        'contact_info': _contactInfoController.text.trim(),
        'slot_duration': _slotDuration,
      });

      // Refresh auth provider user data
      if (mounted) {
        await context.read<AuthProvider>().refreshUser();
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Profile updated successfully')),
        );
        Navigator.pop(context);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e'), backgroundColor: Colors.red),
        );
      }
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Edit Profile'),
        backgroundColor: const Color(0xFF2D6A4F),
        foregroundColor: Colors.white,
        actions: [
          TextButton(
            onPressed: _isSaving ? null : _saveProfile,
            child: _isSaving
                ? const SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.white,
                    ),
                  )
                : const Text('Save', style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Profile photo section
                    Center(
                      child: Stack(
                        children: [
                          GestureDetector(
                            onTap: _showImagePicker,
                            child: Container(
                              width: 120,
                              height: 120,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: const Color(0xFF2D6A4F).withValues(alpha: 0.1),
                                border: Border.all(
                                  color: const Color(0xFF2D6A4F),
                                  width: 3,
                                ),
                                image: _selectedImage != null
                                    ? DecorationImage(
                                        image: FileImage(_selectedImage!),
                                        fit: BoxFit.cover,
                                      )
                                    : _currentPhotoUrl != null
                                        ? DecorationImage(
                                            image: NetworkImage(
                                              ApiClient.getImageUrl(_currentPhotoUrl!),
                                            ),
                                            fit: BoxFit.cover,
                                          )
                                        : null,
                              ),
                              child: _selectedImage == null && _currentPhotoUrl == null
                                  ? Column(
                                      mainAxisAlignment: MainAxisAlignment.center,
                                      children: [
                                        Icon(
                                          Icons.person,
                                          size: 48,
                                          color: const Color(0xFF2D6A4F).withValues(alpha: 0.5),
                                        ),
                                        const SizedBox(height: 4),
                                        Text(
                                          'Add Photo',
                                          style: TextStyle(
                                            fontSize: 12,
                                            color: const Color(0xFF2D6A4F).withValues(alpha: 0.7),
                                          ),
                                        ),
                                      ],
                                    )
                                  : null,
                            ),
                          ),
                          if (_isUploadingPhoto)
                            Positioned.fill(
                              child: Container(
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: Colors.black.withValues(alpha: 0.5),
                                ),
                                child: const Center(
                                  child: CircularProgressIndicator(color: Colors.white),
                                ),
                              ),
                            ),
                          Positioned(
                            bottom: 0,
                            right: 0,
                            child: GestureDetector(
                              onTap: _showImagePicker,
                              child: Container(
                                padding: const EdgeInsets.all(8),
                                decoration: const BoxDecoration(
                                  color: Color(0xFF2D6A4F),
                                  shape: BoxShape.circle,
                                ),
                                child: const Icon(
                                  Icons.camera_alt,
                                  size: 20,
                                  color: Colors.white,
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 8),
                    Center(
                      child: Text(
                        'Tap to change photo',
                        style: TextStyle(
                          fontSize: 12,
                          color: Colors.grey.shade600,
                        ),
                      ),
                    ),

                    const SizedBox(height: 32),

                    // Personal info section
                    _SectionHeader(title: 'Personal Information', icon: Icons.person),
                    const SizedBox(height: 16),

                    TextFormField(
                      controller: _nameController,
                      decoration: const InputDecoration(
                        labelText: 'Full Name *',
                        border: OutlineInputBorder(),
                        prefixIcon: Icon(Icons.badge_outlined),
                      ),
                      validator: (v) => v == null || v.isEmpty ? 'Required' : null,
                    ),
                    const SizedBox(height: 16),

                    TextFormField(
                      controller: _clinicController,
                      decoration: const InputDecoration(
                        labelText: 'Clinic/Office Name',
                        border: OutlineInputBorder(),
                        prefixIcon: Icon(Icons.local_hospital_outlined),
                        hintText: 'e.g., Athens Pet Care Clinic',
                      ),
                    ),
                    const SizedBox(height: 16),

                    DropdownButtonFormField<String>(
                      value: _specializationController.text.isEmpty
                          ? null
                          : _specializationController.text,
                      decoration: const InputDecoration(
                        labelText: 'Specialization',
                        border: OutlineInputBorder(),
                        prefixIcon: Icon(Icons.medical_services_outlined),
                      ),
                      items: const [
                        DropdownMenuItem(value: 'General', child: Text('General Practice')),
                        DropdownMenuItem(value: 'Surgery', child: Text('Surgery')),
                        DropdownMenuItem(value: 'Dermatology', child: Text('Dermatology')),
                        DropdownMenuItem(value: 'Cardiology', child: Text('Cardiology')),
                        DropdownMenuItem(value: 'Orthopedics', child: Text('Orthopedics')),
                        DropdownMenuItem(value: 'Dentistry', child: Text('Dentistry')),
                        DropdownMenuItem(value: 'Exotic Animals', child: Text('Exotic Animals')),
                        DropdownMenuItem(value: 'Emergency', child: Text('Emergency Care')),
                      ],
                      onChanged: (v) => _specializationController.text = v ?? '',
                    ),

                    const SizedBox(height: 32),

                    // Location section
                    _SectionHeader(title: 'Office Location', icon: Icons.location_on),
                    const SizedBox(height: 16),

                    TextFormField(
                      controller: _addressController,
                      decoration: const InputDecoration(
                        labelText: 'Street Address',
                        border: OutlineInputBorder(),
                        prefixIcon: Icon(Icons.home_outlined),
                        hintText: 'e.g., 123 Main Street',
                      ),
                    ),
                    const SizedBox(height: 16),

                    Row(
                      children: [
                        Expanded(
                          flex: 2,
                          child: DropdownButtonFormField<String>(
                            value: _cityController.text.isEmpty ? null : _cityController.text,
                            decoration: const InputDecoration(
                              labelText: 'City',
                              border: OutlineInputBorder(),
                            ),
                            items: const [
                              DropdownMenuItem(value: 'Athens', child: Text('Athens')),
                              DropdownMenuItem(value: 'Thessaloniki', child: Text('Thessaloniki')),
                              DropdownMenuItem(value: 'Patras', child: Text('Patras')),
                              DropdownMenuItem(value: 'Heraklion', child: Text('Heraklion')),
                              DropdownMenuItem(value: 'Larissa', child: Text('Larissa')),
                              DropdownMenuItem(value: 'Volos', child: Text('Volos')),
                              DropdownMenuItem(value: 'Ioannina', child: Text('Ioannina')),
                              DropdownMenuItem(value: 'Chania', child: Text('Chania')),
                            ],
                            onChanged: (v) => _cityController.text = v ?? '',
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: TextFormField(
                            controller: _postalCodeController,
                            decoration: const InputDecoration(
                              labelText: 'Postal Code',
                              border: OutlineInputBorder(),
                            ),
                            keyboardType: TextInputType.number,
                          ),
                        ),
                      ],
                    ),

                    const SizedBox(height: 32),

                    // Contact section
                    _SectionHeader(title: 'Contact Information', icon: Icons.phone),
                    const SizedBox(height: 16),

                    TextFormField(
                      controller: _phoneController,
                      keyboardType: TextInputType.phone,
                      decoration: const InputDecoration(
                        labelText: 'Phone Number',
                        border: OutlineInputBorder(),
                        prefixIcon: Icon(Icons.phone_outlined),
                        hintText: 'e.g., 210 123 4567',
                      ),
                    ),
                    const SizedBox(height: 16),

                    TextFormField(
                      controller: _contactInfoController,
                      maxLines: 3,
                      decoration: const InputDecoration(
                        labelText: 'Additional Contact Info',
                        border: OutlineInputBorder(),
                        hintText: 'Office hours, email, website, etc.',
                        alignLabelWithHint: true,
                      ),
                    ),

                    const SizedBox(height: 32),

                    // Appointment settings
                    _SectionHeader(title: 'Appointment Settings', icon: Icons.schedule),
                    const SizedBox(height: 16),

                    DropdownButtonFormField<int>(
                      value: _slotDuration,
                      decoration: const InputDecoration(
                        labelText: 'Default Appointment Duration',
                        border: OutlineInputBorder(),
                        prefixIcon: Icon(Icons.timer_outlined),
                      ),
                      items: const [
                        DropdownMenuItem(value: 15, child: Text('15 minutes')),
                        DropdownMenuItem(value: 20, child: Text('20 minutes')),
                        DropdownMenuItem(value: 30, child: Text('30 minutes (Recommended)')),
                        DropdownMenuItem(value: 45, child: Text('45 minutes')),
                        DropdownMenuItem(value: 60, child: Text('60 minutes')),
                      ],
                      onChanged: (v) => setState(() => _slotDuration = v!),
                    ),

                    const SizedBox(height: 40),

                    // Save button
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton(
                        onPressed: _isSaving ? null : _saveProfile,
                        style: ElevatedButton.styleFrom(
                          backgroundColor: const Color(0xFF2D6A4F),
                          padding: const EdgeInsets.symmetric(vertical: 16),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                        ),
                        child: _isSaving
                            ? const SizedBox(
                                width: 24,
                                height: 24,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: Colors.white,
                                ),
                              )
                            : const Text(
                                'Save Changes',
                                style: TextStyle(fontSize: 16),
                              ),
                      ),
                    ),

                    const SizedBox(height: 40),
                  ],
                ),
              ),
            ),
    );
  }
}

class _SectionHeader extends StatelessWidget {
  final String title;
  final IconData icon;

  const _SectionHeader({required this.title, required this.icon});

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Icon(icon, color: const Color(0xFF2D6A4F), size: 24),
        const SizedBox(width: 8),
        Text(
          title,
          style: const TextStyle(
            fontSize: 18,
            fontWeight: FontWeight.bold,
          ),
        ),
      ],
    );
  }
}

class _ImageSourceButton extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  const _ImageSourceButton({
    required this.icon,
    required this.label,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 16),
        child: Column(
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: const Color(0xFF2D6A4F).withValues(alpha: 0.1),
                shape: BoxShape.circle,
              ),
              child: Icon(icon, color: const Color(0xFF2D6A4F), size: 32),
            ),
            const SizedBox(height: 8),
            Text(label, style: const TextStyle(fontWeight: FontWeight.w500)),
          ],
        ),
      ),
    );
  }
}
