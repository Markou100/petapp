import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'dart:convert';
import 'product_detail_screen.dart';
import 'favorites_screen.dart';

class MarketplaceScreen extends StatefulWidget {
  const MarketplaceScreen({super.key});

  @override
  State<MarketplaceScreen> createState() => _MarketplaceScreenState();
}

class _MarketplaceScreenState extends State<MarketplaceScreen> {
  int _selectedCategory = 0;
  String _searchQuery = '';
  final _searchController = TextEditingController();
  Set<String> _favoriteIds = {};

  final categories = [
    {'name': 'All', 'icon': Icons.apps},
    {'name': 'Food', 'icon': Icons.restaurant},
    {'name': 'Toys', 'icon': Icons.toys},
    {'name': 'Health', 'icon': Icons.medical_services},
    {'name': 'Grooming', 'icon': Icons.content_cut},
    {'name': 'Accessories', 'icon': Icons.pets},
  ];

  // Greek pet stores with products
  final stores = [
    {
      'id': 'store1',
      'name': 'Pet City',
      'postalCode': '10563',
      'area': 'Athens Center',
    },
    {
      'id': 'store2',
      'name': 'Zoo Center',
      'postalCode': '14562',
      'area': 'Kifisia',
    },
    {
      'id': 'store3',
      'name': 'Pet Paradise',
      'postalCode': '16674',
      'area': 'Glyfada',
    },
    {
      'id': 'store4',
      'name': 'Animal House',
      'postalCode': '54623',
      'area': 'Thessaloniki',
    },
    {
      'id': 'store5',
      'name': 'Happy Pet',
      'postalCode': '15125',
      'area': 'Marousi',
    },
  ];

  final products = [
    // Food
    {
      'id': '1',
      'name': 'Royal Canin Adult Dog',
      'brand': 'Royal Canin',
      'price': 45.90,
      'originalPrice': 52.90,
      'discount': 13,
      'rating': 4.8,
      'reviews': 256,
      'image': 'food',
      'category': 'Food',
      'storeId': 'store1',
      'postalCode': '10563',
      'area': 'Athens Center',
    },
    {
      'id': '2',
      'name': 'Purina Pro Plan',
      'brand': 'Purina',
      'price': 38.50,
      'originalPrice': null,
      'discount': 0,
      'rating': 4.7,
      'reviews': 189,
      'image': 'food',
      'category': 'Food',
      'storeId': 'store2',
      'postalCode': '14562',
      'area': 'Kifisia',
    },
    {
      'id': '3',
      'name': 'Hills Science Diet',
      'brand': 'Hills',
      'price': 49.90,
      'originalPrice': 59.90,
      'discount': 17,
      'rating': 4.9,
      'reviews': 312,
      'image': 'food',
      'category': 'Food',
      'storeId': 'store3',
      'postalCode': '16674',
      'area': 'Glyfada',
    },
    {
      'id': '4',
      'name': 'Whiskas Adult Cat',
      'brand': 'Whiskas',
      'price': 12.90,
      'originalPrice': null,
      'discount': 0,
      'rating': 4.5,
      'reviews': 145,
      'image': 'food',
      'category': 'Food',
      'storeId': 'store4',
      'postalCode': '54623',
      'area': 'Thessaloniki',
    },
    // Toys
    {
      'id': '5',
      'name': 'Kong Classic Dog Toy',
      'brand': 'Kong',
      'price': 14.90,
      'originalPrice': 18.90,
      'discount': 21,
      'rating': 4.8,
      'reviews': 423,
      'image': 'toy',
      'category': 'Toys',
      'storeId': 'store1',
      'postalCode': '10563',
      'area': 'Athens Center',
    },
    {
      'id': '6',
      'name': 'Interactive Feather Toy',
      'brand': 'Catit',
      'price': 9.90,
      'originalPrice': null,
      'discount': 0,
      'rating': 4.6,
      'reviews': 98,
      'image': 'toy',
      'category': 'Toys',
      'storeId': 'store5',
      'postalCode': '15125',
      'area': 'Marousi',
    },
    // Health
    {
      'id': '7',
      'name': 'Frontline Plus',
      'brand': 'Frontline',
      'price': 28.50,
      'originalPrice': 34.90,
      'discount': 18,
      'rating': 4.9,
      'reviews': 567,
      'image': 'health',
      'category': 'Health',
      'storeId': 'store2',
      'postalCode': '14562',
      'area': 'Kifisia',
    },
    {
      'id': '8',
      'name': 'Seresto Collar',
      'brand': 'Bayer',
      'price': 42.90,
      'originalPrice': null,
      'discount': 0,
      'rating': 4.7,
      'reviews': 234,
      'image': 'health',
      'category': 'Health',
      'storeId': 'store3',
      'postalCode': '16674',
      'area': 'Glyfada',
    },
    // Grooming
    {
      'id': '9',
      'name': 'FURminator Brush',
      'brand': 'FURminator',
      'price': 24.90,
      'originalPrice': 32.90,
      'discount': 24,
      'rating': 4.8,
      'reviews': 345,
      'image': 'grooming',
      'category': 'Grooming',
      'storeId': 'store1',
      'postalCode': '10563',
      'area': 'Athens Center',
    },
    {
      'id': '10',
      'name': 'Pet Shampoo Natural',
      'brand': 'Earthbath',
      'price': 11.90,
      'originalPrice': null,
      'discount': 0,
      'rating': 4.6,
      'reviews': 178,
      'image': 'grooming',
      'category': 'Grooming',
      'storeId': 'store4',
      'postalCode': '54623',
      'area': 'Thessaloniki',
    },
    // Accessories
    {
      'id': '11',
      'name': 'Leather Dog Collar',
      'brand': 'Hunter',
      'price': 22.90,
      'originalPrice': 29.90,
      'discount': 23,
      'rating': 4.7,
      'reviews': 267,
      'image': 'accessory',
      'category': 'Accessories',
      'storeId': 'store5',
      'postalCode': '15125',
      'area': 'Marousi',
    },
    {
      'id': '12',
      'name': 'Retractable Leash 5m',
      'brand': 'Flexi',
      'price': 19.90,
      'originalPrice': null,
      'discount': 0,
      'rating': 4.5,
      'reviews': 156,
      'image': 'accessory',
      'category': 'Accessories',
      'storeId': 'store2',
      'postalCode': '14562',
      'area': 'Kifisia',
    },
  ];

  List<Map<String, dynamic>> get filteredProducts {
    var result = products.toList();

    // Filter by category
    if (_selectedCategory != 0) {
      final categoryName = categories[_selectedCategory]['name'];
      result = result.where((p) => p['category'] == categoryName).toList();
    }

    // Filter by search query (name, brand, area, or postal code)
    if (_searchQuery.isNotEmpty) {
      final query = _searchQuery.toLowerCase().trim();
      result = result.where((p) {
        final name = (p['name'] as String).toLowerCase();
        final brand = (p['brand'] as String).toLowerCase();
        final area = (p['area'] as String).toLowerCase();
        final postalCode = (p['postalCode'] as String).toLowerCase();
        return name.contains(query) ||
            brand.contains(query) ||
            area.contains(query) ||
            postalCode.startsWith(query);
      }).toList();
    }

    return result;
  }

  List<Map<String, dynamic>> get discountedProducts {
    return products.where((p) => (p['discount'] as int) > 0).toList();
  }

  @override
  void initState() {
    super.initState();
    _loadFavorites();
  }

  Future<void> _loadFavorites() async {
    final prefs = await SharedPreferences.getInstance();
    final favoritesJson = prefs.getString('favorite_products') ?? '[]';
    final List<dynamic> favoritesList = json.decode(favoritesJson);
    setState(() {
      _favoriteIds = favoritesList.map((e) => e.toString()).toSet();
    });
  }

  Future<void> _toggleFavorite(String productId) async {
    final prefs = await SharedPreferences.getInstance();
    setState(() {
      if (_favoriteIds.contains(productId)) {
        _favoriteIds.remove(productId);
      } else {
        _favoriteIds.add(productId);
      }
    });
    await prefs.setString('favorite_products', json.encode(_favoriteIds.toList()));

    if (_favoriteIds.contains(productId)) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Added to favorites! You will be notified of discounts.'),
            duration: Duration(seconds: 2),
          ),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF5F5F5),
      body: SafeArea(
        child: Column(
          children: [
            _buildHeader(),
            _buildSearchBar(),
            _buildCategories(),
            Expanded(child: _buildProductGrid()),
          ],
        ),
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
                Text(
                  'Marketplace',
                  style: Theme.of(context).textTheme.titleLarge?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                ),
                Text(
                  'Find the best for your pet',
                  style: TextStyle(color: Colors.grey[600], fontSize: 13),
                ),
              ],
            ),
          ),
          Stack(
            children: [
              IconButton(
                icon: const Icon(Icons.local_offer_outlined),
                onPressed: () => _showDiscountsSheet(),
                tooltip: 'Discounts',
              ),
              if (discountedProducts.isNotEmpty)
                Positioned(
                  right: 6,
                  top: 6,
                  child: Container(
                    padding: const EdgeInsets.all(4),
                    decoration: const BoxDecoration(
                      color: Colors.red,
                      shape: BoxShape.circle,
                    ),
                    child: Text(
                      '${discountedProducts.length}',
                      style: const TextStyle(color: Colors.white, fontSize: 10),
                    ),
                  ),
                ),
            ],
          ),
          IconButton(
            icon: const Icon(Icons.favorite_outline),
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(
                builder: (_) => FavoritesScreen(
                  favoriteIds: _favoriteIds,
                  products: products,
                  onToggleFavorite: _toggleFavorite,
                ),
              ),
            ),
            tooltip: 'Favorites & Notifications',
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
          hintText: 'Search by name, brand, area or postal code...',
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

  Widget _buildProductGrid() {
    final products = filteredProducts;

    if (products.isEmpty) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.search_off, size: 64, color: Colors.grey[300]),
            const SizedBox(height: 16),
            Text(
              'No products found',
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

    return GridView.builder(
      padding: const EdgeInsets.all(16),
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 2,
        childAspectRatio: 0.68,
        crossAxisSpacing: 12,
        mainAxisSpacing: 12,
      ),
      itemCount: products.length,
      itemBuilder: (context, index) {
        final product = products[index];
        return _buildProductCard(product);
      },
    );
  }

  Widget _buildProductCard(Map<String, dynamic> product) {
    final colors = {
      'food': const Color(0xFF2D6A4F),
      'toy': const Color(0xFFE07A5F),
      'health': const Color(0xFF3D5A80),
      'grooming': const Color(0xFF9C6644),
      'accessory': const Color(0xFF6B705C),
    };

    final discount = product['discount'] as int;
    final isFavorite = _favoriteIds.contains(product['id']);

    return GestureDetector(
      onTap: () => Navigator.push(
        context,
        MaterialPageRoute(builder: (_) => ProductDetailScreen(product: product)),
      ),
      child: Container(
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              flex: 3,
              child: Stack(
                children: [
                  Container(
                    decoration: BoxDecoration(
                      color: (colors[product['image']] ?? Colors.grey).withOpacity(0.1),
                      borderRadius: const BorderRadius.vertical(top: Radius.circular(12)),
                    ),
                    child: Center(
                      child: Icon(
                        _getProductIcon(product['image'] as String),
                        size: 48,
                        color: colors[product['image']] ?? Colors.grey,
                      ),
                    ),
                  ),
                  // Discount badge
                  if (discount > 0)
                    Positioned(
                      top: 8,
                      left: 8,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                        decoration: BoxDecoration(
                          color: Colors.red,
                          borderRadius: BorderRadius.circular(4),
                        ),
                        child: Text(
                          '-$discount%',
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 11,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                    ),
                  // Favorite button
                  Positioned(
                    top: 4,
                    right: 4,
                    child: GestureDetector(
                      onTap: () => _toggleFavorite(product['id'] as String),
                      child: Container(
                        padding: const EdgeInsets.all(6),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          shape: BoxShape.circle,
                          boxShadow: [
                            BoxShadow(
                              color: Colors.black.withOpacity(0.1),
                              blurRadius: 4,
                            ),
                          ],
                        ),
                        child: Icon(
                          isFavorite ? Icons.favorite : Icons.favorite_border,
                          size: 18,
                          color: isFavorite ? Colors.red : Colors.grey,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              flex: 3,
              child: Padding(
                padding: const EdgeInsets.all(10),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      product['name'] as String,
                      style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    Text(
                      product['brand'] as String,
                      style: TextStyle(color: Colors.grey[600], fontSize: 11),
                    ),
                    const SizedBox(height: 2),
                    // Area tag
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                      decoration: BoxDecoration(
                        color: Colors.grey[100],
                        borderRadius: BorderRadius.circular(4),
                      ),
                      child: Text(
                        product['area'] as String,
                        style: TextStyle(color: Colors.grey[600], fontSize: 9),
                      ),
                    ),
                    const Spacer(),
                    Row(
                      children: [
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            if (product['originalPrice'] != null)
                              Text(
                                '${product['originalPrice']}',
                                style: TextStyle(
                                  fontSize: 10,
                                  color: Colors.grey[400],
                                  decoration: TextDecoration.lineThrough,
                                ),
                              ),
                            Text(
                              '${product['price']}',
                              style: TextStyle(
                                fontWeight: FontWeight.bold,
                                color: discount > 0 ? Colors.red : const Color(0xFF2D6A4F),
                              ),
                            ),
                          ],
                        ),
                        const Spacer(),
                        Icon(Icons.star, size: 14, color: Colors.amber[600]),
                        Text(
                          ' ${product['rating']}',
                          style: const TextStyle(fontSize: 12),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _showDiscountsSheet() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (context) => DraggableScrollableSheet(
        initialChildSize: 0.7,
        minChildSize: 0.5,
        maxChildSize: 0.9,
        expand: false,
        builder: (context, scrollController) => Column(
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              child: Column(
                children: [
                  Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: Colors.grey[300],
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      const Icon(Icons.local_offer, color: Colors.red),
                      const SizedBox(width: 8),
                      const Text(
                        'Current Discounts',
                        style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                      ),
                      const Spacer(),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                        decoration: BoxDecoration(
                          color: Colors.red[50],
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          '${discountedProducts.length} offers',
                          style: TextStyle(color: Colors.red[700], fontSize: 12),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            Expanded(
              child: ListView.builder(
                controller: scrollController,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                itemCount: discountedProducts.length,
                itemBuilder: (context, index) {
                  final product = discountedProducts[index];
                  return _buildDiscountItem(product);
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildDiscountItem(Map<String, dynamic> product) {
    final colors = {
      'food': const Color(0xFF2D6A4F),
      'toy': const Color(0xFFE07A5F),
      'health': const Color(0xFF3D5A80),
      'grooming': const Color(0xFF9C6644),
      'accessory': const Color(0xFF6B705C),
    };

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        children: [
          Container(
            width: 60,
            height: 60,
            decoration: BoxDecoration(
              color: (colors[product['image']] ?? Colors.grey).withOpacity(0.1),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Center(
              child: Icon(
                _getProductIcon(product['image'] as String),
                color: colors[product['image']] ?? Colors.grey,
              ),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  product['name'] as String,
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
                Text(
                  product['area'] as String,
                  style: TextStyle(color: Colors.grey[600], fontSize: 12),
                ),
                Row(
                  children: [
                    Text(
                      '${product['originalPrice']}',
                      style: TextStyle(
                        fontSize: 12,
                        color: Colors.grey[400],
                        decoration: TextDecoration.lineThrough,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      '${product['price']}',
                      style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        color: Colors.red,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            decoration: BoxDecoration(
              color: Colors.red,
              borderRadius: BorderRadius.circular(8),
            ),
            child: Text(
              '-${product['discount']}%',
              style: const TextStyle(
                color: Colors.white,
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
        ],
      ),
    );
  }

  IconData _getProductIcon(String type) {
    switch (type) {
      case 'food':
        return Icons.restaurant;
      case 'toy':
        return Icons.toys;
      case 'health':
        return Icons.medical_services;
      case 'grooming':
        return Icons.content_cut;
      case 'accessory':
        return Icons.pets;
      default:
        return Icons.shopping_bag;
    }
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }
}
