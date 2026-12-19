import 'package:flutter/material.dart';
import '../../core/api_client.dart';
import 'widgets/vote_buttons.dart';
import 'widgets/comment_item.dart';
import 'community_profile_screen.dart';

class PostDetailScreen extends StatefulWidget {
  final String postId;

  const PostDetailScreen({super.key, required this.postId});

  @override
  State<PostDetailScreen> createState() => _PostDetailScreenState();
}

class _PostDetailScreenState extends State<PostDetailScreen> {
  Map<String, dynamic>? _post;
  List<Map<String, dynamic>> _comments = [];
  bool _isLoading = true;
  bool _isSubmittingComment = false;
  final _commentController = TextEditingController();
  String? _replyingToId;
  String? _replyingToName;

  @override
  void initState() {
    super.initState();
    _loadPost();
    _loadComments();
  }

  @override
  void dispose() {
    _commentController.dispose();
    super.dispose();
  }

  Future<void> _loadPost() async {
    try {
      final data = await ApiClient.get('/community/posts/${widget.postId}');
      setState(() {
        _post = data;
        _isLoading = false;
      });
    } catch (e) {
      debugPrint('Error loading post: $e');
      setState(() => _isLoading = false);
    }
  }

  Future<void> _loadComments() async {
    try {
      final data = await ApiClient.get(
        '/community/posts/${widget.postId}/comments',
      );
      setState(() {
        _comments = List<Map<String, dynamic>>.from(data);
      });
    } catch (e) {
      debugPrint('Error loading comments: $e');
    }
  }

  Future<void> _submitComment() async {
    if (_commentController.text.trim().isEmpty) return;

    setState(() => _isSubmittingComment = true);

    try {
      final body = {
        'content': _commentController.text.trim(),
      };

      if (_replyingToId != null) {
        body['parent_id'] = _replyingToId!;
      }

      await ApiClient.post(
        '/community/posts/${widget.postId}/comments',
        body,
      );

      _commentController.clear();
      _replyingToId = null;
      _replyingToName = null;
      await _loadComments();

      // Update comment count
      if (_post != null) {
        setState(() {
          _post!['comment_count'] = (_post!['comment_count'] ?? 0) + 1;
        });
      }
    } catch (e) {
      debugPrint('Error submitting comment: $e');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e')),
        );
      }
    } finally {
      setState(() => _isSubmittingComment = false);
    }
  }

  Future<void> _votePost(String vote) async {
    if (_post == null) return;

    try {
      await ApiClient.post('/community/posts/${widget.postId}/vote', {'vote': vote});

      setState(() {
        final currentVote = _post!['user_vote'];

        if (currentVote == vote) {
          _post!['user_vote'] = null;
          if (vote == 'up') {
            _post!['upvotes'] = (_post!['upvotes'] ?? 1) - 1;
          } else {
            _post!['downvotes'] = (_post!['downvotes'] ?? 1) - 1;
          }
        } else {
          if (currentVote != null) {
            if (currentVote == 'up') {
              _post!['upvotes'] = (_post!['upvotes'] ?? 1) - 1;
              _post!['downvotes'] = (_post!['downvotes'] ?? 0) + 1;
            } else {
              _post!['downvotes'] = (_post!['downvotes'] ?? 1) - 1;
              _post!['upvotes'] = (_post!['upvotes'] ?? 0) + 1;
            }
          } else {
            if (vote == 'up') {
              _post!['upvotes'] = (_post!['upvotes'] ?? 0) + 1;
            } else {
              _post!['downvotes'] = (_post!['downvotes'] ?? 0) + 1;
            }
          }
          _post!['user_vote'] = vote;
        }
      });
    } catch (e) {
      debugPrint('Error voting: $e');
    }
  }

  void _setReplyTo(String commentId, String authorName) {
    setState(() {
      _replyingToId = commentId;
      _replyingToName = authorName;
    });
    // Focus the text field
    FocusScope.of(context).requestFocus(FocusNode());
  }

  void _cancelReply() {
    setState(() {
      _replyingToId = null;
      _replyingToName = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    if (_isLoading) {
      return Scaffold(
        appBar: AppBar(
          backgroundColor: const Color(0xFF2D6A4F),
          foregroundColor: Colors.white,
        ),
        body: const Center(child: CircularProgressIndicator()),
      );
    }

    if (_post == null) {
      return Scaffold(
        appBar: AppBar(
          backgroundColor: const Color(0xFF2D6A4F),
          foregroundColor: Colors.white,
        ),
        body: const Center(child: Text('Post not found')),
      );
    }

    final score = (_post!['upvotes'] ?? 0) - (_post!['downvotes'] ?? 0);
    final isVerifiedVet = _post!['author_is_verified_vet'] == true;
    final mediaUrls = _post!['media_urls'] as List<dynamic>? ?? [];

    return Scaffold(
      appBar: AppBar(
        title: Text(_post!['category_name'] ?? 'Post'),
        backgroundColor: const Color(0xFF2D6A4F),
        foregroundColor: Colors.white,
        actions: [
          PopupMenuButton<String>(
            onSelected: (value) {
              switch (value) {
                case 'report':
                  _showReportDialog();
                  break;
                case 'share':
                  // TODO: Implement share
                  break;
              }
            },
            itemBuilder: (context) => [
              const PopupMenuItem(
                value: 'share',
                child: Row(
                  children: [
                    Icon(Icons.share),
                    SizedBox(width: 8),
                    Text('Share'),
                  ],
                ),
              ),
              const PopupMenuItem(
                value: 'report',
                child: Row(
                  children: [
                    Icon(Icons.flag, color: Colors.red),
                    SizedBox(width: 8),
                    Text('Report'),
                  ],
                ),
              ),
            ],
          ),
        ],
      ),
      body: Column(
        children: [
          Expanded(
            child: RefreshIndicator(
              onRefresh: () async {
                await _loadPost();
                await _loadComments();
              },
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Author header
                    GestureDetector(
                      onTap: () => Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => CommunityProfileScreen(
                            userId: _post!['author_id'],
                          ),
                        ),
                      ),
                      child: Row(
                        children: [
                          CircleAvatar(
                            radius: 24,
                            backgroundColor: const Color(0xFF2D6A4F).withValues(alpha: 0.1),
                            backgroundImage: _post!['author_avatar_url'] != null
                                ? NetworkImage(ApiClient.getImageUrl(_post!['author_avatar_url']))
                                : null,
                            child: _post!['author_avatar_url'] == null
                                ? Text(
                                    (_post!['author_name'] ?? 'U')[0].toUpperCase(),
                                    style: const TextStyle(
                                      fontWeight: FontWeight.bold,
                                      color: Color(0xFF2D6A4F),
                                      fontSize: 20,
                                    ),
                                  )
                                : null,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Text(
                                      _post!['author_name'] ?? 'Anonymous',
                                      style: const TextStyle(
                                        fontWeight: FontWeight.bold,
                                        fontSize: 16,
                                      ),
                                    ),
                                    if (isVerifiedVet) ...[
                                      const SizedBox(width: 6),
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
                                              size: 14,
                                              color: Colors.blue.shade700,
                                            ),
                                            const SizedBox(width: 2),
                                            Text(
                                              'Verified Vet',
                                              style: TextStyle(
                                                fontSize: 11,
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
                                  _formatTimeAgo(_post!['created_at']),
                                  style: TextStyle(
                                    color: Colors.grey.shade600,
                                    fontSize: 13,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),

                    const SizedBox(height: 16),

                    // Title
                    Text(
                      _post!['title'] ?? '',
                      style: const TextStyle(
                        fontSize: 22,
                        fontWeight: FontWeight.bold,
                      ),
                    ),

                    const SizedBox(height: 12),

                    // Content
                    if (_post!['content'] != null && _post!['content'].isNotEmpty)
                      Text(
                        _post!['content'],
                        style: const TextStyle(
                          fontSize: 16,
                          height: 1.5,
                        ),
                      ),

                    // Images
                    if (mediaUrls.isNotEmpty) ...[
                      const SizedBox(height: 16),
                      ...mediaUrls.map((url) => Padding(
                            padding: const EdgeInsets.only(bottom: 8),
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(12),
                              child: Image.network(
                                ApiClient.getImageUrl(url),
                                width: double.infinity,
                                fit: BoxFit.cover,
                                errorBuilder: (_, __, ___) => Container(
                                  height: 200,
                                  color: Colors.grey.shade200,
                                  child: const Icon(Icons.broken_image, size: 48),
                                ),
                              ),
                            ),
                          )),
                    ],

                    // Pet info
                    if (_post!['pet_name'] != null) ...[
                      const SizedBox(height: 16),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: Colors.orange.shade50,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: Colors.orange.shade200),
                        ),
                        child: Row(
                          children: [
                            if (_post!['pet_photo_url'] != null)
                              ClipRRect(
                                borderRadius: BorderRadius.circular(8),
                                child: Image.network(
                                  ApiClient.getImageUrl(_post!['pet_photo_url']),
                                  width: 48,
                                  height: 48,
                                  fit: BoxFit.cover,
                                ),
                              )
                            else
                              Container(
                                width: 48,
                                height: 48,
                                decoration: BoxDecoration(
                                  color: Colors.orange.shade100,
                                  borderRadius: BorderRadius.circular(8),
                                ),
                                child: Icon(
                                  Icons.pets,
                                  color: Colors.orange.shade700,
                                ),
                              ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    _post!['pet_name'],
                                    style: const TextStyle(
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                  if (_post!['pet_species'] != null)
                                    Text(
                                      '${_post!['pet_species']}${_post!['pet_breed'] != null ? ' - ${_post!['pet_breed']}' : ''}',
                                      style: TextStyle(
                                        color: Colors.grey.shade600,
                                        fontSize: 13,
                                      ),
                                    ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],

                    // Location
                    if (_post!['location_name'] != null) ...[
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Icon(Icons.location_on, size: 16, color: Colors.blue.shade600),
                          const SizedBox(width: 4),
                          Text(
                            _post!['location_name'],
                            style: TextStyle(color: Colors.blue.shade600),
                          ),
                        ],
                      ),
                    ],

                    const SizedBox(height: 16),
                    const Divider(),

                    // Vote and stats row
                    Row(
                      children: [
                        VoteButtons(
                          score: score,
                          userVote: _post!['user_vote'],
                          onVote: _votePost,
                        ),
                        const SizedBox(width: 24),
                        Icon(Icons.visibility, size: 18, color: Colors.grey.shade500),
                        const SizedBox(width: 4),
                        Text(
                          '${_post!['view_count'] ?? 0} views',
                          style: TextStyle(color: Colors.grey.shade500),
                        ),
                        const Spacer(),
                        IconButton(
                          icon: Icon(
                            _post!['is_bookmarked'] == true
                                ? Icons.bookmark
                                : Icons.bookmark_border,
                            color: _post!['is_bookmarked'] == true
                                ? const Color(0xFF2D6A4F)
                                : Colors.grey,
                          ),
                          onPressed: () async {
                            try {
                              if (_post!['is_bookmarked'] == true) {
                                await ApiClient.delete(
                                  '/community/posts/${widget.postId}/bookmark',
                                );
                              } else {
                                await ApiClient.post(
                                  '/community/posts/${widget.postId}/bookmark',
                                  {},
                                );
                              }
                              setState(() {
                                _post!['is_bookmarked'] = !(_post!['is_bookmarked'] ?? false);
                              });
                            } catch (e) {
                              debugPrint('Error toggling bookmark: $e');
                            }
                          },
                        ),
                      ],
                    ),

                    const Divider(),
                    const SizedBox(height: 8),

                    // Comments section
                    Text(
                      'Comments (${_post!['comment_count'] ?? 0})',
                      style: const TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.bold,
                      ),
                    ),

                    const SizedBox(height: 12),

                    // Comments list
                    if (_comments.isEmpty)
                      Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Text(
                            'No comments yet. Be the first!',
                            style: TextStyle(color: Colors.grey.shade500),
                          ),
                        ),
                      )
                    else
                      ..._comments.map((comment) => CommentItem(
                            comment: comment,
                            onReply: (id, name) => _setReplyTo(id, name),
                            onVote: (id, vote) async {
                              try {
                                await ApiClient.post(
                                  '/community/comments/$id/vote',
                                  {'vote': vote},
                                );
                                await _loadComments();
                              } catch (e) {
                                debugPrint('Error voting comment: $e');
                              }
                            },
                          )),
                  ],
                ),
              ),
            ),
          ),

          // Comment input
          _buildCommentInput(),
        ],
      ),
    );
  }

  Widget _buildCommentInput() {
    return Container(
      padding: EdgeInsets.only(
        left: 16,
        right: 16,
        top: 8,
        bottom: MediaQuery.of(context).padding.bottom + 8,
      ),
      decoration: BoxDecoration(
        color: Colors.white,
        border: Border(top: BorderSide(color: Colors.grey.shade200)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_replyingToName != null)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              margin: const EdgeInsets.only(bottom: 8),
              decoration: BoxDecoration(
                color: Colors.grey.shade100,
                borderRadius: BorderRadius.circular(8),
              ),
              child: Row(
                children: [
                  Text(
                    'Replying to $_replyingToName',
                    style: const TextStyle(fontSize: 13),
                  ),
                  const Spacer(),
                  GestureDetector(
                    onTap: _cancelReply,
                    child: const Icon(Icons.close, size: 18),
                  ),
                ],
              ),
            ),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _commentController,
                  decoration: InputDecoration(
                    hintText: 'Write a comment...',
                    filled: true,
                    fillColor: Colors.grey.shade100,
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(24),
                      borderSide: BorderSide.none,
                    ),
                    contentPadding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 10,
                    ),
                  ),
                  maxLines: null,
                  textInputAction: TextInputAction.send,
                  onSubmitted: (_) => _submitComment(),
                ),
              ),
              const SizedBox(width: 8),
              IconButton(
                onPressed: _isSubmittingComment ? null : _submitComment,
                icon: _isSubmittingComment
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.send, color: Color(0xFF2D6A4F)),
              ),
            ],
          ),
        ],
      ),
    );
  }

  void _showReportDialog() {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Report Post'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            _buildReportOption('spam', 'Spam'),
            _buildReportOption('harassment', 'Harassment'),
            _buildReportOption('misinformation', 'Misinformation'),
            _buildReportOption('inappropriate', 'Inappropriate'),
            _buildReportOption('other', 'Other'),
          ],
        ),
      ),
    );
  }

  Widget _buildReportOption(String reason, String label) {
    return ListTile(
      title: Text(label),
      onTap: () async {
        Navigator.pop(context);
        try {
          await ApiClient.post('/community/posts/${widget.postId}/report', {
            'reason': reason,
          });
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Report submitted')),
            );
          }
        } catch (e) {
          debugPrint('Error reporting: $e');
        }
      },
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
}
