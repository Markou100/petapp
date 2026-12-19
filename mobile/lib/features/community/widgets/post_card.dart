import 'package:flutter/material.dart';
import '../../../core/api_client.dart';
import '../post_detail_screen.dart';
import 'vote_buttons.dart';

class PostCard extends StatelessWidget {
  final Map<String, dynamic> post;
  final Function(String vote) onVote;
  final VoidCallback onRefresh;
  final VoidCallback? onBookmark;

  const PostCard({
    super.key,
    required this.post,
    required this.onVote,
    required this.onRefresh,
    this.onBookmark,
  });

  @override
  Widget build(BuildContext context) {
    final score = (post['upvotes'] ?? 0) - (post['downvotes'] ?? 0);
    final userVote = post['user_vote'];
    final isVerifiedVet = post['author_is_verified_vet'] == true;
    final categoryColor = _parseColor(post['category_color']);
    final mediaUrls = post['media_urls'] as List<dynamic>? ?? [];
    final hasLocation = post['location_name'] != null;
    final hasPet = post['pet_name'] != null;

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      elevation: 1,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: InkWell(
        onTap: () => Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => PostDetailScreen(postId: post['id']),
          ),
        ).then((_) => onRefresh()),
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Header: Author and category
              Row(
                children: [
                  // Author avatar
                  CircleAvatar(
                    radius: 18,
                    backgroundColor: const Color(0xFF2D6A4F).withValues(alpha: 0.1),
                    backgroundImage: post['author_avatar_url'] != null
                        ? NetworkImage(ApiClient.getImageUrl(post['author_avatar_url']))
                        : null,
                    child: post['author_avatar_url'] == null
                        ? Text(
                            (post['author_name'] ?? 'U')[0].toUpperCase(),
                            style: const TextStyle(
                              fontWeight: FontWeight.bold,
                              color: Color(0xFF2D6A4F),
                            ),
                          )
                        : null,
                  ),
                  const SizedBox(width: 10),

                  // Author info
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Flexible(
                              child: Text(
                                post['author_name'] ?? 'Anonymous',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w600,
                                  fontSize: 14,
                                ),
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                            if (isVerifiedVet) ...[
                              const SizedBox(width: 4),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 6,
                                  vertical: 2,
                                ),
                                decoration: BoxDecoration(
                                  color: Colors.blue.shade50,
                                  borderRadius: BorderRadius.circular(4),
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Icon(
                                      Icons.verified,
                                      size: 12,
                                      color: Colors.blue.shade700,
                                    ),
                                    const SizedBox(width: 2),
                                    Text(
                                      'Vet',
                                      style: TextStyle(
                                        fontSize: 10,
                                        color: Colors.blue.shade700,
                                        fontWeight: FontWeight.bold,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ],
                        ),
                        Text(
                          _formatTimeAgo(post['created_at']),
                          style: TextStyle(
                            fontSize: 12,
                            color: Colors.grey.shade500,
                          ),
                        ),
                      ],
                    ),
                  ),

                  // Category badge
                  if (post['category_name'] != null)
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: categoryColor.withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(
                        post['category_name'],
                        style: TextStyle(
                          fontSize: 11,
                          color: categoryColor,
                          fontWeight: FontWeight.w500,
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
                  fontSize: 16,
                  fontWeight: FontWeight.bold,
                ),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),

              // Content preview
              if (post['content'] != null && post['content'].isNotEmpty) ...[
                const SizedBox(height: 8),
                Text(
                  post['content'],
                  style: TextStyle(
                    fontSize: 14,
                    color: Colors.grey.shade700,
                  ),
                  maxLines: 3,
                  overflow: TextOverflow.ellipsis,
                ),
              ],

              // Image preview
              if (mediaUrls.isNotEmpty) ...[
                const SizedBox(height: 12),
                ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: Image.network(
                    ApiClient.getImageUrl(mediaUrls[0]),
                    height: 180,
                    width: double.infinity,
                    fit: BoxFit.cover,
                    errorBuilder: (_, __, ___) => Container(
                      height: 180,
                      color: Colors.grey.shade200,
                      child: const Icon(Icons.image, size: 48, color: Colors.grey),
                    ),
                  ),
                ),
                if (mediaUrls.length > 1)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      '+${mediaUrls.length - 1} more',
                      style: TextStyle(
                        fontSize: 12,
                        color: Colors.grey.shade500,
                      ),
                    ),
                  ),
              ],

              // Pet and location tags
              if (hasPet || hasLocation) ...[
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 4,
                  children: [
                    if (hasPet)
                      _buildTag(
                        Icons.pets,
                        post['pet_name'],
                        Colors.orange,
                      ),
                    if (hasLocation)
                      _buildTag(
                        Icons.location_on,
                        post['location_name'],
                        Colors.blue,
                      ),
                  ],
                ),
              ],

              const SizedBox(height: 12),
              const Divider(height: 1),
              const SizedBox(height: 8),

              // Footer: Votes and comments
              Row(
                children: [
                  // Vote buttons
                  VoteButtons(
                    score: score,
                    userVote: userVote,
                    onVote: onVote,
                  ),

                  const SizedBox(width: 16),

                  // Comments count
                  Row(
                    children: [
                      Icon(
                        Icons.chat_bubble_outline,
                        size: 18,
                        color: Colors.grey.shade600,
                      ),
                      const SizedBox(width: 4),
                      Text(
                        '${post['comment_count'] ?? 0}',
                        style: TextStyle(
                          color: Colors.grey.shade600,
                          fontSize: 13,
                        ),
                      ),
                    ],
                  ),

                  const Spacer(),

                  // Bookmark button
                  IconButton(
                    icon: Icon(
                      post['is_bookmarked'] == true
                          ? Icons.bookmark
                          : Icons.bookmark_border,
                      color: post['is_bookmarked'] == true
                          ? const Color(0xFF2D6A4F)
                          : Colors.grey.shade600,
                      size: 20,
                    ),
                    onPressed: () async {
                      try {
                        if (post['is_bookmarked'] == true) {
                          await ApiClient.delete(
                            '/community/posts/${post['id']}/bookmark',
                          );
                        } else {
                          await ApiClient.post(
                            '/community/posts/${post['id']}/bookmark',
                            {},
                          );
                        }
                        onRefresh();
                      } catch (e) {
                        debugPrint('Error toggling bookmark: $e');
                      }
                    },
                    constraints: const BoxConstraints(),
                    padding: const EdgeInsets.all(8),
                  ),

                  // Share button
                  IconButton(
                    icon: Icon(
                      Icons.share_outlined,
                      color: Colors.grey.shade600,
                      size: 20,
                    ),
                    onPressed: () {
                      // TODO: Implement share
                    },
                    constraints: const BoxConstraints(),
                    padding: const EdgeInsets.all(8),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildTag(IconData icon, String text, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: color),
          const SizedBox(width: 4),
          Text(
            text,
            style: TextStyle(fontSize: 12, color: color),
          ),
        ],
      ),
    );
  }

  String _formatTimeAgo(String? dateStr) {
    if (dateStr == null) return '';
    final date = DateTime.tryParse(dateStr);
    if (date == null) return '';

    final now = DateTime.now();
    final diff = now.difference(date);

    if (diff.inMinutes < 1) return 'Just now';
    if (diff.inMinutes < 60) return '${diff.inMinutes}m ago';
    if (diff.inHours < 24) return '${diff.inHours}h ago';
    if (diff.inDays < 7) return '${diff.inDays}d ago';

    return '${date.day}/${date.month}/${date.year}';
  }

  Color _parseColor(String? hex) {
    if (hex == null || hex.isEmpty) return const Color(0xFF2D6A4F);
    hex = hex.replaceAll('#', '');
    if (hex.length == 6) {
      return Color(int.parse('FF$hex', radix: 16));
    }
    return const Color(0xFF2D6A4F);
  }
}
