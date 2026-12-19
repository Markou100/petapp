import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

class FavoritesScreen extends StatefulWidget {
  final Set<String> favoriteIds;
  final List<Map<String, dynamic>> products;
  final Function(String) onToggleFavorite;

  const FavoritesScreen({
    super.key,
    required this.favoriteIds,
    required this.products,
    required this.onToggleFavorite,
  });

  @override
  State<FavoritesScreen> createState() => _FavoritesScreenState();
}

class _FavoritesScreenState extends State<FavoritesScreen> {
  bool _discountNotificationsEnabled = true;
  String? _notificationPostalCode;
  final _postalCodeController = TextEditingController();

  @override
  void initState() {
    super.initState();
    _loadSettings();
  }

  Future<void> _loadSettings() async {
    final prefs = await SharedPreferences.getInstance();
    setState(() {
      _discountNotificationsEnabled = prefs.getBool('discount_notifications') ?? true;
      _notificationPostalCode = prefs.getString('notification_postal_code');
      if (_notificationPostalCode != null) {
        _postalCodeController.text = _notificationPostalCode!;
      }
    });
  }

  Future<void> _saveSettings() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool('discount_notifications', _discountNotificationsEnabled);
    if (_notificationPostalCode != null && _notificationPostalCode!.isNotEmpty) {
      await prefs.setString('notification_postal_code', _notificationPostalCode!);
    } else {
      await prefs.remove('notification_postal_code');
    }
  }

  List<Map<String, dynamic>> get favoriteProducts {
    return widget.products
        .where((p) => widget.favoriteIds.contains(p['id']))
        .toList();
  }

  List<Map<String, dynamic>> get favoriteProductsWithDiscounts {
    var result = favoriteProducts.where((p) => (p['discount'] as int) > 0).toList();

    // Filter by postal code if set
    if (_notificationPostalCode != null && _notificationPostalCode!.isNotEmpty) {
      result = result.where((p) {
        final postalCode = p['postalCode'] as String;
        return postalCode.startsWith(_notificationPostalCode!);
      }).toList();
    }

    return result;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF5F5F5),
      appBar: AppBar(
        title: const Text('Favorites & Notifications'),
        backgroundColor: Colors.white,
        foregroundColor: Colors.black87,
        elevation: 0,
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _buildNotificationSettings(),
          const SizedBox(height: 24),
          _buildDiscountAlerts(),
          const SizedBox(height: 24),
          _buildFavoriteProducts(),
        ],
      ),
    );
  }

  Widget _buildNotificationSettings() {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: const Color(0xFF2D6A4F).withOpacity(0.1),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: const Icon(Icons.notifications_active, color: Color(0xFF2D6A4F)),
              ),
              const SizedBox(width: 12),
              const Expanded(
                child: Text(
                  'Discount Notifications',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                ),
              ),
              Switch(
                value: _discountNotificationsEnabled,
                onChanged: (value) {
                  setState(() => _discountNotificationsEnabled = value);
                  _saveSettings();
                },
                activeColor: const Color(0xFF2D6A4F),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            'Get notified when your favorite products go on sale',
            style: TextStyle(color: Colors.grey[600], fontSize: 13),
          ),
          const SizedBox(height: 16),
          const Text(
            'Filter by postal code',
            style: TextStyle(fontWeight: FontWeight.w500, fontSize: 14),
          ),
          const SizedBox(height: 8),
          TextField(
            controller: _postalCodeController,
            keyboardType: TextInputType.number,
            decoration: InputDecoration(
              hintText: 'Enter your postal code (e.g., 145)',
              hintStyle: TextStyle(fontSize: 13, color: Colors.grey[400]),
              prefixIcon: Icon(Icons.local_post_office, color: Colors.grey[500], size: 20),
              filled: true,
              fillColor: Colors.grey[50],
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(12),
                borderSide: BorderSide.none,
              ),
              contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
            ),
            onChanged: (value) {
              setState(() => _notificationPostalCode = value.isEmpty ? null : value);
              _saveSettings();
            },
          ),
          const SizedBox(height: 8),
          Text(
            'Only receive notifications from stores in your area',
            style: TextStyle(color: Colors.grey[500], fontSize: 12),
          ),
        ],
      ),
    );
  }

  Widget _buildDiscountAlerts() {
    final discounts = favoriteProductsWithDiscounts;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: Colors.red.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: const Icon(Icons.local_offer, color: Colors.red),
              ),
              const SizedBox(width: 12),
              const Expanded(
                child: Text(
                  'Active Discounts on Favorites',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                ),
              ),
              if (discounts.isNotEmpty)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(
                    color: Colors.red,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    '${discounts.length}',
                    style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.bold),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 16),
          if (discounts.isEmpty)
            Container(
              padding: const EdgeInsets.all(24),
              child: Column(
                children: [
                  Icon(Icons.check_circle_outline, size: 48, color: Colors.grey[300]),
                  const SizedBox(height: 12),
                  Text(
                    'No discounts on favorites',
                    style: TextStyle(color: Colors.grey[600], fontWeight: FontWeight.w500),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'We\'ll notify you when deals are available',
                    style: TextStyle(color: Colors.grey[400], fontSize: 12),
                  ),
                ],
              ),
            )
          else
            ...discounts.map((product) => _buildDiscountAlert(product)),
        ],
      ),
    );
  }

  Widget _buildDiscountAlert(Map<String, dynamic> product) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.red[50],
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Colors.red.withOpacity(0.2)),
      ),
      child: Row(
        children: [
          Container(
            width: 50,
            height: 50,
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(8),
            ),
            child: Center(
              child: Icon(
                _getProductIcon(product['image'] as String),
                color: const Color(0xFF2D6A4F),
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
                  style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                Text(
                  product['area'] as String,
                  style: TextStyle(color: Colors.grey[600], fontSize: 11),
                ),
                Row(
                  children: [
                    Text(
                      '${product['originalPrice']}',
                      style: TextStyle(
                        fontSize: 11,
                        color: Colors.grey[400],
                        decoration: TextDecoration.lineThrough,
                      ),
                    ),
                    const SizedBox(width: 6),
                    Text(
                      '${product['price']}',
                      style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        color: Colors.red,
                        fontSize: 14,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            decoration: BoxDecoration(
              color: Colors.red,
              borderRadius: BorderRadius.circular(6),
            ),
            child: Text(
              '-${product['discount']}%',
              style: const TextStyle(
                color: Colors.white,
                fontWeight: FontWeight.bold,
                fontSize: 12,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildFavoriteProducts() {
    final favorites = favoriteProducts;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            const Icon(Icons.favorite, color: Colors.red, size: 20),
            const SizedBox(width: 8),
            Text(
              'My Favorites (${favorites.length})',
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
            ),
          ],
        ),
        const SizedBox(height: 12),
        if (favorites.isEmpty)
          Container(
            padding: const EdgeInsets.all(32),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
            ),
            child: Center(
              child: Column(
                children: [
                  Icon(Icons.favorite_border, size: 64, color: Colors.grey[300]),
                  const SizedBox(height: 16),
                  Text(
                    'No favorites yet',
                    style: TextStyle(
                      color: Colors.grey[600],
                      fontSize: 16,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Add products to favorites to track discounts',
                    style: TextStyle(color: Colors.grey[400], fontSize: 13),
                    textAlign: TextAlign.center,
                  ),
                ],
              ),
            ),
          )
        else
          ...favorites.map((product) => _buildFavoriteItem(product)),
      ],
    );
  }

  Widget _buildFavoriteItem(Map<String, dynamic> product) {
    final colors = {
      'food': const Color(0xFF2D6A4F),
      'toy': const Color(0xFFE07A5F),
      'health': const Color(0xFF3D5A80),
      'grooming': const Color(0xFF9C6644),
      'accessory': const Color(0xFF6B705C),
    };
    final discount = product['discount'] as int;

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
            child: Stack(
              children: [
                Center(
                  child: Icon(
                    _getProductIcon(product['image'] as String),
                    color: colors[product['image']] ?? Colors.grey,
                  ),
                ),
                if (discount > 0)
                  Positioned(
                    top: 0,
                    right: 0,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
                      decoration: BoxDecoration(
                        color: Colors.red,
                        borderRadius: BorderRadius.circular(4),
                      ),
                      child: Text(
                        '-$discount%',
                        style: const TextStyle(color: Colors.white, fontSize: 8, fontWeight: FontWeight.bold),
                      ),
                    ),
                  ),
              ],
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
                  '${product['brand']} - ${product['area']}',
                  style: TextStyle(color: Colors.grey[600], fontSize: 12),
                ),
                Row(
                  children: [
                    if (product['originalPrice'] != null) ...[
                      Text(
                        '${product['originalPrice']}',
                        style: TextStyle(
                          fontSize: 12,
                          color: Colors.grey[400],
                          decoration: TextDecoration.lineThrough,
                        ),
                      ),
                      const SizedBox(width: 6),
                    ],
                    Text(
                      '${product['price']}',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        color: discount > 0 ? Colors.red : const Color(0xFF2D6A4F),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          IconButton(
            icon: const Icon(Icons.favorite, color: Colors.red),
            onPressed: () {
              widget.onToggleFavorite(product['id'] as String);
              setState(() {});
            },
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
    _postalCodeController.dispose();
    super.dispose();
  }
}
