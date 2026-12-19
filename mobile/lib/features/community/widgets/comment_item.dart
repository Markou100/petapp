import 'package:flutter/material.dart';
import '../../../core/api_client.dart';

class CommentItem extends StatelessWidget {
  final Map<String, dynamic> comment;
  final Function(String id, String authorName) onReply;
  final Function(String id, String vote) onVote;

  const CommentItem({
    super.key,
    required this.comment,
    required this.onReply,
    required this.onVote,
  });

  @override
  Widget build(BuildContext context) {
    final depth = comment['depth'] ?? 0;
    final replies = comment['replies'] as List<dynamic>? ?? [];
    final score = (comment['upvotes'] ?? 0) - (comment['downvotes'] ?? 0);
    final userVote = comment['user_vote'];
    final isVerifiedVet = comment['author_is_verified_vet'] == true;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          margin: EdgeInsets.only(
            left: depth * 16.0,
            bottom: 8,
          ),
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: depth > 0 ? Colors.grey.shade50 : Colors.white,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: Colors.grey.shade200),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Author header
              Row(
                children: [
                  CircleAvatar(
                    radius: 14,
                    backgroundColor: const Color(0xFF2D6A4F).withValues(alpha: 0.1),
                    backgroundImage: comment['author_avatar_url'] != null
                        ? NetworkImage(ApiClient.getImageUrl(comment['author_avatar_url']))
                        : null,
                    child: comment['author_avatar_url'] == null
                        ? Text(
                            (comment['author_name'] ?? 'U')[0].toUpperCase(),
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
                    child: Row(
                      children: [
                        Text(
                          comment['author_name'] ?? 'Anonymous',
                          style: const TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 13,
                          ),
                        ),
                        if (isVerifiedVet) ...[
                          const SizedBox(width: 4),
                          Icon(
                            Icons.verified,
                            size: 14,
                            color: Colors.blue.shade700,
                          ),
                        ],
                        const SizedBox(width: 8),
                        Text(
                          _formatTimeAgo(comment['created_at']),
                          style: TextStyle(
                            color: Colors.grey.shade500,
                            fontSize: 12,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),

              const SizedBox(height: 8),

              // Content
              Text(
                comment['content'] ?? '',
                style: const TextStyle(fontSize: 14, height: 1.4),
              ),

              const SizedBox(height: 8),

              // Actions
              Row(
                children: [
                  // Vote buttons
                  _buildVoteButton(
                    Icons.arrow_upward,
                    userVote == 'up',
                    Colors.orange,
                    () => onVote(comment['id'], 'up'),
                  ),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 6),
                    child: Text(
                      score.toString(),
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 12,
                        color: userVote == 'up'
                            ? Colors.orange
                            : userVote == 'down'
                                ? Colors.blue
                                : Colors.grey.shade600,
                      ),
                    ),
                  ),
                  _buildVoteButton(
                    Icons.arrow_downward,
                    userVote == 'down',
                    Colors.blue,
                    () => onVote(comment['id'], 'down'),
                  ),

                  const SizedBox(width: 16),

                  // Reply button (only if depth < 5)
                  if (depth < 5)
                    GestureDetector(
                      onTap: () => onReply(
                        comment['id'],
                        comment['author_name'] ?? 'Anonymous',
                      ),
                      child: Row(
                        children: [
                          Icon(
                            Icons.reply,
                            size: 16,
                            color: Colors.grey.shade600,
                          ),
                          const SizedBox(width: 4),
                          Text(
                            'Reply',
                            style: TextStyle(
                              color: Colors.grey.shade600,
                              fontSize: 12,
                            ),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
            ],
          ),
        ),

        // Render replies
        ...replies.map((reply) => CommentItem(
              comment: Map<String, dynamic>.from(reply),
              onReply: onReply,
              onVote: onVote,
            )),
      ],
    );
  }

  Widget _buildVoteButton(
    IconData icon,
    bool isActive,
    Color activeColor,
    VoidCallback onTap,
  ) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(4),
        decoration: BoxDecoration(
          color: isActive ? activeColor.withValues(alpha: 0.1) : null,
          shape: BoxShape.circle,
        ),
        child: Icon(
          icon,
          size: 14,
          color: isActive ? activeColor : Colors.grey.shade500,
        ),
      ),
    );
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

    return '${date.day}/${date.month}';
  }
}
