import 'package:flutter/material.dart';
import '../../../core/api_client.dart';
import '../post_detail_screen.dart';
import '../community_profile_screen.dart';

// Reddit-inspired color palette
class RedditColors {
  static const upvote = Color(0xFF2D6A4F);
  static const downvote = Color(0xFF7193FF);
  static const neutral = Color(0xFF878A8C);
  static const cardBackground = Colors.white;
  static const darkCardBackground = Color(0xFF1A1A1B);
  static const lightBackground = Color(0xFFDAE0E6);
  static const darkBackground = Color(0xFF030303);
  static const primaryText = Color(0xFF1C1C1C);
  static const secondaryText = Color(0xFF787C7E);
  static const linkText = Color(0xFF0079D3);
  static const divider = Color(0xFFEDEFF1);
}

class RedditPostCard extends StatelessWidget {
  final Map<String, dynamic> post;
  final Function(String vote) onVote;
  final VoidCallback onRefresh;
  final VoidCallback? onBookmark;
  final VoidCallback? onJoinCommunity;
  final bool isCompact;
  final bool showJoinButton;
  final bool hasJoinedCommunity;

  const RedditPostCard({
    super.key,
    required this.post,
    required this.onVote,
    required this.onRefresh,
    this.onBookmark,
    this.onJoinCommunity,
    this.isCompact = false,
    this.showJoinButton = false,
    this.hasJoinedCommunity = false,
  });

  @override
  Widget build(BuildContext context) {
    final score = (post['upvotes'] ?? 0) - (post['downvotes'] ?? 0);
    final userVote = post['user_vote'];
    final isVerifiedVet = post['author_is_verified_vet'] == true;
    final mediaUrls = post['media_urls'] as List<dynamic>? ?? [];
    final hasMedia = mediaUrls.isNotEmpty;
    final commentCount = post['comment_count'] ?? 0;
    final isBookmarked = post['is_bookmarked'] == true;

    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 0, vertical: 4),
      elevation: 0,
      color: RedditColors.cardBackground,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(4),
        side: BorderSide(color: RedditColors.divider, width: 1),
      ),
      child: InkWell(
        onTap: () => Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => PostDetailScreen(postId: post['id']),
          ),
        ).then((_) => onRefresh()),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Left vote column (Reddit style)
            _buildVoteColumn(score, userVote),

            // Main content
            Expanded(
              child: Padding(
                padding: const EdgeInsets.all(8),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Header: Community and author info
                    _buildHeader(context, isVerifiedVet),

                    const SizedBox(height: 8),

                    // Title
                    Text(
                      post['title'] ?? '',
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w600,
                        color: RedditColors.primaryText,
                        height: 1.3,
                      ),
                      maxLines: isCompact ? 2 : 4,
                      overflow: TextOverflow.ellipsis,
                    ),

                    // Content preview (if not compact and has content)
                    if (!isCompact &&
                        post['content'] != null &&
                        post['content'].toString().isNotEmpty) ...[
                      const SizedBox(height: 6),
                      Text(
                        post['content'],
                        style: TextStyle(
                          fontSize: 14,
                          color: RedditColors.secondaryText,
                          height: 1.4,
                        ),
                        maxLines: 3,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],

                    // Media preview
                    if (!isCompact && hasMedia) ...[
                      const SizedBox(height: 10),
                      _buildMediaPreview(mediaUrls),
                    ],

                    // Pet tag
                    if (post['pet_name'] != null) ...[
                      const SizedBox(height: 8),
                      _buildPetTag(),
                    ],

                    const SizedBox(height: 8),

                    // Bottom action bar
                    _buildActionBar(commentCount, isBookmarked),
                  ],
                ),
              ),
            ),

            // Thumbnail for compact mode
            if (isCompact && hasMedia)
              _buildCompactThumbnail(mediaUrls.first),
          ],
        ),
      ),
    );
  }

  Widget _buildVoteColumn(int score, String? userVote) {
    return Container(
      width: 40,
      padding: const EdgeInsets.symmetric(vertical: 8),
      decoration: BoxDecoration(
        color: const Color(0xFFF8F9FA),
        borderRadius: const BorderRadius.only(
          topLeft: Radius.circular(4),
          bottomLeft: Radius.circular(4),
        ),
      ),
      child: Column(
        children: [
          // Upvote button
          GestureDetector(
            onTap: () => onVote('up'),
            child: Icon(
              Icons.arrow_upward_rounded,
              size: 24,
              color: userVote == 'up'
                  ? RedditColors.upvote
                  : RedditColors.neutral,
            ),
          ),

          // Score
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Text(
              _formatScore(score),
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.bold,
                color: userVote == 'up'
                    ? RedditColors.upvote
                    : userVote == 'down'
                        ? RedditColors.downvote
                        : RedditColors.neutral,
              ),
            ),
          ),

          // Downvote button
          GestureDetector(
            onTap: () => onVote('down'),
            child: Icon(
              Icons.arrow_downward_rounded,
              size: 24,
              color: userVote == 'down'
                  ? RedditColors.downvote
                  : RedditColors.neutral,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildHeader(BuildContext context, bool isVerifiedVet) {
    return Row(
      children: [
        // Community/Category icon
        if (post['category_name'] != null) ...[
          Container(
            width: 20,
            height: 20,
            decoration: BoxDecoration(
              color: _parseColor(post['category_color']),
              shape: BoxShape.circle,
            ),
            child: Icon(
              _getCategoryIcon(post['category_icon']),
              size: 12,
              color: Colors.white,
            ),
          ),
          const SizedBox(width: 6),
          Text(
            'p/${post['category_name']}',
            style: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.bold,
              color: RedditColors.primaryText,
            ),
          ),
          const SizedBox(width: 4),
          const Text(
            '•',
            style: TextStyle(color: RedditColors.secondaryText, fontSize: 12),
          ),
          const SizedBox(width: 4),
        ],

        // Author
        Expanded(
          child: GestureDetector(
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(
                builder: (_) => CommunityProfileScreen(userId: post['author_id']),
              ),
            ),
            child: Row(
              children: [
                Text(
                  'u/${post['author_name'] ?? 'Anonymous'}',
                  style: TextStyle(
                    fontSize: 12,
                    color: RedditColors.secondaryText,
                  ),
                ),
                // Verified badge
                if (isVerifiedVet) ...[
                  const SizedBox(width: 4),
                  Icon(
                    Icons.verified,
                    size: 14,
                    color: Colors.blue.shade600,
                  ),
                ],
                const SizedBox(width: 4),
                const Text(
                  '•',
                  style: TextStyle(color: RedditColors.secondaryText, fontSize: 12),
                ),
                const SizedBox(width: 4),
                // Time ago
                Text(
                  _formatTimeAgo(post['created_at']),
                  style: TextStyle(
                    fontSize: 12,
                    color: RedditColors.secondaryText,
                  ),
                ),
              ],
            ),
          ),
        ),

        // Join button for community posts
        if (showJoinButton && post['category_id'] != null && !hasJoinedCommunity)
          GestureDetector(
            onTap: onJoinCommunity,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
              decoration: BoxDecoration(
                color: RedditColors.upvote,
                borderRadius: BorderRadius.circular(16),
              ),
              child: const Text(
                'Join',
                style: TextStyle(
                  color: Colors.white,
                  fontSize: 12,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
          ),

        // Joined indicator
        if (showJoinButton && post['category_id'] != null && hasJoinedCommunity)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
            decoration: BoxDecoration(
              color: Colors.grey.shade200,
              borderRadius: BorderRadius.circular(16),
            ),
            child: const Text(
              'Joined',
              style: TextStyle(
                color: RedditColors.secondaryText,
                fontSize: 12,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildMediaPreview(List<dynamic> mediaUrls) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(8),
      child: AspectRatio(
        aspectRatio: 16 / 9,
        child: Image.network(
          ApiClient.getImageUrl(mediaUrls.first),
          fit: BoxFit.cover,
          errorBuilder: (_, __, ___) => Container(
            color: Colors.grey.shade200,
            child: const Icon(Icons.image, size: 48, color: Colors.grey),
          ),
        ),
      ),
    );
  }

  Widget _buildCompactThumbnail(String url) {
    return Container(
      width: 70,
      height: 70,
      margin: const EdgeInsets.all(8),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(4),
        child: Image.network(
          ApiClient.getImageUrl(url),
          fit: BoxFit.cover,
          errorBuilder: (_, __, ___) => Container(
            color: Colors.grey.shade200,
            child: const Icon(Icons.image, size: 24, color: Colors.grey),
          ),
        ),
      ),
    );
  }

  Widget _buildPetTag() {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: Colors.green.shade50,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Colors.green.shade200),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.pets, size: 14, color: Colors.green.shade700),
          const SizedBox(width: 4),
          Text(
            post['pet_name'],
            style: TextStyle(
              fontSize: 12,
              color: Colors.green.shade700,
              fontWeight: FontWeight.w500,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildActionBar(int commentCount, bool isBookmarked) {
    return Row(
      children: [
        // Comments
        _buildActionButton(
          icon: Icons.chat_bubble_outline,
          label: '$commentCount',
          onTap: null,
        ),

        const SizedBox(width: 16),

        // Share
        _buildActionButton(
          icon: Icons.share_outlined,
          label: 'Share',
          onTap: () {},
        ),

        const SizedBox(width: 16),

        // Bookmark/Save
        _buildActionButton(
          icon: isBookmarked ? Icons.bookmark : Icons.bookmark_border,
          label: isBookmarked ? 'Saved' : 'Save',
          onTap: onBookmark,
          isActive: isBookmarked,
        ),

        const Spacer(),

        // Location if available
        if (post['location_name'] != null)
          Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.location_on, size: 14, color: RedditColors.secondaryText),
              const SizedBox(width: 2),
              Text(
                post['location_name'],
                style: TextStyle(
                  fontSize: 11,
                  color: RedditColors.secondaryText,
                ),
              ),
            ],
          ),
      ],
    );
  }

  Widget _buildActionButton({
    required IconData icon,
    required String label,
    VoidCallback? onTap,
    bool isActive = false,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            icon,
            size: 18,
            color: isActive ? RedditColors.upvote : RedditColors.secondaryText,
          ),
          const SizedBox(width: 4),
          Text(
            label,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w500,
              color: isActive ? RedditColors.upvote : RedditColors.secondaryText,
            ),
          ),
        ],
      ),
    );
  }

  String _formatScore(int score) {
    if (score >= 1000000) {
      return '${(score / 1000000).toStringAsFixed(1)}M';
    } else if (score >= 1000) {
      return '${(score / 1000).toStringAsFixed(1)}k';
    }
    return score.toString();
  }

  String _formatTimeAgo(String? dateStr) {
    if (dateStr == null) return '';
    final date = DateTime.tryParse(dateStr);
    if (date == null) return '';

    final now = DateTime.now();
    final diff = now.difference(date);

    if (diff.inMinutes < 1) return 'now';
    if (diff.inMinutes < 60) return '${diff.inMinutes}m';
    if (diff.inHours < 24) return '${diff.inHours}h';
    if (diff.inDays < 7) return '${diff.inDays}d';
    if (diff.inDays < 30) return '${(diff.inDays / 7).floor()}w';
    if (diff.inDays < 365) return '${(diff.inDays / 30).floor()}mo';
    return '${(diff.inDays / 365).floor()}y';
  }

  Color _parseColor(String? hex) {
    if (hex == null || hex.isEmpty) return const Color(0xFF2D6A4F);
    hex = hex.replaceAll('#', '');
    if (hex.length == 6) {
      return Color(int.parse('FF$hex', radix: 16));
    }
    return const Color(0xFF2D6A4F);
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
