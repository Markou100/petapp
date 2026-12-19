import 'package:flutter/material.dart';
import '../../core/api_client.dart';
import 'community_profile_screen.dart';

class FollowersScreen extends StatefulWidget {
  final String userId;
  final bool showFollowers; // true for followers, false for following

  const FollowersScreen({
    super.key,
    required this.userId,
    required this.showFollowers,
  });

  @override
  State<FollowersScreen> createState() => _FollowersScreenState();
}

class _FollowersScreenState extends State<FollowersScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  List<Map<String, dynamic>> _followers = [];
  List<Map<String, dynamic>> _following = [];
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(
      length: 2,
      vsync: this,
      initialIndex: widget.showFollowers ? 0 : 1,
    );
    _loadData();
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _loadData() async {
    setState(() => _isLoading = true);

    try {
      final followersData = await ApiClient.get(
        '/community/users/${widget.userId}/followers',
      );
      final followingData = await ApiClient.get(
        '/community/users/${widget.userId}/following',
      );

      setState(() {
        _followers = List<Map<String, dynamic>>.from(followersData);
        _following = List<Map<String, dynamic>>.from(followingData);
      });
    } catch (e) {
      debugPrint('Error loading followers: $e');
    } finally {
      setState(() => _isLoading = false);
    }
  }

  Future<void> _toggleFollow(String userId, bool isFollowing) async {
    try {
      if (isFollowing) {
        await ApiClient.delete('/community/users/$userId/follow');
      } else {
        await ApiClient.post('/community/users/$userId/follow', {});
      }
      _loadData();
    } catch (e) {
      debugPrint('Error toggling follow: $e');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Connections'),
        backgroundColor: const Color(0xFF2D6A4F),
        foregroundColor: Colors.white,
        bottom: TabBar(
          controller: _tabController,
          indicatorColor: Colors.white,
          tabs: [
            Tab(text: 'Followers (${_followers.length})'),
            Tab(text: 'Following (${_following.length})'),
          ],
        ),
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : TabBarView(
              controller: _tabController,
              children: [
                _buildUserList(_followers),
                _buildUserList(_following),
              ],
            ),
    );
  }

  Widget _buildUserList(List<Map<String, dynamic>> users) {
    if (users.isEmpty) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(
              Icons.people_outline,
              size: 64,
              color: Colors.grey.shade300,
            ),
            const SizedBox(height: 16),
            Text(
              'No users yet',
              style: TextStyle(
                color: Colors.grey.shade500,
                fontSize: 16,
              ),
            ),
          ],
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: _loadData,
      child: ListView.builder(
        padding: const EdgeInsets.all(8),
        itemCount: users.length,
        itemBuilder: (context, index) {
          final user = users[index];
          return _buildUserTile(user);
        },
      ),
    );
  }

  Widget _buildUserTile(Map<String, dynamic> user) {
    final isVerifiedVet = user['license_verified'] == true;
    final isFollowing = user['is_following'] == true;

    return Card(
      margin: const EdgeInsets.symmetric(vertical: 4, horizontal: 8),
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
            Flexible(
              child: Text(
                user['name'] ?? 'Anonymous',
                style: const TextStyle(fontWeight: FontWeight.bold),
                overflow: TextOverflow.ellipsis,
              ),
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
        trailing: TextButton(
          onPressed: () => _toggleFollow(user['id'], isFollowing),
          style: TextButton.styleFrom(
            backgroundColor: isFollowing
                ? Colors.grey.shade200
                : const Color(0xFF2D6A4F),
            foregroundColor: isFollowing ? Colors.black87 : Colors.white,
            padding: const EdgeInsets.symmetric(horizontal: 16),
          ),
          child: Text(isFollowing ? 'Following' : 'Follow'),
        ),
        onTap: () => Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => CommunityProfileScreen(userId: user['id']),
          ),
        ),
      ),
    );
  }
}
