import 'dart:io';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:geolocator/geolocator.dart';
import '../../core/api_client.dart';

class CreatePostScreen extends StatefulWidget {
  final List<Map<String, dynamic>> categories;
  final Map<String, dynamic>? editPost;

  const CreatePostScreen({
    super.key,
    required this.categories,
    this.editPost,
  });

  @override
  State<CreatePostScreen> createState() => _CreatePostScreenState();
}

class _CreatePostScreenState extends State<CreatePostScreen> {
  final _formKey = GlobalKey<FormState>();
  final _titleController = TextEditingController();
  final _contentController = TextEditingController();

  String? _selectedCategoryId;
  List<File> _images = [];
  List<Map<String, dynamic>> _pets = [];
  String? _selectedPetId;
  bool _isLoading = false;
  bool _addLocation = false;
  Position? _currentPosition;
  String? _locationName;

  @override
  void initState() {
    super.initState();
    _loadPets();

    if (widget.editPost != null) {
      _titleController.text = widget.editPost!['title'] ?? '';
      _contentController.text = widget.editPost!['content'] ?? '';
      _selectedCategoryId = widget.editPost!['category_id'];
      _selectedPetId = widget.editPost!['pet_id'];
    }
  }

  @override
  void dispose() {
    _titleController.dispose();
    _contentController.dispose();
    super.dispose();
  }

  Future<void> _loadPets() async {
    try {
      final data = await ApiClient.get('/pets');
      setState(() {
        _pets = List<Map<String, dynamic>>.from(data);
      });
    } catch (e) {
      debugPrint('Error loading pets: $e');
    }
  }

  Future<void> _pickImages() async {
    final picker = ImagePicker();
    final images = await picker.pickMultiImage(limit: 5 - _images.length);

    if (images.isNotEmpty) {
      setState(() {
        _images.addAll(images.map((img) => File(img.path)));
      });
    }
  }

  Future<void> _takePhoto() async {
    final picker = ImagePicker();
    final image = await picker.pickImage(source: ImageSource.camera);

    if (image != null && _images.length < 5) {
      setState(() {
        _images.add(File(image.path));
      });
    }
  }

  void _removeImage(int index) {
    setState(() {
      _images.removeAt(index);
    });
  }

  Future<void> _getCurrentLocation() async {
    setState(() => _isLoading = true);

    try {
      LocationPermission permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }

      if (permission == LocationPermission.whileInUse ||
          permission == LocationPermission.always) {
        _currentPosition = await Geolocator.getCurrentPosition();
        _locationName = 'Current Location'; // Could use geocoding API for actual name
        setState(() => _addLocation = true);
      } else {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Location permission denied')),
          );
        }
      }
    } catch (e) {
      debugPrint('Error getting location: $e');
    } finally {
      setState(() => _isLoading = false);
    }
  }

  Future<void> _submitPost() async {
    if (!_formKey.currentState!.validate()) return;

    setState(() => _isLoading = true);

    try {
      final Map<String, dynamic> postData = {
        'title': _titleController.text.trim(),
        'content': _contentController.text.trim(),
        'post_type': _images.isNotEmpty ? 'photo' : 'text',
      };

      if (_selectedCategoryId != null) {
        postData['category_id'] = _selectedCategoryId;
      }

      if (_selectedPetId != null) {
        postData['pet_id'] = _selectedPetId;
      }

      if (_addLocation && _currentPosition != null) {
        postData['location_lat'] = _currentPosition!.latitude;
        postData['location_lng'] = _currentPosition!.longitude;
        postData['location_name'] = _locationName;
      }

      // If editing
      if (widget.editPost != null) {
        await ApiClient.put(
          '/community/posts/${widget.editPost!['id']}',
          postData,
        );
      } else {
        // Create new post with images
        if (_images.isNotEmpty) {
          // Use multipart upload
          // For now, we'll use individual uploads since our backend handles it
          await ApiClient.post('/community/posts', postData);
          // TODO: Handle image upload properly with multipart
        } else {
          await ApiClient.post('/community/posts', postData);
        }
      }

      if (mounted) {
        Navigator.pop(context, true);
      }
    } catch (e) {
      debugPrint('Error creating post: $e');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e')),
        );
      }
    } finally {
      setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.editPost != null ? 'Edit Post' : 'Create Post'),
        backgroundColor: const Color(0xFF2D6A4F),
        foregroundColor: Colors.white,
        actions: [
          TextButton(
            onPressed: _isLoading ? null : _submitPost,
            child: _isLoading
                ? const SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.white,
                    ),
                  )
                : const Text(
                    'Post',
                    style: TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
          ),
        ],
      ),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            // Category selector
            DropdownButtonFormField<String>(
              value: _selectedCategoryId,
              decoration: InputDecoration(
                labelText: 'Category',
                prefixIcon: const Icon(Icons.category),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
              items: widget.categories.map((cat) {
                return DropdownMenuItem(
                  value: cat['id'] as String,
                  child: Text(cat['name'] as String),
                );
              }).toList(),
              onChanged: (value) => setState(() => _selectedCategoryId = value),
            ),

            const SizedBox(height: 16),

            // Title
            TextFormField(
              controller: _titleController,
              decoration: InputDecoration(
                labelText: 'Title',
                hintText: 'What\'s on your mind?',
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
              maxLength: 300,
              validator: (value) {
                if (value == null || value.trim().isEmpty) {
                  return 'Please enter a title';
                }
                if (value.trim().length < 3) {
                  return 'Title must be at least 3 characters';
                }
                return null;
              },
            ),

            const SizedBox(height: 16),

            // Content
            TextFormField(
              controller: _contentController,
              decoration: InputDecoration(
                labelText: 'Content (optional)',
                hintText: 'Share your thoughts...',
                alignLabelWithHint: true,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
              maxLines: 6,
              maxLength: 10000,
            ),

            const SizedBox(height: 16),

            // Image picker
            if (_images.isNotEmpty) ...[
              SizedBox(
                height: 100,
                child: ListView.builder(
                  scrollDirection: Axis.horizontal,
                  itemCount: _images.length,
                  itemBuilder: (context, index) {
                    return Stack(
                      children: [
                        Container(
                          width: 100,
                          margin: const EdgeInsets.only(right: 8),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(8),
                            image: DecorationImage(
                              image: FileImage(_images[index]),
                              fit: BoxFit.cover,
                            ),
                          ),
                        ),
                        Positioned(
                          top: 4,
                          right: 12,
                          child: GestureDetector(
                            onTap: () => _removeImage(index),
                            child: Container(
                              padding: const EdgeInsets.all(4),
                              decoration: const BoxDecoration(
                                color: Colors.red,
                                shape: BoxShape.circle,
                              ),
                              child: const Icon(
                                Icons.close,
                                size: 14,
                                color: Colors.white,
                              ),
                            ),
                          ),
                        ),
                      ],
                    );
                  },
                ),
              ),
              const SizedBox(height: 12),
            ],

            // Add images button
            if (_images.length < 5)
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _pickImages,
                      icon: const Icon(Icons.photo_library),
                      label: const Text('Gallery'),
                      style: OutlinedButton.styleFrom(
                        padding: const EdgeInsets.symmetric(vertical: 12),
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _takePhoto,
                      icon: const Icon(Icons.camera_alt),
                      label: const Text('Camera'),
                      style: OutlinedButton.styleFrom(
                        padding: const EdgeInsets.symmetric(vertical: 12),
                      ),
                    ),
                  ),
                ],
              ),

            const SizedBox(height: 16),

            // Pet selector
            if (_pets.isNotEmpty) ...[
              DropdownButtonFormField<String>(
                value: _selectedPetId,
                decoration: InputDecoration(
                  labelText: 'Tag a Pet (optional)',
                  prefixIcon: const Icon(Icons.pets),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
                items: [
                  const DropdownMenuItem(
                    value: null,
                    child: Text('No pet'),
                  ),
                  ..._pets.map((pet) {
                    return DropdownMenuItem(
                      value: pet['id'] as String,
                      child: Text(pet['name'] as String),
                    );
                  }),
                ],
                onChanged: (value) => setState(() => _selectedPetId = value),
              ),
              const SizedBox(height: 16),
            ],

            // Location toggle
            SwitchListTile(
              title: const Text('Add Location'),
              subtitle: _addLocation && _locationName != null
                  ? Text(_locationName!)
                  : const Text('Share where you are'),
              secondary: Icon(
                Icons.location_on,
                color: _addLocation ? const Color(0xFF2D6A4F) : Colors.grey,
              ),
              value: _addLocation,
              onChanged: (value) {
                if (value && _currentPosition == null) {
                  _getCurrentLocation();
                } else {
                  setState(() => _addLocation = value);
                }
              },
            ),

            const SizedBox(height: 24),

            // Tips
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.blue.shade50,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(
                children: [
                  Icon(Icons.lightbulb, color: Colors.blue.shade700),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(
                      'Tip: Add photos and tag your pet to get more engagement!',
                      style: TextStyle(
                        color: Colors.blue.shade700,
                        fontSize: 13,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
