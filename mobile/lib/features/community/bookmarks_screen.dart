import 'package:flutter/material.dart';
import '../../core/api_client.dart';
import 'widgets/post_card.dart';

class BookmarksScreen extends StatefulWidget {
  const BookmarksScreen({super.key});

  @override
  State<BookmarksScreen> createState() => _BookmarksScreenState();
}

class _BookmarksScreenState extends State<BookmarksScreen> {
  List<Map<String, dynamic>> _bookmarks = [];
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _loadBookmarks();
  }

  Future<void> _loadBookmarks() async {
    setState(() => _isLoading = true);

    try {
      final data = await ApiClient.get('/community/profile/bookmarks');
      setState(() {
        _bookmarks = List<Map<String, dynamic>>.from(data);
      });
    } catch (e) {
      debugPrint('Error loading bookmarks: $e');
    } finally {
      setState(() => _isLoading = false);
    }
  }

  Future<void> _removeBookmark(String postId) async {
    try {
      await ApiClient.delete('/community/posts/$postId/bookmark');
      setState(() {
        _bookmarks.removeWhere((b) => b['id'] == postId);
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Bookmark removed')),
        );
      }
    } catch (e) {
      debugPrint('Error removing bookmark: $e');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Saved Posts'),
        backgroundColor: const Color(0xFF2D6A4F),
        foregroundColor: Colors.white,
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : _bookmarks.isEmpty
              ? _buildEmptyState()
              : RefreshIndicator(
                  onRefresh: _loadBookmarks,
                  child: ListView.builder(
                    padding: const EdgeInsets.all(12),
                    itemCount: _bookmarks.length,
                    itemBuilder: (context, index) {
                      final post = _bookmarks[index];
                      return Dismissible(
                        key: Key(post['id']),
                        direction: DismissDirection.endToStart,
                        background: Container(
                          alignment: Alignment.centerRight,
                          padding: const EdgeInsets.only(right: 20),
                          color: Colors.red,
                          child: const Icon(
                            Icons.delete,
                            color: Colors.white,
                          ),
                        ),
                        onDismissed: (_) => _removeBookmark(post['id']),
                        child: PostCard(
                          post: post,
                          onVote: (vote) async {
                            try {
                              await ApiClient.post(
                                '/community/posts/${post['id']}/vote',
                                {'vote': vote},
                              );
                              _loadBookmarks();
                            } catch (e) {
                              debugPrint('Error voting: $e');
                            }
                          },
                          onRefresh: _loadBookmarks,
                        ),
                      );
                    },
                  ),
                ),
    );
  }

  Widget _buildEmptyState() {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(
            Icons.bookmark_border,
            size: 64,
            color: Colors.grey.shade300,
          ),
          const SizedBox(height: 16),
          Text(
            'No saved posts yet',
            style: TextStyle(
              color: Colors.grey.shade500,
              fontSize: 16,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            'Tap the bookmark icon on posts to save them',
            style: TextStyle(
              color: Colors.grey.shade400,
              fontSize: 14,
            ),
          ),
        ],
      ),
    );
  }
}
