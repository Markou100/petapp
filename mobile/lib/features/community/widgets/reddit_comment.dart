import 'package:flutter/material.dart';
import '../../../core/api_client.dart';
import 'reddit_post_card.dart';

class RedditComment extends StatefulWidget {
  final Map<String, dynamic> comment;
  final Function(String id, String authorName) onReply;
  final Function(String id, String vote) onVote;
  final int maxDepth;

  const RedditComment({
    super.key,
    required this.comment,
    required this.onReply,
    required this.onVote,
    this.maxDepth = 5,
  });

  @override
  State<RedditComment> createState() => _RedditCommentState();
}

class _RedditCommentState extends State<RedditComment> {
  bool _isCollapsed = false;

  // Thread line colors for different depths
  static const List<Color> _threadColors = [
    Color(0xFF0079D3), // Blue
    Color(0xFFFF4500), // Orange
    Color(0xFF46D160), // Green
    Color(0xFFFFD635), // Yellow
    Color(0xFFFF66AC), // Pink
    Color(0xFF7193FF), // Light blue
  ];

  @override
  Widget build(BuildContext context) {
    final depth = widget.comment['depth'] ?? 0;
    final replies = widget.comment['replies'] as List<dynamic>? ?? [];
    final score = (widget.comment['upvotes'] ?? 0) - (widget.comment['downvotes'] ?? 0);
    final userVote = widget.comment['user_vote'];
    final isVerifiedVet = widget.comment['author_is_verified_vet'] == true;
    final replyCount = _countReplies(replies);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Comment with thread line
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Thread lines for depth
              ...List.generate(depth, (index) {
                return GestureDetector(
                  onTap: () => setState(() => _isCollapsed = !_isCollapsed),
                  child: Container(
                    width: 20,
                    margin: const EdgeInsets.only(left: 8),
                    child: Center(
                      child: Container(
                        width: 2,
                        color: _threadColors[index % _threadColors.length]
                            .withValues(alpha: 0.4),
                      ),
                    ),
                  ),
                );
              }),

              // Comment content
              Expanded(
                child: Container(
                  margin: EdgeInsets.only(
                    left: depth > 0 ? 4 : 0,
                    bottom: 8,
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // Comment header
                      _buildHeader(isVerifiedVet, replyCount),

                      // Collapsed indicator
                      if (_isCollapsed)
                        Padding(
                          padding: const EdgeInsets.only(top: 4),
                          child: Text(
                            '${replyCount + 1} ${replyCount == 0 ? 'comment' : 'comments'} collapsed',
                            style: TextStyle(
                              fontSize: 12,
                              color: RedditColors.secondaryText,
                              fontStyle: FontStyle.italic,
                            ),
                          ),
                        ),

                      // Content and actions (if not collapsed)
                      if (!_isCollapsed) ...[
                        const SizedBox(height: 4),

                        // Comment content
                        Text(
                          widget.comment['content'] ?? '',
                          style: const TextStyle(
                            fontSize: 14,
                            height: 1.4,
                            color: RedditColors.primaryText,
                          ),
                        ),

                        const SizedBox(height: 8),

                        // Actions
                        _buildActions(score, userVote, depth),
                      ],
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),

        // Replies (if not collapsed)
        if (!_isCollapsed && replies.isNotEmpty)
          ...replies.map((reply) => RedditComment(
                comment: Map<String, dynamic>.from(reply),
                onReply: widget.onReply,
                onVote: widget.onVote,
                maxDepth: widget.maxDepth,
              )),
      ],
    );
  }

  Widget _buildHeader(bool isVerifiedVet, int replyCount) {
    return GestureDetector(
      onTap: () => setState(() => _isCollapsed = !_isCollapsed),
      child: Row(
        children: [
          // Avatar
          CircleAvatar(
            radius: 12,
            backgroundColor: RedditColors.upvote.withValues(alpha: 0.1),
            backgroundImage: widget.comment['author_avatar_url'] != null
                ? NetworkImage(
                    ApiClient.getImageUrl(widget.comment['author_avatar_url']))
                : null,
            child: widget.comment['author_avatar_url'] == null
                ? Text(
                    (widget.comment['author_name'] ?? 'U')[0].toUpperCase(),
                    style: const TextStyle(
                      fontWeight: FontWeight.bold,
                      fontSize: 10,
                      color: RedditColors.upvote,
                    ),
                  )
                : null,
          ),

          const SizedBox(width: 8),

          // Author name
          Text(
            widget.comment['author_name'] ?? 'Anonymous',
            style: const TextStyle(
              fontWeight: FontWeight.w600,
              fontSize: 12,
              color: RedditColors.primaryText,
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
            const SizedBox(width: 2),
            Text(
              'Vet',
              style: TextStyle(
                fontSize: 10,
                color: Colors.blue.shade600,
                fontWeight: FontWeight.bold,
              ),
            ),
          ],

          const SizedBox(width: 6),

          // Time ago
          Text(
            '• ${_formatTimeAgo(widget.comment['created_at'])}',
            style: TextStyle(
              fontSize: 12,
              color: RedditColors.secondaryText,
            ),
          ),

          // Collapse indicator
          if (_isCollapsed) ...[
            const Spacer(),
            Icon(
              Icons.expand_more,
              size: 18,
              color: RedditColors.secondaryText,
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildActions(int score, String? userVote, int depth) {
    return Row(
      children: [
        // Upvote
        GestureDetector(
          onTap: () => widget.onVote(widget.comment['id'], 'up'),
          child: Icon(
            Icons.arrow_upward_rounded,
            size: 18,
            color: userVote == 'up'
                ? RedditColors.upvote
                : RedditColors.secondaryText,
          ),
        ),

        // Score
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 4),
          child: Text(
            score.toString(),
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.bold,
              color: userVote == 'up'
                  ? RedditColors.upvote
                  : userVote == 'down'
                      ? RedditColors.downvote
                      : RedditColors.secondaryText,
            ),
          ),
        ),

        // Downvote
        GestureDetector(
          onTap: () => widget.onVote(widget.comment['id'], 'down'),
          child: Icon(
            Icons.arrow_downward_rounded,
            size: 18,
            color: userVote == 'down'
                ? RedditColors.downvote
                : RedditColors.secondaryText,
          ),
        ),

        const SizedBox(width: 16),

        // Reply (only if depth allows)
        if (depth < widget.maxDepth)
          GestureDetector(
            onTap: () => widget.onReply(
              widget.comment['id'],
              widget.comment['author_name'] ?? 'Anonymous',
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  Icons.reply,
                  size: 18,
                  color: RedditColors.secondaryText,
                ),
                const SizedBox(width: 4),
                Text(
                  'Reply',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w500,
                    color: RedditColors.secondaryText,
                  ),
                ),
              ],
            ),
          ),

        const SizedBox(width: 16),

        // Collapse button
        GestureDetector(
          onTap: () => setState(() => _isCollapsed = true),
          child: Icon(
            Icons.unfold_less,
            size: 18,
            color: RedditColors.secondaryText,
          ),
        ),
      ],
    );
  }

  int _countReplies(List<dynamic> replies) {
    int count = replies.length;
    for (final reply in replies) {
      final nested = reply['replies'] as List<dynamic>? ?? [];
      count += _countReplies(nested);
    }
    return count;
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
