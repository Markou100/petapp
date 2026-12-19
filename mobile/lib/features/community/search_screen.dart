import 'package:flutter/material.dart';
import '../../core/api_client.dart';
import 'widgets/post_card.dart';
import 'community_profile_screen.dart';

class SearchScreen extends StatefulWidget {
  final String? initialQuery;

  const SearchScreen({super.key, this.initialQuery});

  @override
  State<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends State<SearchScreen>
    with SingleTickerProviderStateMixin {
  final _searchController = TextEditingController();
  late TabController _tabController;
  List<Map<String, dynamic>> _posts = [];
  List<Map<String, dynamic>> _users = [];
  bool _isLoading = false;
  String _query = '';

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);

    // If initial query provided, search immediately
    if (widget.initialQuery != null && widget.initialQuery!.isNotEmpty) {
      _searchController.text = widget.initialQuery!;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _search(widget.initialQuery!);
      });
    }
  }

  @override
  void dispose() {
    _searchController.dispose();
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _search(String query) async {
    if (query.trim().isEmpty) {
      setState(() {
        _posts = [];
        _users = [];
      });
      return;
    }

    setState(() {
      _isLoading = true;
      _query = query;
    });

    try {
      // Search posts
      final postsData = await ApiClient.get(
        '/community/search?q=$query&type=posts&limit=20',
      );
      _posts = List<Map<String, dynamic>>.from(postsData);

      // Search users
      final usersData = await ApiClient.get(
        '/community/search?q=$query&type=users&limit=20',
      );
      _users = List<Map<String, dynamic>>.from(usersData);

      setState(() {});
    } catch (e) {
      debugPrint('Error searching: $e');
    } finally {
      setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        backgroundColor: const Color(0xFF2D6A4F),
        foregroundColor: Colors.white,
        title: TextField(
          controller: _searchController,
          autofocus: true,
          decoration: const InputDecoration(
            hintText: 'Search posts or users...',
            hintStyle: TextStyle(color: Colors.white70),
            border: InputBorder.none,
          ),
          style: const TextStyle(color: Colors.white),
          onSubmitted: _search,
          onChanged: (value) {
            if (value.isEmpty) {
              setState(() {
                _posts = [];
                _users = [];
              });
            }
          },
        ),
        actions: [
          if (_searchController.text.isNotEmpty)
            IconButton(
              icon: const Icon(Icons.clear),
              onPressed: () {
                _searchController.clear();
                setState(() {
                  _posts = [];
                  _users = [];
                });
              },
            ),
        ],
        bottom: TabBar(
          controller: _tabController,
          indicatorColor: Colors.white,
          tabs: [
            Tab(text: 'Posts (${_posts.length})'),
            Tab(text: 'Users (${_users.length})'),
          ],
        ),
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : _query.isEmpty
              ? _buildEmptyState()
              : TabBarView(
                  controller: _tabController,
                  children: [
                    _buildPostsTab(),
                    _buildUsersTab(),
                  ],
                ),
    );
  }

  Widget _buildEmptyState() {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(
            Icons.search,
            size: 64,
            color: Colors.grey.shade300,
          ),
          const SizedBox(height: 16),
          Text(
            'Search for posts or users',
            style: TextStyle(
              color: Colors.grey.shade500,
              fontSize: 16,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildPostsTab() {
    if (_posts.isEmpty) {
      return Center(
        child: Text(
          'No posts found for "$_query"',
          style: TextStyle(color: Colors.grey.shade500),
        ),
      );
    }

    return ListView.builder(
      padding: const EdgeInsets.all(12),
      itemCount: _posts.length,
      itemBuilder: (context, index) {
        final post = _posts[index];
        return PostCard(
          post: post,
          onVote: (vote) async {
            try {
              await ApiClient.post('/community/posts/${post['id']}/vote', {'vote': vote});
              _search(_query);
            } catch (e) {
              debugPrint('Error voting: $e');
            }
          },
          onRefresh: () => _search(_query),
        );
      },
    );
  }

  Widget _buildUsersTab() {
    if (_users.isEmpty) {
      return Center(
        child: Text(
          'No users found for "$_query"',
          style: TextStyle(color: Colors.grey.shade500),
        ),
      );
    }

    return ListView.builder(
      padding: const EdgeInsets.all(12),
      itemCount: _users.length,
      itemBuilder: (context, index) {
        final user = _users[index];
        final isVerifiedVet = user['license_verified'] == true;

        return Card(
          margin: const EdgeInsets.only(bottom: 8),
          child: ListTile(
            leading: CircleAvatar(
              backgroundColor: const Color(0xFF2D6A4F).withValues(alpha: 0.1),
              backgroundImage: user['avatar_url'] != null
                  ? NetworkImage(ApiClient.getImageUrl(user['avatar_url']))
                  : null,
              child: user['avatar_url'] == null
                  ? Text(
                      (user['name'] ?? 'U')[0].toUpperCase(),
                      style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        color: Color(0xFF2D6A4F),
                      ),
                    )
                  : null,
            ),
            title: Row(
              children: [
                Text(
                  user['name'] ?? 'Anonymous',
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
                if (isVerifiedVet) ...[
                  const SizedBox(width: 6),
                  Icon(
                    Icons.verified,
                    size: 16,
                    color: Colors.blue.shade700,
                  ),
                ],
              ],
            ),
            subtitle: Text(
              '${user['community_karma'] ?? 0} karma',
              style: TextStyle(color: Colors.grey.shade600),
            ),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(
                builder: (_) => CommunityProfileScreen(userId: user['id']),
              ),
            ),
          ),
        );
      },
    );
  }
}
