import 'package:flutter/material.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import 'package:geolocator/geolocator.dart';
import '../../core/api_client.dart';
import 'post_detail_screen.dart';

class NearbyPostsScreen extends StatefulWidget {
  const NearbyPostsScreen({super.key});

  @override
  State<NearbyPostsScreen> createState() => _NearbyPostsScreenState();
}

class _NearbyPostsScreenState extends State<NearbyPostsScreen> {
  GoogleMapController? _mapController;
  Position? _currentPosition;
  Set<Marker> _markers = {};
  List<Map<String, dynamic>> _nearbyPosts = [];
  Map<String, dynamic>? _selectedPost;
  bool _isLoading = true;
  double _radiusKm = 10.0;

  @override
  void initState() {
    super.initState();
    _getCurrentLocation();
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
        await _loadNearbyPosts();
      } else {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Location permission required')),
          );
        }
      }
    } catch (e) {
      debugPrint('Error getting location: $e');
    } finally {
      setState(() => _isLoading = false);
    }
  }

  Future<void> _loadNearbyPosts() async {
    if (_currentPosition == null) return;

    try {
      final data = await ApiClient.get(
        '/community/posts/nearby?lat=${_currentPosition!.latitude}&lng=${_currentPosition!.longitude}&radius=$_radiusKm',
      );

      setState(() {
        _nearbyPosts = List<Map<String, dynamic>>.from(data);
        _buildMarkers();
      });
    } catch (e) {
      debugPrint('Error loading nearby posts: $e');
    }
  }

  void _buildMarkers() {
    final markers = <Marker>{};

    // Add current location marker
    if (_currentPosition != null) {
      markers.add(
        Marker(
          markerId: const MarkerId('current_location'),
          position: LatLng(
            _currentPosition!.latitude,
            _currentPosition!.longitude,
          ),
          icon: BitmapDescriptor.defaultMarkerWithHue(BitmapDescriptor.hueAzure),
          infoWindow: const InfoWindow(title: 'You are here'),
        ),
      );
    }

    // Add post markers
    for (final post in _nearbyPosts) {
      final lat = post['location_lat'];
      final lng = post['location_lng'];

      if (lat != null && lng != null) {
        markers.add(
          Marker(
            markerId: MarkerId(post['id']),
            position: LatLng(
              double.parse(lat.toString()),
              double.parse(lng.toString()),
            ),
            icon: BitmapDescriptor.defaultMarkerWithHue(
              _getMarkerHue(post['category_name']),
            ),
            onTap: () => _onMarkerTapped(post),
          ),
        );
      }
    }

    setState(() => _markers = markers);
  }

  double _getMarkerHue(String? category) {
    switch (category?.toLowerCase()) {
      case 'dog owners':
        return BitmapDescriptor.hueOrange;
      case 'cat owners':
        return BitmapDescriptor.hueViolet;
      case 'health tips':
        return BitmapDescriptor.hueGreen;
      case 'local events':
        return BitmapDescriptor.hueBlue;
      case 'lost & found':
        return BitmapDescriptor.hueRed;
      default:
        return BitmapDescriptor.hueRose;
    }
  }

  void _onMarkerTapped(Map<String, dynamic> post) {
    setState(() => _selectedPost = post);
  }

  void _onRadiusChanged(double value) {
    setState(() => _radiusKm = value);
    _loadNearbyPosts();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Nearby Posts'),
        backgroundColor: const Color(0xFF2D6A4F),
        foregroundColor: Colors.white,
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: _loadNearbyPosts,
          ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : _currentPosition == null
              ? _buildNoLocationState()
              : Stack(
                  children: [
                    GoogleMap(
                      initialCameraPosition: CameraPosition(
                        target: LatLng(
                          _currentPosition!.latitude,
                          _currentPosition!.longitude,
                        ),
                        zoom: 13,
                      ),
                      onMapCreated: (controller) => _mapController = controller,
                      markers: _markers,
                      myLocationEnabled: true,
                      myLocationButtonEnabled: false,
                      zoomControlsEnabled: false,
                      onTap: (_) => setState(() => _selectedPost = null),
                    ),

                    // Radius slider
                    Positioned(
                      top: 16,
                      left: 16,
                      right: 16,
                      child: Card(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 8,
                          ),
                          child: Row(
                            children: [
                              const Icon(Icons.radar, size: 20),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Slider(
                                  value: _radiusKm,
                                  min: 1,
                                  max: 50,
                                  divisions: 49,
                                  label: '${_radiusKm.round()} km',
                                  onChanged: _onRadiusChanged,
                                  activeColor: const Color(0xFF2D6A4F),
                                ),
                              ),
                              Text(
                                '${_radiusKm.round()} km',
                                style: const TextStyle(
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),

                    // Post count badge
                    Positioned(
                      top: 80,
                      left: 16,
                      child: Card(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 8,
                          ),
                          child: Text(
                            '${_nearbyPosts.length} posts nearby',
                            style: const TextStyle(fontWeight: FontWeight.bold),
                          ),
                        ),
                      ),
                    ),

                    // My location button
                    Positioned(
                      bottom: _selectedPost != null ? 200 : 16,
                      right: 16,
                      child: FloatingActionButton.small(
                        heroTag: 'my_location',
                        backgroundColor: Colors.white,
                        onPressed: () {
                          if (_currentPosition != null) {
                            _mapController?.animateCamera(
                              CameraUpdate.newLatLng(
                                LatLng(
                                  _currentPosition!.latitude,
                                  _currentPosition!.longitude,
                                ),
                              ),
                            );
                          }
                        },
                        child: const Icon(
                          Icons.my_location,
                          color: Color(0xFF2D6A4F),
                        ),
                      ),
                    ),

                    // Selected post card
                    if (_selectedPost != null)
                      Positioned(
                        bottom: 0,
                        left: 0,
                        right: 0,
                        child: _buildPostCard(_selectedPost!),
                      ),
                  ],
                ),
    );
  }

  Widget _buildNoLocationState() {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(
            Icons.location_off,
            size: 64,
            color: Colors.grey.shade300,
          ),
          const SizedBox(height: 16),
          Text(
            'Location access required',
            style: TextStyle(
              color: Colors.grey.shade500,
              fontSize: 16,
            ),
          ),
          const SizedBox(height: 16),
          ElevatedButton(
            onPressed: _getCurrentLocation,
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF2D6A4F),
            ),
            child: const Text('Enable Location'),
          ),
        ],
      ),
    );
  }

  Widget _buildPostCard(Map<String, dynamic> post) {
    final score = (post['upvotes'] ?? 0) - (post['downvotes'] ?? 0);
    final isVerifiedVet = post['author_is_verified_vet'] == true;

    return Card(
      margin: EdgeInsets.zero,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      child: InkWell(
        onTap: () => Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => PostDetailScreen(postId: post['id']),
          ),
        ).then((_) => _loadNearbyPosts()),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              // Drag handle
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  margin: const EdgeInsets.only(bottom: 12),
                  decoration: BoxDecoration(
                    color: Colors.grey.shade300,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),

              // Author row
              Row(
                children: [
                  CircleAvatar(
                    radius: 16,
                    backgroundColor:
                        const Color(0xFF2D6A4F).withValues(alpha: 0.1),
                    backgroundImage: post['author_avatar_url'] != null
                        ? NetworkImage(
                            ApiClient.getImageUrl(post['author_avatar_url']))
                        : null,
                    child: post['author_avatar_url'] == null
                        ? Text(
                            (post['author_name'] ?? 'U')[0].toUpperCase(),
                            style: const TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 12,
                              color: Color(0xFF2D6A4F),
                            ),
                          )
                        : null,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Text(
                              post['author_name'] ?? 'Anonymous',
                              style:
                                  const TextStyle(fontWeight: FontWeight.bold),
                            ),
                            if (isVerifiedVet) ...[
                              const SizedBox(width: 4),
                              Icon(
                                Icons.verified,
                                size: 14,
                                color: Colors.blue.shade700,
                              ),
                            ],
                          ],
                        ),
                        if (post['location_name'] != null)
                          Row(
                            children: [
                              Icon(
                                Icons.location_on,
                                size: 12,
                                color: Colors.grey.shade500,
                              ),
                              const SizedBox(width: 2),
                              Text(
                                post['location_name'],
                                style: TextStyle(
                                  color: Colors.grey.shade500,
                                  fontSize: 12,
                                ),
                              ),
                            ],
                          ),
                      ],
                    ),
                  ),
                  if (post['category_name'] != null)
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: const Color(0xFF2D6A4F).withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(
                        post['category_name'],
                        style: const TextStyle(
                          fontSize: 11,
                          color: Color(0xFF2D6A4F),
                        ),
                      ),
                    ),
                ],
              ),

              const SizedBox(height: 12),

              // Title
              Text(
                post['title'] ?? '',
                style: const TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 16,
                ),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),

              if (post['content'] != null &&
                  post['content'].toString().isNotEmpty) ...[
                const SizedBox(height: 4),
                Text(
                  post['content'],
                  style: TextStyle(color: Colors.grey.shade600),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
              ],

              const SizedBox(height: 12),

              // Stats row
              Row(
                children: [
                  Icon(Icons.arrow_upward, size: 16, color: Colors.grey.shade600),
                  const SizedBox(width: 4),
                  Text(
                    '$score',
                    style: const TextStyle(fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(width: 16),
                  Icon(Icons.comment, size: 16, color: Colors.grey.shade600),
                  const SizedBox(width: 4),
                  Text('${post['comment_count'] ?? 0}'),
                  const Spacer(),
                  Text(
                    'Tap to view',
                    style: TextStyle(
                      color: Colors.grey.shade500,
                      fontSize: 12,
                    ),
                  ),
                  const SizedBox(width: 4),
                  Icon(
                    Icons.chevron_right,
                    size: 16,
                    color: Colors.grey.shade500,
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
