import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'community_provider.dart';
import 'widgets/reddit_post_card.dart';
import 'create_post_screen.dart';
import 'search_screen.dart';
import 'bookmarks_screen.dart';

class CommunityFeedScreen extends StatefulWidget {
  const CommunityFeedScreen({super.key});

  @override
  State<CommunityFeedScreen> createState() => _CommunityFeedScreenState();
}

class _CommunityFeedScreenState extends State<CommunityFeedScreen> {
  late CommunityProvider _provider;
  final ScrollController _scrollController = ScrollController();
  final TextEditingController _searchController = TextEditingController();
  final FocusNode _searchFocusNode = FocusNode();

  @override
  void initState() {
    super.initState();
    _provider = CommunityProvider();
    _provider.initialize();
    _scrollController.addListener(_onScroll);
  }

  @override
  void dispose() {
    _scrollController.dispose();
    _searchController.dispose();
    _searchFocusNode.dispose();
    _provider.dispose();
    super.dispose();
  }

  void _onScroll() {
    if (_scrollController.position.pixels >=
        _scrollController.position.maxScrollExtent - 200) {
      _provider.loadPosts();
    }
  }

  void _onSearchSubmitted(String query) {
    if (query.isNotEmpty) {
      Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => SearchScreen(initialQuery: query),
        ),
      );
      _searchController.clear();
      _searchFocusNode.unfocus();
    }
  }

  void _openSideMenu() {
    showGeneralDialog(
      context: context,
      barrierDismissible: true,
      barrierLabel: 'Close menu',
      barrierColor: Colors.black54,
      transitionDuration: const Duration(milliseconds: 250),
      pageBuilder: (context, animation, secondaryAnimation) {
        return Align(
          alignment: Alignment.centerRight,
          child: Material(
            child: SizedBox(
              width: MediaQuery.of(context).size.width * 0.75,
              height: double.infinity,
              child: _buildSideDrawerContent(),
            ),
          ),
        );
      },
      transitionBuilder: (context, animation, secondaryAnimation, child) {
        return SlideTransition(
          position: Tween<Offset>(
            begin: const Offset(1, 0),
            end: Offset.zero,
          ).animate(CurvedAnimation(
            parent: animation,
            curve: Curves.easeOutCubic,
          )),
          child: child,
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    return ChangeNotifierProvider.value(
      value: _provider,
      child: Scaffold(
        backgroundColor: RedditColors.lightBackground,
        body: SafeArea(
          child: Consumer<CommunityProvider>(
            builder: (context, provider, _) {
              return Column(
                children: [
                  // App Bar with Search
                  _buildAppBar(provider),

                  // New posts banner
                  if (provider.newPostsCount > 0)
                    _buildNewPostsBanner(provider),

                  // Posts list
                  Expanded(
                    child: provider.isLoading && provider.posts.isEmpty
                        ? const Center(
                            child: CircularProgressIndicator(
                              color: RedditColors.upvote,
                            ),
                          )
                        : RefreshIndicator(
                            color: RedditColors.upvote,
                            onRefresh: () => provider.loadPosts(refresh: true),
                            child: provider.posts.isEmpty
                                ? _buildEmptyState(provider)
                                : ListView.builder(
                                    controller: _scrollController,
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 0,
                                      vertical: 8,
                                    ),
                                    itemCount: provider.posts.length +
                                        (provider.hasMore ? 1 : 0),
                                    itemBuilder: (context, index) {
                                      if (index == provider.posts.length) {
                                        return const Center(
                                          child: Padding(
                                            padding: EdgeInsets.all(16),
                                            child: CircularProgressIndicator(
                                              color: RedditColors.upvote,
                                            ),
                                          ),
                                        );
                                      }

                                      final post = provider.posts[index];
                                      final hasJoined = provider.hasJoinedCommunity(
                                        post['category_id']?.toString(),
                                      );

                                      return RedditPostCard(
                                        post: post,
                                        isCompact: false,
                                        showJoinButton: true,
                                        hasJoinedCommunity: hasJoined,
                                        onVote: (vote) =>
                                            provider.votePost(post['id'], vote),
                                        onRefresh: () =>
                                            provider.loadPosts(refresh: true),
                                        onBookmark: () =>
                                            provider.toggleBookmark(post['id']),
                                        onJoinCommunity: () {
                                          final categoryId = post['category_id']?.toString();
                                          if (categoryId != null) {
                                            provider.joinCommunity(categoryId);
                                          }
                                        },
                                      );
                                    },
                                  ),
                          ),
                  ),
                ],
              );
            },
          ),
        ),
        floatingActionButton: Consumer<CommunityProvider>(
          builder: (context, provider, _) {
            return FloatingActionButton(
              onPressed: () async {
                final result = await Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) =>
                        CreatePostScreen(categories: provider.categories),
                  ),
                );
                if (result == true) {
                  provider.loadPosts(refresh: true);
                }
              },
              backgroundColor: RedditColors.upvote,
              elevation: 4,
              child: const Icon(Icons.add, color: Colors.white, size: 28),
            );
          },
        ),
      ),
    );
  }

  Widget _buildAppBar(CommunityProvider provider) {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 8, 8, 8),
      decoration: BoxDecoration(
        color: Colors.white,
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.05),
            blurRadius: 4,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Row(
        children: [
          // Logo/Icon
          Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(
              color: RedditColors.upvote,
              shape: BoxShape.circle,
            ),
            child: const Icon(
              Icons.pets,
              color: Colors.white,
              size: 20,
            ),
          ),
          const SizedBox(width: 12),

          // Search Box
          Expanded(
            child: Container(
              height: 40,
              decoration: BoxDecoration(
                color: Colors.grey.shade100,
                borderRadius: BorderRadius.circular(20),
              ),
              child: TextField(
                controller: _searchController,
                focusNode: _searchFocusNode,
                decoration: InputDecoration(
                  hintText: 'Search posts, communities...',
                  hintStyle: TextStyle(
                    color: Colors.grey.shade500,
                    fontSize: 14,
                  ),
                  prefixIcon: Icon(
                    Icons.search,
                    color: Colors.grey.shade500,
                    size: 20,
                  ),
                  border: InputBorder.none,
                  contentPadding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 10,
                  ),
                ),
                onSubmitted: _onSearchSubmitted,
              ),
            ),
          ),

          const SizedBox(width: 4),

          // Bookmarks
          IconButton(
            icon: const Icon(Icons.bookmark_border),
            color: RedditColors.secondaryText,
            tooltip: 'Saved',
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const BookmarksScreen()),
            ),
          ),

          // Side menu button (three lines / hamburger)
          IconButton(
            icon: const Icon(Icons.menu),
            color: RedditColors.secondaryText,
            tooltip: 'Menu',
            onPressed: _openSideMenu,
          ),
        ],
      ),
    );
  }

  Widget _buildSideDrawerContent() {
    return ChangeNotifierProvider.value(
      value: _provider,
      child: Consumer<CommunityProvider>(
        builder: (context, provider, _) {
          return SafeArea(
            child: Column(
              children: [
                // Header
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: RedditColors.upvote,
                  ),
                  child: Row(
                    children: [
                      Container(
                        width: 48,
                        height: 48,
                        decoration: BoxDecoration(
                          color: Colors.white,
                          shape: BoxShape.circle,
                        ),
                        child: const Icon(
                          Icons.pets,
                          color: RedditColors.upvote,
                          size: 28,
                        ),
                      ),
                      const SizedBox(width: 12),
                      const Expanded(
                        child: Text(
                          'PetCommunity',
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 20,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                      IconButton(
                        icon: const Icon(Icons.close, color: Colors.white),
                        onPressed: () => Navigator.pop(context),
                      ),
                    ],
                  ),
                ),

                // Feed Options Section
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
                  child: Row(
                    children: [
                      const Text(
                        'FEED',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.bold,
                          color: RedditColors.secondaryText,
                          letterSpacing: 0.5,
                        ),
                      ),
                    ],
                  ),
                ),

                // For You option
                _buildDrawerItem(
                  icon: Icons.auto_awesome,
                  label: 'For You',
                  isSelected: provider.feedType == 'forYou',
                  onTap: () {
                    provider.setFeedType('forYou');
                    Navigator.pop(context);
                  },
                ),

                // News option
                _buildDrawerItem(
                  icon: Icons.fiber_new,
                  label: 'News',
                  isSelected: provider.feedType == 'news',
                  onTap: () {
                    provider.setFeedType('news');
                    Navigator.pop(context);
                  },
                ),

                // Following option
                _buildDrawerItem(
                  icon: Icons.people,
                  label: 'Following',
                  isSelected: provider.feedType == 'following',
                  onTap: () {
                    provider.setFeedType('following');
                    Navigator.pop(context);
                  },
                ),

                const Divider(height: 24),

                // Communities Section
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
                  child: Row(
                    children: [
                      const Text(
                        'YOUR COMMUNITIES',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.bold,
                          color: RedditColors.secondaryText,
                          letterSpacing: 0.5,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                        decoration: BoxDecoration(
                          color: RedditColors.upvote.withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(
                          '${provider.joinedCommunities.length}',
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.bold,
                            color: RedditColors.upvote,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),

                // Communities list
                Expanded(
                  child: ListView.builder(
                    padding: EdgeInsets.zero,
                    itemCount: provider.categories.length,
                    itemBuilder: (context, index) {
                      final category = provider.categories[index];
                      final isJoined = provider.hasJoinedCommunity(
                        category['id']?.toString(),
                      );

                      return _buildCommunityItem(
                        context,
                        category,
                        isJoined,
                        provider,
                      );
                    },
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _buildDrawerItem({
    required IconData icon,
    required String label,
    required bool isSelected,
    required VoidCallback onTap,
  }) {
    return ListTile(
      leading: Icon(
        icon,
        color: isSelected ? RedditColors.upvote : RedditColors.secondaryText,
      ),
      title: Text(
        label,
        style: TextStyle(
          fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
          color: isSelected ? RedditColors.upvote : RedditColors.primaryText,
        ),
      ),
      selected: isSelected,
      selectedTileColor: RedditColors.upvote.withValues(alpha: 0.1),
      onTap: onTap,
    );
  }

  Widget _buildCommunityItem(
    BuildContext context,
    Map<String, dynamic> category,
    bool isJoined,
    CommunityProvider provider,
  ) {
    final color = _parseColor(category['color']);

    return ListTile(
      onTap: () {
        provider.setCategory(category['id']);
        provider.setFeedType('category');
        Navigator.pop(context);
      },
      leading: Container(
        width: 36,
        height: 36,
        decoration: BoxDecoration(
          color: color,
          shape: BoxShape.circle,
        ),
        child: Icon(
          _getCategoryIcon(category['icon']),
          color: Colors.white,
          size: 18,
        ),
      ),
      title: Text(
        category['name'] ?? '',
        style: const TextStyle(
          fontWeight: FontWeight.w500,
          fontSize: 14,
        ),
      ),
      trailing: GestureDetector(
        onTap: () {
          final categoryId = category['id']?.toString();
          if (categoryId != null) {
            if (isJoined) {
              provider.leaveCommunity(categoryId);
            } else {
              provider.joinCommunity(categoryId);
            }
          }
        },
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          decoration: BoxDecoration(
            color: isJoined ? Colors.grey.shade200 : RedditColors.upvote,
            borderRadius: BorderRadius.circular(16),
          ),
          child: Text(
            isJoined ? 'Joined' : 'Join',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.bold,
              color: isJoined ? RedditColors.secondaryText : Colors.white,
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildNewPostsBanner(CommunityProvider provider) {
    return GestureDetector(
      onTap: () {
        provider.showNewPosts();
        _scrollController.animateTo(
          0,
          duration: const Duration(milliseconds: 300),
          curve: Curves.easeOut,
        );
      },
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.symmetric(vertical: 10),
        decoration: const BoxDecoration(
          color: RedditColors.upvote,
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.arrow_upward, color: Colors.white, size: 16),
            const SizedBox(width: 8),
            Text(
              '${provider.newPostsCount} new post${provider.newPostsCount > 1 ? 's' : ''}',
              style: const TextStyle(
                color: Colors.white,
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(width: 8),
            const Text(
              '• Tap to view',
              style: TextStyle(color: Colors.white70),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildEmptyState(CommunityProvider provider) {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Container(
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              color: RedditColors.upvote.withValues(alpha: 0.1),
              shape: BoxShape.circle,
            ),
            child: const Icon(
              Icons.pets,
              size: 64,
              color: RedditColors.upvote,
            ),
          ),
          const SizedBox(height: 24),
          Text(
            provider.feedType == 'following'
                ? 'No posts from people you follow'
                : 'No posts yet',
            style: const TextStyle(
              fontSize: 20,
              fontWeight: FontWeight.bold,
              color: RedditColors.primaryText,
            ),
          ),
          const SizedBox(height: 8),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 32),
            child: Text(
              provider.feedType == 'following'
                  ? 'Follow more pet owners to see their posts here!'
                  : 'Be the first to share something with the community!',
              style: TextStyle(color: RedditColors.secondaryText),
              textAlign: TextAlign.center,
            ),
          ),
          const SizedBox(height: 24),
          if (provider.feedType != 'following')
            ElevatedButton.icon(
              onPressed: () => Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => CreatePostScreen(categories: provider.categories),
                ),
              ),
              icon: const Icon(Icons.add),
              label: const Text('Create Post'),
              style: ElevatedButton.styleFrom(
                backgroundColor: RedditColors.upvote,
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(24),
                ),
              ),
            ),
          if (provider.feedType == 'following')
            ElevatedButton.icon(
              onPressed: _openSideMenu,
              icon: const Icon(Icons.explore),
              label: const Text('Explore Communities'),
              style: ElevatedButton.styleFrom(
                backgroundColor: RedditColors.upvote,
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(24),
                ),
              ),
            ),
        ],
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
