import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:socket_io_client/socket_io_client.dart' as IO;
import 'api_client.dart';

class SocketService {
  static SocketService? _instance;
  static SocketService get instance => _instance ??= SocketService._();

  IO.Socket? _socket;
  bool _isConnected = false;
  String? _currentPostId;

  // Event streams
  final _newPostController = StreamController<Map<String, dynamic>>.broadcast();
  final _postVoteUpdateController = StreamController<Map<String, dynamic>>.broadcast();
  final _newCommentController = StreamController<Map<String, dynamic>>.broadcast();
  final _commentVoteUpdateController = StreamController<Map<String, dynamic>>.broadcast();
  final _notificationController = StreamController<Map<String, dynamic>>.broadcast();
  final _karmaUpdateController = StreamController<int>.broadcast();
  final _newFollowerController = StreamController<Map<String, dynamic>>.broadcast();
  final _userTypingController = StreamController<Map<String, dynamic>>.broadcast();

  // Public streams
  Stream<Map<String, dynamic>> get onNewPost => _newPostController.stream;
  Stream<Map<String, dynamic>> get onPostVoteUpdate => _postVoteUpdateController.stream;
  Stream<Map<String, dynamic>> get onNewComment => _newCommentController.stream;
  Stream<Map<String, dynamic>> get onCommentVoteUpdate => _commentVoteUpdateController.stream;
  Stream<Map<String, dynamic>> get onNotification => _notificationController.stream;
  Stream<int> get onKarmaUpdate => _karmaUpdateController.stream;
  Stream<Map<String, dynamic>> get onNewFollower => _newFollowerController.stream;
  Stream<Map<String, dynamic>> get onUserTyping => _userTypingController.stream;

  bool get isConnected => _isConnected;

  SocketService._();

  Future<void> connect({String? token}) async {
    if (_socket != null && _isConnected) return;

    final baseUrl = ApiClient.baseUrl.replaceAll('/api', '');

    _socket = IO.io(
      baseUrl,
      IO.OptionBuilder()
          .setTransports(['websocket', 'polling'])
          .enableAutoConnect()
          .enableReconnection()
          .setReconnectionAttempts(10)
          .setReconnectionDelay(1000)
          .setReconnectionDelayMax(5000)
          .setAuth({'token': token ?? ''})
          .build(),
    );

    _setupEventListeners();
  }

  void _setupEventListeners() {
    _socket?.onConnect((_) {
      _isConnected = true;
      debugPrint('Socket connected');
    });

    _socket?.onDisconnect((_) {
      _isConnected = false;
      debugPrint('Socket disconnected');
    });

    _socket?.onConnectError((error) {
      debugPrint('Socket connection error: $error');
    });

    _socket?.onError((error) {
      debugPrint('Socket error: $error');
    });

    // Post events
    _socket?.on('new_post', (data) {
      _newPostController.add(Map<String, dynamic>.from(data));
    });

    _socket?.on('post_vote_update', (data) {
      _postVoteUpdateController.add(Map<String, dynamic>.from(data));
    });

    _socket?.on('post_updated', (data) {
      // Handle post updates if needed
    });

    _socket?.on('post_deleted', (data) {
      // Handle post deletion if needed
    });

    // Comment events
    _socket?.on('new_comment', (data) {
      _newCommentController.add(Map<String, dynamic>.from(data));
    });

    _socket?.on('comment_vote_update', (data) {
      _commentVoteUpdateController.add(Map<String, dynamic>.from(data));
    });

    _socket?.on('comment_deleted', (data) {
      // Handle comment deletion if needed
    });

    // User events
    _socket?.on('notification', (data) {
      _notificationController.add(Map<String, dynamic>.from(data));
    });

    _socket?.on('karma_update', (data) {
      _karmaUpdateController.add(data['karma'] as int);
    });

    _socket?.on('new_follower', (data) {
      _newFollowerController.add(Map<String, dynamic>.from(data));
    });

    // Typing indicators
    _socket?.on('user_typing', (data) {
      _userTypingController.add({
        ...Map<String, dynamic>.from(data),
        'isTyping': true,
      });
    });

    _socket?.on('user_stopped_typing', (data) {
      _userTypingController.add({
        ...Map<String, dynamic>.from(data),
        'isTyping': false,
      });
    });
  }

  // Subscribe to a category
  void subscribeToCategory(String categoryId) {
    _socket?.emit('subscribe:category', categoryId);
  }

  // Unsubscribe from a category
  void unsubscribeFromCategory(String categoryId) {
    _socket?.emit('unsubscribe:category', categoryId);
  }

  // Subscribe to a post (for real-time comments)
  void subscribeToPost(String postId) {
    if (_currentPostId != null && _currentPostId != postId) {
      unsubscribeFromPost(_currentPostId!);
    }
    _currentPostId = postId;
    _socket?.emit('subscribe:post', postId);
  }

  // Unsubscribe from a post
  void unsubscribeFromPost(String postId) {
    _socket?.emit('unsubscribe:post', postId);
    if (_currentPostId == postId) {
      _currentPostId = null;
    }
  }

  // Start typing indicator
  void startTyping(String postId) {
    _socket?.emit('typing:start', postId);
  }

  // Stop typing indicator
  void stopTyping(String postId) {
    _socket?.emit('typing:stop', postId);
  }

  // Disconnect
  void disconnect() {
    _socket?.disconnect();
    _socket?.dispose();
    _socket = null;
    _isConnected = false;
  }

  // Dispose
  void dispose() {
    disconnect();
    _newPostController.close();
    _postVoteUpdateController.close();
    _newCommentController.close();
    _commentVoteUpdateController.close();
    _notificationController.close();
    _karmaUpdateController.close();
    _newFollowerController.close();
    _userTypingController.close();
  }
}
