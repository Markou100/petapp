import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import '../../core/api_client.dart';
import '../../core/socket_service.dart';

class CommunityProvider extends ChangeNotifier {
  // Feed state
  List<Map<String, dynamic>> _posts = [];
  List<Map<String, dynamic>> _categories = [];
  String? _selectedCategoryId;
  String _sortBy = 'new';
  int _page = 1;
  bool _hasMore = true;
  bool _isLoading = false;
  bool _isLoadingMore = false;

  // Feed type: 'forYou' (default home), 'category', 'following'
  String _feedType = 'forYou';

  // Joined communities
  final Set<String> _joinedCommunities = {};

  // Vote cache
  final Map<String, String?> _voteCache = {};

  // Bookmark cache
  final Set<String> _bookmarkedPosts = {};

  // Real-time updates
  final List<Map<String, dynamic>> _newPosts = [];
  StreamSubscription? _newPostSub;
  StreamSubscription? _voteUpdateSub;

  // Location
  Position? _userPosition;

  // Search
  String _searchQuery = '';
  List<Map<String, dynamic>> _searchResults = [];
  bool _isSearching = false;

  // Getters
  List<Map<String, dynamic>> get posts => _posts;
  List<Map<String, dynamic>> get categories => _categories;
  String? get selectedCategoryId => _selectedCategoryId;
  String get sortBy => _sortBy;
  bool get isLoading => _isLoading;
  bool get isLoadingMore => _isLoadingMore;
  bool get hasMore => _hasMore;
  int get newPostsCount => _newPosts.length;
  String get feedType => _feedType;
  Set<String> get joinedCommunities => _joinedCommunities;
  String get searchQuery => _searchQuery;
  List<Map<String, dynamic>> get searchResults => _searchResults;
  bool get isSearching => _isSearching;

  // Check if user has joined a community
  bool hasJoinedCommunity(String? categoryId) {
    if (categoryId == null) return false;
    return _joinedCommunities.contains(categoryId);
  }

  // Initialize provider
  Future<void> initialize() async {
    await _detectLocation();
    await Future.wait([
      loadCategories(),
      loadJoinedCommunities(),
      loadPosts(refresh: true),
    ]);
    _setupSocketListeners();
  }

  Future<void> _detectLocation() async {
    try {
      LocationPermission permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.whileInUse ||
          permission == LocationPermission.always) {
        _userPosition = await Geolocator.getCurrentPosition();
      }
    } catch (e) {
      debugPrint('Location unavailable: $e');
    }
  }

  void _setupSocketListeners() {
    final socket = SocketService.instance;

    // Connect if not already connected
    socket.connect();

    // Listen for new posts
    _newPostSub = socket.onNewPost.listen((post) {
      // Check if post matches current filter
      if (_selectedCategoryId == null ||
          post['category_id'] == _selectedCategoryId) {
        _newPosts.insert(0, post);
        notifyListeners();
      }
    });

    // Listen for vote updates
    _voteUpdateSub = socket.onPostVoteUpdate.listen((data) {
      final postId = data['id'];
      final postIndex = _posts.indexWhere((p) => p['id'] == postId);
      if (postIndex != -1) {
        _posts[postIndex] = {
          ..._posts[postIndex],
          'upvotes': data['upvotes'],
          'downvotes': data['downvotes'],
        };
        notifyListeners();
      }
    });

    // Subscribe to current category if selected
    if (_selectedCategoryId != null) {
      socket.subscribeToCategory(_selectedCategoryId!);
    }
  }

  // Load categories
  Future<void> loadCategories() async {
    try {
      final data = await ApiClient.get('/community/categories');
      _categories = List<Map<String, dynamic>>.from(data);
      notifyListeners();
    } catch (e) {
      debugPrint('Error loading categories: $e');
    }
  }

  // Load posts
  Future<void> loadPosts({bool refresh = false}) async {
    if (_isLoading) return;

    if (refresh) {
      _page = 1;
      _hasMore = true;
      _isLoading = true;
      _newPosts.clear();
    } else {
      if (!_hasMore || _isLoadingMore) return;
      _isLoadingMore = true;
      _page++;
    }
    notifyListeners();

    try {
      String url;

      if (_feedType == 'forYou') {
        url = '/community/posts/feed?sort=$_sortBy&page=$_page&limit=20';
      } else if (_feedType == 'following') {
        url = '/community/feed/following?page=$_page&limit=20';
      } else if (_feedType == 'news') {
        url = '/community/posts?sort=new&page=$_page&limit=20';
      } else {
        url = '/community/posts?sort=$_sortBy&page=$_page&limit=20';
        if (_selectedCategoryId != null) {
          final category = _categories.firstWhere(
            (c) => c['id'] == _selectedCategoryId,
            orElse: () => {},
          );
          if (category.isNotEmpty) {
            url += '&category=${category['slug']}';
          }
        }
      }

      // Append location if available
      if (_userPosition != null) {
        url += '&lat=${_userPosition!.latitude}&lng=${_userPosition!.longitude}&radius_km=10';
      }

      final data = await ApiClient.get(url);
      final newPosts = List<Map<String, dynamic>>.from(data);

      // Apply cached votes
      for (final post in newPosts) {
        final cachedVote = _voteCache[post['id']];
        if (cachedVote != null) {
          post['user_vote'] = cachedVote;
        }
        // Apply bookmark state
        if (_bookmarkedPosts.contains(post['id'])) {
          post['is_bookmarked'] = true;
        }
      }

      if (refresh) {
        _posts = newPosts;
      } else {
        _posts.addAll(newPosts);
      }

      _hasMore = newPosts.length >= 20;
    } catch (e) {
      debugPrint('Error loading posts: $e');
      if (!refresh) _page--;
    } finally {
      _isLoading = false;
      _isLoadingMore = false;
      notifyListeners();
    }
  }

  // Set category filter
  void setCategory(String? categoryId) {
    if (_selectedCategoryId != categoryId) {
      // Unsubscribe from old category
      if (_selectedCategoryId != null) {
        SocketService.instance.unsubscribeFromCategory(_selectedCategoryId!);
      }

      _selectedCategoryId = categoryId;

      // Subscribe to new category
      if (categoryId != null) {
        SocketService.instance.subscribeToCategory(categoryId);
      }

      loadPosts(refresh: true);
    }
  }

  // Set sort order
  void setSortBy(String sort) {
    if (_sortBy != sort) {
      _sortBy = sort;
      loadPosts(refresh: true);
    }
  }

  // Vote on post
  Future<void> votePost(String postId, String vote) async {
    // Optimistic update
    final postIndex = _posts.indexWhere((p) => p['id'] == postId);
    if (postIndex == -1) return;

    final post = _posts[postIndex];
    final currentVote = post['user_vote'];
    final currentUpvotes = post['upvotes'] ?? 0;
    final currentDownvotes = post['downvotes'] ?? 0;

    // Calculate new values
    int newUpvotes = currentUpvotes;
    int newDownvotes = currentDownvotes;
    String? newVote;

    if (currentVote == vote) {
      // Remove vote
      newVote = null;
      if (vote == 'up') newUpvotes--;
      if (vote == 'down') newDownvotes--;
    } else {
      // Add/change vote
      newVote = vote;
      if (vote == 'up') {
        newUpvotes++;
        if (currentVote == 'down') newDownvotes--;
      } else {
        newDownvotes++;
        if (currentVote == 'up') newUpvotes--;
      }
    }

    // Update locally
    _posts[postIndex] = {
      ...post,
      'user_vote': newVote,
      'upvotes': newUpvotes,
      'downvotes': newDownvotes,
    };
    _voteCache[postId] = newVote;
    notifyListeners();

    // Send to server
    try {
      if (newVote == null) {
        await ApiClient.delete('/community/posts/$postId/vote');
      } else {
        await ApiClient.post('/community/posts/$postId/vote', {'vote': vote});
      }
    } catch (e) {
      // Revert on error
      _posts[postIndex] = post;
      _voteCache.remove(postId);
      notifyListeners();
      debugPrint('Error voting: $e');
    }
  }

  // Toggle bookmark
  Future<void> toggleBookmark(String postId) async {
    final postIndex = _posts.indexWhere((p) => p['id'] == postId);
    final isCurrentlyBookmarked = _bookmarkedPosts.contains(postId);

    // Optimistic update
    if (isCurrentlyBookmarked) {
      _bookmarkedPosts.remove(postId);
    } else {
      _bookmarkedPosts.add(postId);
    }

    if (postIndex != -1) {
      _posts[postIndex] = {
        ..._posts[postIndex],
        'is_bookmarked': !isCurrentlyBookmarked,
      };
    }
    notifyListeners();

    try {
      if (isCurrentlyBookmarked) {
        await ApiClient.delete('/community/posts/$postId/bookmark');
      } else {
        await ApiClient.post('/community/posts/$postId/bookmark', {});
      }
    } catch (e) {
      // Revert on error
      if (isCurrentlyBookmarked) {
        _bookmarkedPosts.add(postId);
      } else {
        _bookmarkedPosts.remove(postId);
      }
      if (postIndex != -1) {
        _posts[postIndex] = {
          ..._posts[postIndex],
          'is_bookmarked': isCurrentlyBookmarked,
        };
      }
      notifyListeners();
      debugPrint('Error toggling bookmark: $e');
    }
  }

  // Show new posts (add to feed)
  void showNewPosts() {
    if (_newPosts.isEmpty) return;

    _posts.insertAll(0, _newPosts);
    _newPosts.clear();
    notifyListeners();
  }

  // Set feed type
  void setFeedType(String type) {
    if (_feedType != type) {
      _feedType = type;
      _selectedCategoryId = null;
      loadPosts(refresh: true);
    }
  }

  // Join a community/category
  Future<void> joinCommunity(String categoryId) async {
    // Optimistic update
    _joinedCommunities.add(categoryId);
    _updatePostsJoinStatus(categoryId, true);
    notifyListeners();

    try {
      await ApiClient.post('/community/categories/$categoryId/join', {});
    } catch (e) {
      // Revert on error
      _joinedCommunities.remove(categoryId);
      _updatePostsJoinStatus(categoryId, false);
      notifyListeners();
      debugPrint('Error joining community: $e');
    }
  }

  // Leave a community/category
  Future<void> leaveCommunity(String categoryId) async {
    // Optimistic update
    _joinedCommunities.remove(categoryId);
    _updatePostsJoinStatus(categoryId, false);
    notifyListeners();

    try {
      await ApiClient.delete('/community/categories/$categoryId/join');
    } catch (e) {
      // Revert on error
      _joinedCommunities.add(categoryId);
      _updatePostsJoinStatus(categoryId, true);
      notifyListeners();
      debugPrint('Error leaving community: $e');
    }
  }

  // Update join status in posts
  void _updatePostsJoinStatus(String categoryId, bool joined) {
    for (int i = 0; i < _posts.length; i++) {
      if (_posts[i]['category_id'] == categoryId) {
        _posts[i] = {..._posts[i], 'user_joined': joined};
      }
    }
  }

  // Load joined communities
  Future<void> loadJoinedCommunities() async {
    try {
      final data = await ApiClient.get('/community/categories/joined');
      _joinedCommunities.clear();
      for (final item in data) {
        _joinedCommunities.add(item['id'].toString());
      }
      notifyListeners();
    } catch (e) {
      debugPrint('Error loading joined communities: $e');
    }
  }

  // Search posts
  Future<void> search(String query) async {
    _searchQuery = query;
    if (query.isEmpty) {
      _searchResults = [];
      _isSearching = false;
      notifyListeners();
      return;
    }

    _isSearching = true;
    notifyListeners();

    try {
      final data = await ApiClient.get('/community/search?q=${Uri.encodeComponent(query)}');
      _searchResults = List<Map<String, dynamic>>.from(data['posts'] ?? []);
    } catch (e) {
      debugPrint('Error searching: $e');
      _searchResults = [];
    } finally {
      _isSearching = false;
      notifyListeners();
    }
  }

  // Clear search
  void clearSearch() {
    _searchQuery = '';
    _searchResults = [];
    _isSearching = false;
    notifyListeners();
  }

  // Get post by ID (for details screen)
  Map<String, dynamic>? getPostById(String postId) {
    try {
      return _posts.firstWhere((p) => p['id'] == postId);
    } catch (_) {
      return null;
    }
  }

  // Update post in cache
  void updatePostInCache(Map<String, dynamic> updatedPost) {
    final index = _posts.indexWhere((p) => p['id'] == updatedPost['id']);
    if (index != -1) {
      _posts[index] = updatedPost;
      notifyListeners();
    }
  }

  // Remove post from cache
  void removePostFromCache(String postId) {
    _posts.removeWhere((p) => p['id'] == postId);
    _voteCache.remove(postId);
    _bookmarkedPosts.remove(postId);
    notifyListeners();
  }

  // Clear all cache
  void clearCache() {
    _posts.clear();
    _voteCache.clear();
    _bookmarkedPosts.clear();
    _newPosts.clear();
    _page = 1;
    _hasMore = true;
    notifyListeners();
  }

  @override
  void dispose() {
    _newPostSub?.cancel();
    _voteUpdateSub?.cancel();
    super.dispose();
  }
}

// Comments provider for post detail screen
class CommentsProvider extends ChangeNotifier {
  final String postId;
  List<Map<String, dynamic>> _comments = [];
  bool _isLoading = false;
  final Map<String, String?> _voteCache = {};
  StreamSubscription? _newCommentSub;
  StreamSubscription? _voteUpdateSub;
  StreamSubscription? _typingSub;
  final Set<String> _typingUsers = {};

  CommentsProvider({required this.postId}) {
    _setupSocketListeners();
  }

  List<Map<String, dynamic>> get comments => _comments;
  bool get isLoading => _isLoading;
  Set<String> get typingUsers => _typingUsers;

  void _setupSocketListeners() {
    final socket = SocketService.instance;

    // Subscribe to post room
    socket.subscribeToPost(postId);

    // Listen for new comments
    _newCommentSub = socket.onNewComment.listen((comment) {
      if (comment['post_id'] == postId) {
        _addCommentToTree(comment);
        notifyListeners();
      }
    });

    // Listen for vote updates
    _voteUpdateSub = socket.onCommentVoteUpdate.listen((data) {
      _updateCommentVotes(_comments, data['id'], data['upvotes'], data['downvotes']);
      notifyListeners();
    });

    // Listen for typing indicators
    _typingSub = socket.onUserTyping.listen((data) {
      if (data['postId'] == postId) {
        if (data['isTyping'] == true) {
          _typingUsers.add(data['userName']);
        } else {
          _typingUsers.remove(data['userName']);
        }
        notifyListeners();
      }
    });
  }

  void _addCommentToTree(Map<String, dynamic> comment) {
    if (comment['parent_id'] == null) {
      // Root level comment
      _comments.insert(0, {...comment, 'replies': []});
    } else {
      // Find parent and add as reply
      _addReplyToParent(_comments, comment['parent_id'], comment);
    }
  }

  bool _addReplyToParent(
    List<Map<String, dynamic>> comments,
    String parentId,
    Map<String, dynamic> reply,
  ) {
    for (int i = 0; i < comments.length; i++) {
      if (comments[i]['id'] == parentId) {
        final replies = comments[i]['replies'] as List<dynamic>? ?? [];
        replies.insert(0, {...reply, 'replies': []});
        comments[i]['replies'] = replies;
        return true;
      }

      final nestedReplies = comments[i]['replies'] as List<dynamic>?;
      if (nestedReplies != null && nestedReplies.isNotEmpty) {
        if (_addReplyToParent(
          nestedReplies.map((r) => Map<String, dynamic>.from(r)).toList(),
          parentId,
          reply,
        )) {
          return true;
        }
      }
    }
    return false;
  }

  void _updateCommentVotes(
    List<Map<String, dynamic>> comments,
    String commentId,
    int upvotes,
    int downvotes,
  ) {
    for (int i = 0; i < comments.length; i++) {
      if (comments[i]['id'] == commentId) {
        comments[i]['upvotes'] = upvotes;
        comments[i]['downvotes'] = downvotes;
        return;
      }

      final replies = comments[i]['replies'] as List<dynamic>?;
      if (replies != null && replies.isNotEmpty) {
        _updateCommentVotes(
          replies.map((r) => Map<String, dynamic>.from(r)).toList(),
          commentId,
          upvotes,
          downvotes,
        );
      }
    }
  }

  Future<void> loadComments() async {
    _isLoading = true;
    notifyListeners();

    try {
      final data = await ApiClient.get('/community/posts/$postId/comments');
      _comments = List<Map<String, dynamic>>.from(data);

      // Apply cached votes
      _applyCachedVotes(_comments);
    } catch (e) {
      debugPrint('Error loading comments: $e');
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  void _applyCachedVotes(List<Map<String, dynamic>> comments) {
    for (final comment in comments) {
      final cachedVote = _voteCache[comment['id']];
      if (cachedVote != null) {
        comment['user_vote'] = cachedVote;
      }

      // Apply to replies recursively
      final replies = comment['replies'] as List<dynamic>?;
      if (replies != null && replies.isNotEmpty) {
        _applyCachedVotes(
          replies.map((r) => Map<String, dynamic>.from(r)).toList(),
        );
      }
    }
  }

  Future<void> addComment(String content, {String? parentId}) async {
    try {
      final body = {'content': content};
      if (parentId != null) {
        body['parent_id'] = parentId;
      }

      await ApiClient.post('/community/posts/$postId/comments', body);
      // Comment will be added via socket event
    } catch (e) {
      debugPrint('Error adding comment: $e');
      rethrow;
    }
  }

  Future<void> voteComment(String commentId, String vote) async {
    // Find and update comment optimistically
    final updated = _updateCommentVote(_comments, commentId, vote);
    if (updated) {
      notifyListeners();
    }

    try {
      await ApiClient.post('/community/comments/$commentId/vote', {'vote': vote});
    } catch (e) {
      // Reload on error
      await loadComments();
      debugPrint('Error voting on comment: $e');
    }
  }

  bool _updateCommentVote(
    List<Map<String, dynamic>> comments,
    String commentId,
    String vote,
  ) {
    for (int i = 0; i < comments.length; i++) {
      if (comments[i]['id'] == commentId) {
        final comment = comments[i];
        final currentVote = comment['user_vote'];
        int upvotes = comment['upvotes'] ?? 0;
        int downvotes = comment['downvotes'] ?? 0;
        String? newVote;

        if (currentVote == vote) {
          newVote = null;
          if (vote == 'up') upvotes--;
          if (vote == 'down') downvotes--;
        } else {
          newVote = vote;
          if (vote == 'up') {
            upvotes++;
            if (currentVote == 'down') downvotes--;
          } else {
            downvotes++;
            if (currentVote == 'up') upvotes--;
          }
        }

        comments[i] = {
          ...comment,
          'user_vote': newVote,
          'upvotes': upvotes,
          'downvotes': downvotes,
        };
        _voteCache[commentId] = newVote;
        return true;
      }

      // Check replies
      final replies = comments[i]['replies'] as List<dynamic>?;
      if (replies != null && replies.isNotEmpty) {
        final replyList =
            replies.map((r) => Map<String, dynamic>.from(r)).toList();
        if (_updateCommentVote(replyList, commentId, vote)) {
          comments[i]['replies'] = replyList;
          return true;
        }
      }
    }
    return false;
  }

  void startTyping() {
    SocketService.instance.startTyping(postId);
  }

  void stopTyping() {
    SocketService.instance.stopTyping(postId);
  }

  @override
  void dispose() {
    SocketService.instance.unsubscribeFromPost(postId);
    _newCommentSub?.cancel();
    _voteUpdateSub?.cancel();
    _typingSub?.cancel();
    super.dispose();
  }
}
