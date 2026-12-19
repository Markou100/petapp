import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:geolocator/geolocator.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';

class MapScreen extends StatefulWidget {
  const MapScreen({super.key});

  @override
  State<MapScreen> createState() => _MapScreenState();
}

class _MapScreenState extends State<MapScreen> {
  int _selectedCategory = 0;
  String _currentLocation = 'Athens, Greece';
  bool _isLoadingLocation = false;
  final _searchController = TextEditingController();
  String _searchQuery = '';

  GoogleMapController? _mapController;
  LatLng _currentLatLng = const LatLng(37.9838, 23.7275); // Athens default
  bool _showFullMap = false;
  Map<String, dynamic>? _selectedLocation;

  final categories = [
    {'name': 'All', 'icon': Icons.apps},
    {'name': 'Pet Shops', 'icon': Icons.store},
    {'name': 'Grooming', 'icon': Icons.content_cut},
  ];

  // Greek pet shops and grooming services data
  final locations = [
    // Athens - Central
    {
      'name': 'Pet City Syntagma',
      'type': 'Pet Shops',
      'address': 'Ermou 45, Athens',
      'postalCode': '10563',
      'area': 'Syntagma',
      'distance': '0.3 km',
      'rating': 4.7,
      'reviews': 312,
      'open': true,
      'hours': 'Open until 21:00',
      'phone': '+302103210001',
      'color': const Color(0xFFE07A5F),
      'lat': 37.9755,
      'lng': 23.7348,
    },
    {
      'name': 'Grooming Studio Athens',
      'type': 'Grooming',
      'address': 'Voukourestiou 12, Athens',
      'postalCode': '10671',
      'area': 'Kolonaki',
      'distance': '0.8 km',
      'rating': 4.9,
      'reviews': 156,
      'open': true,
      'hours': 'Open until 20:00',
      'phone': '+302103220002',
      'color': const Color(0xFF9C6644),
      'lat': 37.9780,
      'lng': 23.7390,
    },
    // Athens - Kifisia
    {
      'name': 'Pet Paradise Kifisia',
      'type': 'Pet Shops',
      'address': 'Kassaveti 5, Kifisia',
      'postalCode': '14562',
      'area': 'Kifisia',
      'distance': '12.5 km',
      'rating': 4.8,
      'reviews': 245,
      'open': true,
      'hours': 'Open until 21:00',
      'phone': '+302106230003',
      'color': const Color(0xFFE07A5F),
      'lat': 38.0747,
      'lng': 23.8103,
    },
    {
      'name': 'Happy Paws Grooming',
      'type': 'Grooming',
      'address': 'Kolokotroni 28, Kifisia',
      'postalCode': '14562',
      'area': 'Kifisia',
      'distance': '12.8 km',
      'rating': 4.6,
      'reviews': 98,
      'open': false,
      'hours': 'Opens at 10:00',
      'phone': '+302106240004',
      'color': const Color(0xFF9C6644),
      'lat': 38.0752,
      'lng': 23.8115,
    },
    // Athens - Glyfada
    {
      'name': 'Pet World Glyfada',
      'type': 'Pet Shops',
      'address': 'Grigoriou Lampraki 15, Glyfada',
      'postalCode': '16674',
      'area': 'Glyfada',
      'distance': '15.2 km',
      'rating': 4.5,
      'reviews': 189,
      'open': true,
      'hours': 'Open until 21:30',
      'phone': '+302108940005',
      'color': const Color(0xFFE07A5F),
      'lat': 37.8660,
      'lng': 23.7540,
    },
    {
      'name': 'Fluffy Spa & Grooming',
      'type': 'Grooming',
      'address': 'Metaxa 22, Glyfada',
      'postalCode': '16675',
      'area': 'Glyfada',
      'distance': '15.5 km',
      'rating': 4.9,
      'reviews': 203,
      'open': true,
      'hours': 'Open until 20:00',
      'phone': '+302108950006',
      'color': const Color(0xFF9C6644),
      'lat': 37.8665,
      'lng': 23.7550,
    },
    // Athens - Piraeus
    {
      'name': 'Piraeus Pet Shop',
      'type': 'Pet Shops',
      'address': 'Iroon Politechniou 58, Piraeus',
      'postalCode': '18535',
      'area': 'Piraeus',
      'distance': '10.3 km',
      'rating': 4.4,
      'reviews': 167,
      'open': true,
      'hours': 'Open until 20:30',
      'phone': '+302104120007',
      'color': const Color(0xFFE07A5F),
      'lat': 37.9475,
      'lng': 23.6470,
    },
    // Athens - Marousi
    {
      'name': 'Pet Express Marousi',
      'type': 'Pet Shops',
      'address': 'Kifisias 120, Marousi',
      'postalCode': '15125',
      'area': 'Marousi',
      'distance': '9.8 km',
      'rating': 4.6,
      'reviews': 278,
      'open': true,
      'hours': 'Open until 21:00',
      'phone': '+302106800008',
      'color': const Color(0xFFE07A5F),
      'lat': 38.0350,
      'lng': 23.8020,
    },
    {
      'name': 'Premium Pet Grooming',
      'type': 'Grooming',
      'address': 'Amarousiou 45, Marousi',
      'postalCode': '15122',
      'area': 'Marousi',
      'distance': '10.1 km',
      'rating': 4.8,
      'reviews': 134,
      'open': true,
      'hours': 'Open until 19:00',
      'phone': '+302106810009',
      'color': const Color(0xFF9C6644),
      'lat': 38.0360,
      'lng': 23.8030,
    },
    // Thessaloniki
    {
      'name': 'Pet City Thessaloniki',
      'type': 'Pet Shops',
      'address': 'Tsimiski 62, Thessaloniki',
      'postalCode': '54623',
      'area': 'Thessaloniki Center',
      'distance': '500 km',
      'rating': 4.7,
      'reviews': 421,
      'open': true,
      'hours': 'Open until 21:00',
      'phone': '+302310250010',
      'color': const Color(0xFFE07A5F),
      'lat': 40.6320,
      'lng': 22.9440,
    },
    {
      'name': 'Grooming House Thessaloniki',
      'type': 'Grooming',
      'address': 'Egnatia 98, Thessaloniki',
      'postalCode': '54635',
      'area': 'Thessaloniki Center',
      'distance': '500 km',
      'rating': 4.8,
      'reviews': 187,
      'open': true,
      'hours': 'Open until 20:00',
      'phone': '+302310260011',
      'color': const Color(0xFF9C6644),
      'lat': 40.6350,
      'lng': 22.9420,
    },
    // Patras
    {
      'name': 'Pet Corner Patras',
      'type': 'Pet Shops',
      'address': 'Maizonos 35, Patras',
      'postalCode': '26221',
      'area': 'Patras Center',
      'distance': '210 km',
      'rating': 4.5,
      'reviews': 145,
      'open': true,
      'hours': 'Open until 20:30',
      'phone': '+302610220012',
      'color': const Color(0xFFE07A5F),
      'lat': 38.2466,
      'lng': 21.7346,
    },
  ];

  List<Map<String, dynamic>> get filteredLocations {
    var result = locations.toList();

    // Filter by category
    if (_selectedCategory != 0) {
      final categoryName = categories[_selectedCategory]['name'];
      result = result.where((l) => l['type'] == categoryName).toList();
    }

    // Filter by search query (name, address, area, or postal code)
    if (_searchQuery.isNotEmpty) {
      final query = _searchQuery.toLowerCase().trim();
      result = result.where((l) {
        final name = (l['name'] as String).toLowerCase();
        final address = (l['address'] as String).toLowerCase();
        final area = (l['area'] as String).toLowerCase();
        final postalCode = (l['postalCode'] as String).toLowerCase();
        return name.contains(query) ||
            address.contains(query) ||
            area.contains(query) ||
            postalCode.startsWith(query);
      }).toList();
    }

    return result;
  }

  Set<Marker> get _markers {
    final filtered = filteredLocations;
    return filtered.map((location) {
      final isPetShop = location['type'] == 'Pet Shops';
      return Marker(
        markerId: MarkerId(location['name'] as String),
        position: LatLng(location['lat'] as double, location['lng'] as double),
        icon: BitmapDescriptor.defaultMarkerWithHue(
          isPetShop ? BitmapDescriptor.hueOrange : BitmapDescriptor.hueViolet,
        ),
        infoWindow: InfoWindow(
          title: location['name'] as String,
          snippet: location['address'] as String,
        ),
        onTap: () {
          setState(() => _selectedLocation = location);
        },
      );
    }).toSet();
  }

  @override
  void initState() {
    super.initState();
    _getCurrentLocation();
  }

  Future<void> _getCurrentLocation() async {
    setState(() => _isLoadingLocation = true);

    try {
      LocationPermission permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }

      if (permission == LocationPermission.whileInUse ||
          permission == LocationPermission.always) {
        final position = await Geolocator.getCurrentPosition();
        setState(() {
          _currentLatLng = LatLng(position.latitude, position.longitude);
          _currentLocation = _getAreaFromCoordinates(position.latitude, position.longitude);
          _isLoadingLocation = false;
        });
        _mapController?.animateCamera(CameraUpdate.newLatLng(_currentLatLng));
      } else {
        setState(() => _isLoadingLocation = false);
      }
    } catch (e) {
      setState(() => _isLoadingLocation = false);
    }
  }

  String _getAreaFromCoordinates(double lat, double lng) {
    // Simple area detection for Greece
    if (lat > 40.5 && lat < 40.7 && lng > 22.8 && lng < 23.1) {
      return 'Thessaloniki, Greece';
    } else if (lat > 38.1 && lat < 38.3 && lng > 21.6 && lng < 21.8) {
      return 'Patras, Greece';
    } else if (lat > 37.8 && lat < 38.1 && lng > 23.6 && lng < 23.9) {
      return 'Athens, Greece';
    }
    return 'Greece';
  }

  @override
  Widget build(BuildContext context) {
    if (_showFullMap) {
      return _buildFullMapScreen();
    }

    return Scaffold(
      backgroundColor: const Color(0xFFF5F5F5),
      body: SafeArea(
        child: Column(
          children: [
            _buildHeader(),
            _buildSearchBar(),
            _buildCategories(),
            _buildMapPreview(),
            Expanded(child: _buildLocationsList()),
          ],
        ),
      ),
    );
  }

  Widget _buildFullMapScreen() {
    return Scaffold(
      body: Stack(
        children: [
          GoogleMap(
            initialCameraPosition: CameraPosition(
              target: _currentLatLng,
              zoom: 12,
            ),
            onMapCreated: (controller) => _mapController = controller,
            markers: _markers,
            myLocationEnabled: true,
            myLocationButtonEnabled: false,
            zoomControlsEnabled: false,
            mapToolbarEnabled: false,
          ),

          // Top bar
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: [
                  // Back button
                  GestureDetector(
                    onTap: () => setState(() {
                      _showFullMap = false;
                      _selectedLocation = null;
                    }),
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(12),
                        boxShadow: [
                          BoxShadow(
                            color: Colors.black.withValues(alpha: 0.1),
                            blurRadius: 8,
                          ),
                        ],
                      ),
                      child: const Icon(Icons.arrow_back),
                    ),
                  ),
                  const SizedBox(width: 12),

                  // Search bar
                  Expanded(
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(12),
                        boxShadow: [
                          BoxShadow(
                            color: Colors.black.withValues(alpha: 0.1),
                            blurRadius: 8,
                          ),
                        ],
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.search, color: Colors.grey),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              _searchQuery.isEmpty ? 'Search pet services...' : _searchQuery,
                              style: TextStyle(color: Colors.grey[600]),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),

          // Category chips
          Positioned(
            top: 80,
            left: 0,
            right: 0,
            child: SafeArea(
              child: SizedBox(
                height: 44,
                child: ListView.builder(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  itemCount: categories.length,
                  itemBuilder: (context, index) {
                    final isSelected = _selectedCategory == index;
                    final category = categories[index];
                    return GestureDetector(
                      onTap: () => setState(() => _selectedCategory = index),
                      child: Container(
                        margin: const EdgeInsets.only(right: 8),
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                        decoration: BoxDecoration(
                          color: isSelected ? const Color(0xFF2D6A4F) : Colors.white,
                          borderRadius: BorderRadius.circular(22),
                          boxShadow: [
                            BoxShadow(
                              color: Colors.black.withValues(alpha: 0.1),
                              blurRadius: 4,
                            ),
                          ],
                        ),
                        child: Row(
                          children: [
                            Icon(
                              category['icon'] as IconData,
                              size: 16,
                              color: isSelected ? Colors.white : Colors.grey[600],
                            ),
                            const SizedBox(width: 6),
                            Text(
                              category['name'] as String,
                              style: TextStyle(
                                color: isSelected ? Colors.white : Colors.grey[700],
                                fontWeight: isSelected ? FontWeight.w600 : FontWeight.normal,
                                fontSize: 13,
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ),
            ),
          ),

          // My location button
          Positioned(
            right: 16,
            bottom: _selectedLocation != null ? 220 : 100,
            child: GestureDetector(
              onTap: () {
                _mapController?.animateCamera(
                  CameraUpdate.newLatLngZoom(_currentLatLng, 14),
                );
              },
              child: Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.white,
                  shape: BoxShape.circle,
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.2),
                      blurRadius: 8,
                    ),
                  ],
                ),
                child: const Icon(Icons.my_location, color: Color(0xFF2D6A4F)),
              ),
            ),
          ),

          // Selected location card
          if (_selectedLocation != null)
            Positioned(
              left: 16,
              right: 16,
              bottom: 24,
              child: _buildSelectedLocationCard(_selectedLocation!),
            ),

          // Legend
          Positioned(
            left: 16,
            bottom: _selectedLocation != null ? 220 : 100,
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(12),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.1),
                    blurRadius: 8,
                  ),
                ],
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  _buildLegendItem(BitmapDescriptor.hueOrange, 'Pet Shops'),
                  const SizedBox(height: 6),
                  _buildLegendItem(BitmapDescriptor.hueViolet, 'Grooming'),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildLegendItem(double hue, String label) {
    Color markerColor;
    if (hue == BitmapDescriptor.hueOrange) {
      markerColor = Colors.orange;
    } else {
      markerColor = Colors.purple;
    }

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 12,
          height: 12,
          decoration: BoxDecoration(
            color: markerColor,
            shape: BoxShape.circle,
          ),
        ),
        const SizedBox(width: 8),
        Text(label, style: const TextStyle(fontSize: 12)),
      ],
    );
  }

  Widget _buildSelectedLocationCard(Map<String, dynamic> location) {
    final color = location['color'] as Color;
    final isOpen = location['open'] as bool;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.15),
            blurRadius: 12,
          ),
        ],
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: color.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(_getTypeIcon(location['type'] as String), color: color),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      location['name'] as String,
                      style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16),
                    ),
                    Text(
                      location['address'] as String,
                      style: TextStyle(color: Colors.grey[600], fontSize: 13),
                    ),
                  ],
                ),
              ),
              IconButton(
                icon: const Icon(Icons.close),
                onPressed: () => setState(() => _selectedLocation = null),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: isOpen ? Colors.green[50] : Colors.red[50],
                  borderRadius: BorderRadius.circular(4),
                ),
                child: Text(
                  isOpen ? 'Open' : 'Closed',
                  style: TextStyle(
                    color: isOpen ? Colors.green[700] : Colors.red[700],
                    fontSize: 12,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Icon(Icons.star, size: 14, color: Colors.amber[600]),
              Text(' ${location['rating']}', style: const TextStyle(fontSize: 12)),
              Text(' (${location['reviews']})', style: TextStyle(color: Colors.grey[400], fontSize: 12)),
              const Spacer(),
              IconButton(
                icon: const Icon(Icons.phone),
                color: color,
                onPressed: () => _makePhoneCall(location['phone'] as String),
              ),
              IconButton(
                icon: const Icon(Icons.directions),
                color: color,
                onPressed: () => _openDirections(location['address'] as String),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildHeader() {
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Text(
                      'Pet Services',
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(
                            fontWeight: FontWeight.bold,
                          ),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Row(
                  children: [
                    Icon(Icons.location_on, size: 14, color: Colors.grey[600]),
                    const SizedBox(width: 2),
                    if (_isLoadingLocation)
                      SizedBox(
                        width: 12,
                        height: 12,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.grey[600],
                        ),
                      )
                    else
                      Text(
                        _currentLocation,
                        style: TextStyle(color: Colors.grey[600], fontSize: 13),
                      ),
                  ],
                ),
              ],
            ),
          ),
          IconButton(
            icon: const Icon(Icons.my_location),
            onPressed: () {
              _getCurrentLocation();
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Updating your location...')),
              );
            },
          ),
        ],
      ),
    );
  }

  Widget _buildSearchBar() {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: TextField(
        controller: _searchController,
        onChanged: (value) => setState(() => _searchQuery = value),
        decoration: InputDecoration(
          hintText: 'Search by name, area or postal code...',
          prefixIcon: const Icon(Icons.search, color: Colors.grey),
          suffixIcon: _searchQuery.isNotEmpty
              ? IconButton(
                  icon: const Icon(Icons.clear, size: 20),
                  onPressed: () {
                    _searchController.clear();
                    setState(() => _searchQuery = '');
                  },
                )
              : null,
          filled: true,
          fillColor: Colors.white,
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(12),
            borderSide: BorderSide.none,
          ),
          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        ),
      ),
    );
  }

  Widget _buildCategories() {
    return SizedBox(
      height: 60,
      child: ListView.builder(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.all(16),
        itemCount: categories.length,
        itemBuilder: (context, index) {
          final isSelected = _selectedCategory == index;
          final category = categories[index];
          return GestureDetector(
            onTap: () => setState(() => _selectedCategory = index),
            child: Container(
              margin: const EdgeInsets.only(right: 8),
              padding: const EdgeInsets.symmetric(horizontal: 16),
              decoration: BoxDecoration(
                color: isSelected ? const Color(0xFF2D6A4F) : Colors.white,
                borderRadius: BorderRadius.circular(22),
              ),
              child: Row(
                children: [
                  Icon(
                    category['icon'] as IconData,
                    size: 18,
                    color: isSelected ? Colors.white : Colors.grey[600],
                  ),
                  const SizedBox(width: 6),
                  Text(
                    category['name'] as String,
                    style: TextStyle(
                      color: isSelected ? Colors.white : Colors.grey[700],
                      fontWeight: isSelected ? FontWeight.w600 : FontWeight.normal,
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _buildMapPreview() {
    return Container(
      height: 180,
      margin: const EdgeInsets.symmetric(horizontal: 16),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.1),
            blurRadius: 8,
          ),
        ],
      ),
      clipBehavior: Clip.antiAlias,
      child: Stack(
        children: [
          GoogleMap(
            initialCameraPosition: CameraPosition(
              target: _currentLatLng,
              zoom: 11,
            ),
            onMapCreated: (controller) => _mapController = controller,
            markers: _markers,
            myLocationEnabled: true,
            myLocationButtonEnabled: false,
            zoomControlsEnabled: false,
            mapToolbarEnabled: false,
            scrollGesturesEnabled: false,
            zoomGesturesEnabled: false,
            rotateGesturesEnabled: false,
            tiltGesturesEnabled: false,
            onTap: (_) => setState(() => _showFullMap = true),
          ),

          // Expand button
          Positioned(
            bottom: 10,
            right: 10,
            child: GestureDetector(
              onTap: () => setState(() => _showFullMap = true),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(20),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.2),
                      blurRadius: 4,
                    ),
                  ],
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.fullscreen, size: 16),
                    const SizedBox(width: 4),
                    Text(
                      'Expand Map',
                      style: TextStyle(fontSize: 12, color: Colors.grey[700]),
                    ),
                  ],
                ),
              ),
            ),
          ),

          // Location count
          Positioned(
            top: 10,
            left: 10,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              decoration: BoxDecoration(
                color: const Color(0xFF2D6A4F),
                borderRadius: BorderRadius.circular(20),
              ),
              child: Text(
                '${filteredLocations.length} locations',
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 12,
                  fontWeight: FontWeight.w500,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildLocationsList() {
    final locations = filteredLocations;

    if (locations.isEmpty) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.search_off, size: 64, color: Colors.grey[300]),
            const SizedBox(height: 16),
            Text(
              'No locations found',
              style: TextStyle(
                color: Colors.grey[600],
                fontSize: 16,
                fontWeight: FontWeight.w500,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              'Try adjusting your search or filters',
              style: TextStyle(color: Colors.grey[400], fontSize: 14),
            ),
          ],
        ),
      );
    }

    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: locations.length,
      itemBuilder: (context, index) {
        final location = locations[index];
        return _buildLocationCard(location);
      },
    );
  }

  Widget _buildLocationCard(Map<String, dynamic> location) {
    final color = location['color'] as Color;
    final isOpen = location['open'] as bool;

    return GestureDetector(
      onTap: () {
        final lat = location['lat'] as double;
        final lng = location['lng'] as double;
        _mapController?.animateCamera(
          CameraUpdate.newLatLngZoom(LatLng(lat, lng), 15),
        );
        setState(() {
          _showFullMap = true;
          _selectedLocation = location;
        });
      },
      child: Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
        ),
        child: Column(
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: color.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(_getTypeIcon(location['type'] as String), color: color),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        location['name'] as String,
                        style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15),
                      ),
                      Text(
                        location['address'] as String,
                        style: TextStyle(color: Colors.grey[600], fontSize: 13),
                      ),
                      Row(
                        children: [
                          Icon(Icons.local_post_office, size: 12, color: Colors.grey[400]),
                          const SizedBox(width: 4),
                          Text(
                            location['postalCode'] as String,
                            style: TextStyle(color: Colors.grey[500], fontSize: 12),
                          ),
                          const SizedBox(width: 8),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                            decoration: BoxDecoration(
                              color: Colors.grey[100],
                              borderRadius: BorderRadius.circular(4),
                            ),
                            child: Text(
                              location['area'] as String,
                              style: TextStyle(color: Colors.grey[600], fontSize: 11),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      location['distance'] as String,
                      style: TextStyle(color: color, fontWeight: FontWeight.w600, fontSize: 13),
                    ),
                    Row(
                      children: [
                        Icon(Icons.star, size: 14, color: Colors.amber[600]),
                        Text(
                          ' ${location['rating']}',
                          style: const TextStyle(fontSize: 12),
                        ),
                      ],
                    ),
                    Text(
                      '(${location['reviews']})',
                      style: TextStyle(color: Colors.grey[400], fontSize: 10),
                    ),
                  ],
                ),
              ],
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(
                    color: isOpen ? Colors.green[50] : Colors.red[50],
                    borderRadius: BorderRadius.circular(4),
                  ),
                  child: Text(
                    isOpen ? 'Open' : 'Closed',
                    style: TextStyle(
                      color: isOpen ? Colors.green[700] : Colors.red[700],
                      fontSize: 12,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Text(
                  location['hours'] as String,
                  style: TextStyle(color: Colors.grey[600], fontSize: 12),
                ),
                const Spacer(),
                IconButton(
                  icon: const Icon(Icons.phone, size: 20),
                  color: color,
                  onPressed: () => _makePhoneCall(location['phone'] as String),
                ),
                IconButton(
                  icon: const Icon(Icons.directions, size: 20),
                  color: color,
                  onPressed: () => _openDirections(location['address'] as String),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  IconData _getTypeIcon(String type) {
    switch (type) {
      case 'Pet Shops':
        return Icons.store;
      case 'Grooming':
        return Icons.content_cut;
      default:
        return Icons.location_on;
    }
  }

  Future<void> _makePhoneCall(String phone) async {
    final uri = Uri.parse('tel:$phone');
    if (await canLaunchUrl(uri)) {
      await launchUrl(uri);
    }
  }

  Future<void> _openDirections(String address) async {
    final fullAddress = '$address, Greece';
    final uri = Uri.parse('https://www.google.com/maps/search/?api=1&query=${Uri.encodeComponent(fullAddress)}');
    if (await canLaunchUrl(uri)) {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    }
  }

  @override
  void dispose() {
    _searchController.dispose();
    _mapController?.dispose();
    super.dispose();
  }
}
