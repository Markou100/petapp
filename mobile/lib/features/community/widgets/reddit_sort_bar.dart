import 'package:flutter/material.dart';
import 'reddit_post_card.dart';

class RedditSortBar extends StatelessWidget {
  final String sortBy;
  final Function(String) onSortChanged;
  final bool isCompactView;
  final VoidCallback onToggleView;

  const RedditSortBar({
    super.key,
    required this.sortBy,
    required this.onSortChanged,
    required this.isCompactView,
    required this.onToggleView,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: Colors.white,
        border: Border(
          bottom: BorderSide(color: RedditColors.divider, width: 1),
        ),
      ),
      child: Row(
        children: [
          // Sort options
          _buildSortChip('Hot', 'hot', Icons.local_fire_department),
          const SizedBox(width: 8),
          _buildSortChip('New', 'new', Icons.fiber_new),
          const SizedBox(width: 8),
          _buildSortChip('Top', 'top', Icons.trending_up),

          const Spacer(),

          // View toggle
          GestureDetector(
            onTap: onToggleView,
            child: Container(
              padding: const EdgeInsets.all(6),
              decoration: BoxDecoration(
                color: RedditColors.divider,
                borderRadius: BorderRadius.circular(4),
              ),
              child: Icon(
                isCompactView ? Icons.view_agenda : Icons.view_stream,
                size: 20,
                color: RedditColors.secondaryText,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSortChip(String label, String value, IconData icon) {
    final isSelected = sortBy == value;

    return GestureDetector(
      onTap: () => onSortChanged(value),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        decoration: BoxDecoration(
          color: isSelected
              ? RedditColors.upvote.withValues(alpha: 0.1)
              : Colors.transparent,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(
            color: isSelected ? RedditColors.upvote : Colors.transparent,
            width: 1,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              icon,
              size: 16,
              color: isSelected ? RedditColors.upvote : RedditColors.secondaryText,
            ),
            const SizedBox(width: 4),
            Text(
              label,
              style: TextStyle(
                fontSize: 13,
                fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
                color: isSelected ? RedditColors.upvote : RedditColors.secondaryText,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class RedditCategoryBar extends StatelessWidget {
  final List<Map<String, dynamic>> categories;
  final String? selectedCategoryId;
  final Function(String?) onCategoryChanged;

  const RedditCategoryBar({
    super.key,
    required this.categories,
    required this.selectedCategoryId,
    required this.onCategoryChanged,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 44,
      decoration: BoxDecoration(
        color: Colors.white,
        border: Border(
          bottom: BorderSide(color: RedditColors.divider, width: 1),
        ),
      ),
      child: ListView.builder(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        itemCount: categories.length + 1,
        itemBuilder: (context, index) {
          if (index == 0) {
            return _buildCategoryChip(
              context,
              'All',
              null,
              Icons.home_outlined,
              '#FF4500',
            );
          }

          final category = categories[index - 1];
          return _buildCategoryChip(
            context,
            category['name'],
            category['id'],
            _getCategoryIcon(category['icon']),
            category['color'],
          );
        },
      ),
    );
  }

  Widget _buildCategoryChip(
    BuildContext context,
    String name,
    String? categoryId,
    IconData icon,
    String? colorHex,
  ) {
    final isSelected = selectedCategoryId == categoryId;
    final color = _parseColor(colorHex);

    return GestureDetector(
      onTap: () => onCategoryChanged(categoryId),
      child: Container(
        margin: const EdgeInsets.only(right: 8),
        padding: const EdgeInsets.symmetric(horizontal: 12),
        decoration: BoxDecoration(
          color: isSelected ? color : Colors.grey.shade100,
          borderRadius: BorderRadius.circular(20),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              icon,
              size: 16,
              color: isSelected ? Colors.white : color,
            ),
            const SizedBox(width: 6),
            Text(
              name,
              style: TextStyle(
                fontSize: 13,
                fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
                color: isSelected ? Colors.white : RedditColors.primaryText,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Color _parseColor(String? hex) {
    if (hex == null || hex.isEmpty) return RedditColors.upvote;
    hex = hex.replaceAll('#', '');
    if (hex.length == 6) {
      return Color(int.parse('FF$hex', radix: 16));
    }
    return RedditColors.upvote;
  }

  IconData _getCategoryIcon(String? iconName) {
    switch (iconName) {
      case 'pets':
        return Icons.pets;
      case 'health_and_safety':
        return Icons.health_and_safety;
      case 'school':
        return Icons.school;
      case 'event':
        return Icons.event;
      case 'favorite':
        return Icons.favorite;
      case 'search':
        return Icons.search;
      case 'forum':
        return Icons.forum;
      default:
        return Icons.tag;
    }
  }
}
