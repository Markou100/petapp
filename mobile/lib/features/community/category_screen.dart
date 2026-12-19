import 'package:flutter/material.dart';
import '../../core/api_client.dart';
import 'widgets/post_card.dart';
import 'widgets/filter_bar.dart';

class CategoryScreen extends StatefulWidget {
  final String categorySlug;
  final String categoryName;

  const CategoryScreen({
    super.key,
    required this.categorySlug,
    required this.categoryName,
  });

  @override
  State<CategoryScreen> createState() => _CategoryScreenState();
}

class _CategoryScreenState extends State<CategoryScreen> {
  List<Map<String, dynamic>> _posts = [];
  bool _isLoading = true;
  String _sortBy = 'hot';
  int _page = 1;
  bool _hasMore = true;
  final ScrollController _scrollController = ScrollController();

  @override
  void initState() {
    super.initState();
    _loadPosts();
    _scrollController.addListener(_onScroll);
  }

  @override
  void dispose() {
    _scrollController.dispose();
    super.dispose();
  }

  void _onScroll() {
    if (_scrollController.position.pixels >=
        _scrollController.position.maxScrollExtent - 200) {
      _loadMorePosts();
    }
  }

  Future<void> _loadPosts() async {
    setState(() {
      _isLoading = true;
      _page = 1;
    });

    try {
      final data = await ApiClient.get(
        '/community/posts?category=${widget.categorySlug}&sort=$_sortBy&page=1&limit=20',
      );
      setState(() {
        _posts = List<Map<String, dynamic>>.from(data);
        _hasMore = _posts.length >= 20;
      });
    } catch (e) {
      debugPrint('Error loading posts: $e');
    } finally {
      setState(() => _isLoading = false);
    }
  }

  Future<void> _loadMorePosts() async {
    if (_isLoading || !_hasMore) return;

    _page++;

    try {
      final data = await ApiClient.get(
        '/community/posts?category=${widget.categorySlug}&sort=$_sortBy&page=$_page&limit=20',
      );
      final newPosts = List<Map<String, dynamic>>.from(data);

      setState(() {
        _posts.addAll(newPosts);
        _hasMore = newPosts.length >= 20;
      });
    } catch (e) {
      debugPrint('Error loading more posts: $e');
      _page--;
    }
  }

  void _onSortChanged(String sort) {
    setState(() => _sortBy = sort);
    _loadPosts();
  }

  Future<void> _onVote(String postId, String vote) async {
    try {
      await ApiClient.post('/community/posts/$postId/vote', {'vote': vote});
      _loadPosts();
    } catch (e) {
      debugPrint('Error voting: $e');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.categoryName),
        backgroundColor: const Color(0xFF2D6A4F),
        foregroundColor: Colors.white,
      ),
      body: Column(
        children: [
          FilterBar(
            sortBy: _sortBy,
            onSortChanged: _onSortChanged,
          ),
          Expanded(
            child: _isLoading
                ? const Center(child: CircularProgressIndicator())
                : RefreshIndicator(
                    onRefresh: _loadPosts,
                    child: _posts.isEmpty
                        ? Center(
                            child: Text(
                              'No posts in this category yet',
                              style: TextStyle(color: Colors.grey.shade500),
                            ),
                          )
                        : ListView.builder(
                            controller: _scrollController,
                            padding: const EdgeInsets.all(12),
                            itemCount: _posts.length + (_hasMore ? 1 : 0),
                            itemBuilder: (context, index) {
                              if (index == _posts.length) {
                                return const Center(
                                  child: Padding(
                                    padding: EdgeInsets.all(16),
                                    child: CircularProgressIndicator(),
                                  ),
                                );
                              }

                              final post = _posts[index];
                              return PostCard(
                                post: post,
                                onVote: (vote) => _onVote(post['id'], vote),
                                onRefresh: _loadPosts,
                              );
                            },
                          ),
                  ),
          ),
        ],
      ),
    );
  }
}
