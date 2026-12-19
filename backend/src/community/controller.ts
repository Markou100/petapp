import { Request, Response } from 'express';
import { pool } from '../config/db';
import {
  emitNewPost,
  emitPostUpdated,
  emitPostDeleted,
  emitVoteUpdate,
  emitNewComment,
  emitCommentDeleted,
  emitNewFollower,
  emitKarmaUpdate,
} from './events';
import { getCachedCategories, invalidatePostCache } from '../realtime/cache';

// ============== CATEGORIES ==============

export const getCategories = async (req: Request, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT * FROM community_categories WHERE is_active = TRUE ORDER BY sort_order ASC`
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Error getting categories:', error);
    res.status(500).json({ error: 'Failed to get categories' });
  }
};

// ============== POSTS ==============

export const getPosts = async (req: Request, res: Response) => {
  const userId = (req as any).user?.id;
  const {
    category, sort = 'hot', page = 1, limit = 20,
    lat, lng, radius_km, search
  } = req.query;
  const offset = (Number(page) - 1) * Number(limit);

  try {
    let query = `
      SELECT
        p.*,
        u.name as author_name,
        u.email as author_email,
        u.role as author_role,
        u.license_verified as author_is_verified_vet,
        u.community_karma as author_karma,
        c.name as category_name,
        c.slug as category_slug,
        c.color as category_color,
        c.icon as category_icon,
        pet.name as pet_name,
        pet.species as pet_species,
        pet.photo_url as pet_photo_url
    `;

    // Add user's vote if authenticated
    if (userId) {
      query += `,
        (SELECT vote FROM community_votes WHERE user_id = $1 AND post_id = p.id) as user_vote,
        EXISTS(SELECT 1 FROM post_bookmarks WHERE user_id = $1 AND post_id = p.id) as is_bookmarked
      `;
    }

    query += `
      FROM community_posts p
      LEFT JOIN users u ON p.author_id = u.id
      LEFT JOIN community_categories c ON p.category_id = c.id
      LEFT JOIN pets pet ON p.pet_id = pet.id
      WHERE p.is_removed = FALSE AND p.visibility = 'public'
    `;

    const params: any[] = userId ? [userId] : [];
    let paramIndex = userId ? 2 : 1;

    // Category filter
    if (category) {
      query += ` AND c.slug = $${paramIndex++}`;
      params.push(category);
    }

    // Location filter
    if (lat && lng && radius_km) {
      query += ` AND (
        6371 * acos(
          cos(radians($${paramIndex})) * cos(radians(p.location_lat)) *
          cos(radians(p.location_lng) - radians($${paramIndex + 1})) +
          sin(radians($${paramIndex})) * sin(radians(p.location_lat))
        )
      ) <= $${paramIndex + 2}`;
      params.push(lat, lng, radius_km);
      paramIndex += 3;
    }

    // Search filter
    if (search) {
      query += ` AND (
        to_tsvector('english', coalesce(p.title, '') || ' ' || coalesce(p.content, ''))
        @@ plainto_tsquery('english', $${paramIndex++})
      )`;
      params.push(search);
    }

    // Sorting
    switch (sort) {
      case 'new':
        query += ` ORDER BY p.created_at DESC`;
        break;
      case 'top':
        query += ` ORDER BY p.score DESC, p.created_at DESC`;
        break;
      case 'hot':
      default:
        query += ` ORDER BY p.hot_score DESC`;
        break;
    }

    query += ` LIMIT $${paramIndex++} OFFSET $${paramIndex}`;
    params.push(limit, offset);

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Error getting posts:', error);
    res.status(500).json({ error: 'Failed to get posts' });
  }
};

export const getPost = async (req: Request, res: Response) => {
  const userId = (req as any).user?.id;
  const { id } = req.params;

  try {
    let query = `
      SELECT
        p.*,
        u.name as author_name,
        u.email as author_email,
        u.role as author_role,
        u.license_verified as author_is_verified_vet,
        u.community_karma as author_karma,
        u.avatar_url as author_avatar_url,
        c.name as category_name,
        c.slug as category_slug,
        c.color as category_color,
        c.icon as category_icon,
        pet.name as pet_name,
        pet.species as pet_species,
        pet.breed as pet_breed,
        pet.photo_url as pet_photo_url
    `;

    const params: any[] = [id];

    if (userId) {
      query += `,
        (SELECT vote FROM community_votes WHERE user_id = $2 AND post_id = p.id) as user_vote,
        EXISTS(SELECT 1 FROM post_bookmarks WHERE user_id = $2 AND post_id = p.id) as is_bookmarked
      `;
      params.push(userId);
    }

    query += `
      FROM community_posts p
      LEFT JOIN users u ON p.author_id = u.id
      LEFT JOIN community_categories c ON p.category_id = c.id
      LEFT JOIN pets pet ON p.pet_id = pet.id
      WHERE p.id = $1 AND p.is_removed = FALSE
    `;

    const result = await pool.query(query, params);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Post not found' });
    }

    // Increment view count
    await pool.query(
      'UPDATE community_posts SET view_count = view_count + 1 WHERE id = $1',
      [id]
    );

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error getting post:', error);
    res.status(500).json({ error: 'Failed to get post' });
  }
};

export const createPost = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const {
    title, content, category_id, post_type = 'text',
    link_url, pet_id, visibility = 'public',
    location_lat, location_lng, location_name
  } = req.body;

  // Handle uploaded images
  const files = req.files as Express.Multer.File[];
  const mediaUrls = files?.map(f => `/uploads/community/${f.filename}`) || [];

  try {
    const result = await pool.query(
      `INSERT INTO community_posts
        (author_id, title, content, category_id, post_type, link_url, pet_id,
         visibility, location_lat, location_lng, location_name, media_urls)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING *`,
      [userId, title, content, category_id, post_type, link_url, pet_id,
       visibility, location_lat, location_lng, location_name, JSON.stringify(mediaUrls)]
    );

    // Emit real-time event for new post
    emitNewPost(result.rows[0].id);

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Error creating post:', error);
    res.status(500).json({ error: 'Failed to create post' });
  }
};

export const updatePost = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;
  const { title, content, category_id, visibility } = req.body;

  try {
    // Check ownership
    const post = await pool.query(
      'SELECT author_id FROM community_posts WHERE id = $1',
      [id]
    );

    if (post.rows.length === 0) {
      return res.status(404).json({ error: 'Post not found' });
    }

    if (post.rows[0].author_id !== userId) {
      return res.status(403).json({ error: 'Not authorized to edit this post' });
    }

    const result = await pool.query(
      `UPDATE community_posts
       SET title = COALESCE($1, title),
           content = COALESCE($2, content),
           category_id = COALESCE($3, category_id),
           visibility = COALESCE($4, visibility),
           updated_at = NOW()
       WHERE id = $5
       RETURNING *`,
      [title, content, category_id, visibility, id]
    );

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error updating post:', error);
    res.status(500).json({ error: 'Failed to update post' });
  }
};

export const deletePost = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;

  try {
    const post = await pool.query(
      'SELECT author_id FROM community_posts WHERE id = $1',
      [id]
    );

    if (post.rows.length === 0) {
      return res.status(404).json({ error: 'Post not found' });
    }

    if (post.rows[0].author_id !== userId) {
      return res.status(403).json({ error: 'Not authorized to delete this post' });
    }

    // Soft delete
    await pool.query(
      'UPDATE community_posts SET is_removed = TRUE, removed_at = NOW() WHERE id = $1',
      [id]
    );

    res.json({ message: 'Post deleted successfully' });
  } catch (error) {
    console.error('Error deleting post:', error);
    res.status(500).json({ error: 'Failed to delete post' });
  }
};

// ============== VOTING ==============

export const votePost = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;
  const { vote } = req.body; // 'up' or 'down'

  if (!['up', 'down'].includes(vote)) {
    return res.status(400).json({ error: 'Invalid vote type' });
  }

  try {
    // Check if already voted
    const existing = await pool.query(
      'SELECT id, vote FROM community_votes WHERE user_id = $1 AND post_id = $2',
      [userId, id]
    );

    if (existing.rows.length > 0) {
      if (existing.rows[0].vote === vote) {
        // Same vote, remove it
        await pool.query(
          'DELETE FROM community_votes WHERE id = $1',
          [existing.rows[0].id]
        );
        // Emit vote update
        emitVoteUpdate('post', id);
        return res.json({ message: 'Vote removed', vote: null });
      } else {
        // Different vote, update it
        await pool.query(
          'UPDATE community_votes SET vote = $1 WHERE id = $2',
          [vote, existing.rows[0].id]
        );
        // Emit vote update
        emitVoteUpdate('post', id);
        return res.json({ message: 'Vote updated', vote });
      }
    }

    // New vote
    await pool.query(
      'INSERT INTO community_votes (user_id, post_id, vote) VALUES ($1, $2, $3)',
      [userId, id, vote]
    );

    // Emit vote update
    emitVoteUpdate('post', id);

    res.json({ message: 'Vote recorded', vote });
  } catch (error) {
    console.error('Error voting on post:', error);
    res.status(500).json({ error: 'Failed to vote' });
  }
};

export const removePostVote = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;

  try {
    await pool.query(
      'DELETE FROM community_votes WHERE user_id = $1 AND post_id = $2',
      [userId, id]
    );
    res.json({ message: 'Vote removed' });
  } catch (error) {
    console.error('Error removing vote:', error);
    res.status(500).json({ error: 'Failed to remove vote' });
  }
};

// ============== COMMENTS ==============

export const getComments = async (req: Request, res: Response) => {
  const userId = (req as any).user?.id;
  const { postId } = req.params;
  const { sort = 'best' } = req.query;

  try {
    let query = `
      SELECT
        c.*,
        u.name as author_name,
        u.email as author_email,
        u.role as author_role,
        u.license_verified as author_is_verified_vet,
        u.community_karma as author_karma,
        u.avatar_url as author_avatar_url
    `;

    const params: any[] = [postId];

    if (userId) {
      query += `,
        (SELECT vote FROM community_votes WHERE user_id = $2 AND comment_id = c.id) as user_vote
      `;
      params.push(userId);
    }

    query += `
      FROM community_comments c
      LEFT JOIN users u ON c.author_id = u.id
      WHERE c.post_id = $1 AND c.is_removed = FALSE
    `;

    // Sorting
    switch (sort) {
      case 'new':
        query += ` ORDER BY c.created_at DESC`;
        break;
      case 'old':
        query += ` ORDER BY c.created_at ASC`;
        break;
      case 'best':
      default:
        query += ` ORDER BY c.path, c.score DESC`;
        break;
    }

    const result = await pool.query(query, params);

    // Build threaded structure
    const comments = result.rows;
    const commentMap = new Map();
    const rootComments: any[] = [];

    comments.forEach(comment => {
      comment.replies = [];
      commentMap.set(comment.id, comment);
    });

    comments.forEach(comment => {
      if (comment.parent_id && commentMap.has(comment.parent_id)) {
        commentMap.get(comment.parent_id).replies.push(comment);
      } else if (!comment.parent_id) {
        rootComments.push(comment);
      }
    });

    res.json(rootComments);
  } catch (error) {
    console.error('Error getting comments:', error);
    res.status(500).json({ error: 'Failed to get comments' });
  }
};

export const createComment = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { postId } = req.params;
  const { content, parent_id } = req.body;

  try {
    // Check if post exists and is not locked
    const post = await pool.query(
      'SELECT id, author_id, is_locked FROM community_posts WHERE id = $1 AND is_removed = FALSE',
      [postId]
    );

    if (post.rows.length === 0) {
      return res.status(404).json({ error: 'Post not found' });
    }

    if (post.rows[0].is_locked) {
      return res.status(403).json({ error: 'Post is locked' });
    }

    // If replying, check parent exists and depth
    if (parent_id) {
      const parent = await pool.query(
        'SELECT depth FROM community_comments WHERE id = $1',
        [parent_id]
      );
      if (parent.rows.length === 0) {
        return res.status(404).json({ error: 'Parent comment not found' });
      }
      if (parent.rows[0].depth >= 5) {
        return res.status(400).json({ error: 'Maximum reply depth reached' });
      }
    }

    const result = await pool.query(
      `INSERT INTO community_comments (post_id, author_id, parent_id, content)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [postId, userId, parent_id || null, content]
    );

    // Get full comment with author info
    const comment = await pool.query(
      `SELECT c.*, u.name as author_name, u.role as author_role,
              u.license_verified as author_is_verified_vet
       FROM community_comments c
       JOIN users u ON c.author_id = u.id
       WHERE c.id = $1`,
      [result.rows[0].id]
    );

    // Emit real-time event for new comment
    emitNewComment(result.rows[0].id, postId);

    res.status(201).json(comment.rows[0]);
  } catch (error) {
    console.error('Error creating comment:', error);
    res.status(500).json({ error: 'Failed to create comment' });
  }
};

export const updateComment = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;
  const { content } = req.body;

  try {
    const comment = await pool.query(
      'SELECT author_id FROM community_comments WHERE id = $1',
      [id]
    );

    if (comment.rows.length === 0) {
      return res.status(404).json({ error: 'Comment not found' });
    }

    if (comment.rows[0].author_id !== userId) {
      return res.status(403).json({ error: 'Not authorized' });
    }

    const result = await pool.query(
      `UPDATE community_comments
       SET content = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [content, id]
    );

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error updating comment:', error);
    res.status(500).json({ error: 'Failed to update comment' });
  }
};

export const deleteComment = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;

  try {
    const comment = await pool.query(
      'SELECT author_id FROM community_comments WHERE id = $1',
      [id]
    );

    if (comment.rows.length === 0) {
      return res.status(404).json({ error: 'Comment not found' });
    }

    if (comment.rows[0].author_id !== userId) {
      return res.status(403).json({ error: 'Not authorized' });
    }

    await pool.query(
      'UPDATE community_comments SET is_removed = TRUE, removed_at = NOW() WHERE id = $1',
      [id]
    );

    res.json({ message: 'Comment deleted' });
  } catch (error) {
    console.error('Error deleting comment:', error);
    res.status(500).json({ error: 'Failed to delete comment' });
  }
};

export const voteComment = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;
  const { vote } = req.body;

  if (!['up', 'down'].includes(vote)) {
    return res.status(400).json({ error: 'Invalid vote type' });
  }

  try {
    const existing = await pool.query(
      'SELECT id, vote FROM community_votes WHERE user_id = $1 AND comment_id = $2',
      [userId, id]
    );

    if (existing.rows.length > 0) {
      if (existing.rows[0].vote === vote) {
        await pool.query('DELETE FROM community_votes WHERE id = $1', [existing.rows[0].id]);
        return res.json({ message: 'Vote removed', vote: null });
      } else {
        await pool.query('UPDATE community_votes SET vote = $1 WHERE id = $2', [vote, existing.rows[0].id]);
        return res.json({ message: 'Vote updated', vote });
      }
    }

    await pool.query(
      'INSERT INTO community_votes (user_id, comment_id, vote) VALUES ($1, $2, $3)',
      [userId, id, vote]
    );

    res.json({ message: 'Vote recorded', vote });
  } catch (error) {
    console.error('Error voting on comment:', error);
    res.status(500).json({ error: 'Failed to vote' });
  }
};

// ============== BOOKMARKS ==============

export const bookmarkPost = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;

  try {
    await pool.query(
      'INSERT INTO post_bookmarks (user_id, post_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [userId, id]
    );
    res.json({ message: 'Post bookmarked' });
  } catch (error) {
    console.error('Error bookmarking post:', error);
    res.status(500).json({ error: 'Failed to bookmark post' });
  }
};

export const removeBookmark = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;

  try {
    await pool.query(
      'DELETE FROM post_bookmarks WHERE user_id = $1 AND post_id = $2',
      [userId, id]
    );
    res.json({ message: 'Bookmark removed' });
  } catch (error) {
    console.error('Error removing bookmark:', error);
    res.status(500).json({ error: 'Failed to remove bookmark' });
  }
};

export const getBookmarks = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { page = 1, limit = 20 } = req.query;
  const offset = (Number(page) - 1) * Number(limit);

  try {
    const result = await pool.query(
      `SELECT p.*, u.name as author_name, c.name as category_name, c.color as category_color
       FROM post_bookmarks b
       JOIN community_posts p ON b.post_id = p.id
       LEFT JOIN users u ON p.author_id = u.id
       LEFT JOIN community_categories c ON p.category_id = c.id
       WHERE b.user_id = $1 AND p.is_removed = FALSE
       ORDER BY b.created_at DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit, offset]
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Error getting bookmarks:', error);
    res.status(500).json({ error: 'Failed to get bookmarks' });
  }
};

// ============== FOLLOWS ==============

export const followUser = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;

  if (userId === id) {
    return res.status(400).json({ error: 'Cannot follow yourself' });
  }

  try {
    const result = await pool.query(
      'INSERT INTO user_follows (follower_id, following_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING *',
      [userId, id]
    );

    // Emit new follower event if this is a new follow
    if (result.rows.length > 0) {
      emitNewFollower(userId, id);
    }

    res.json({ message: 'Following user' });
  } catch (error) {
    console.error('Error following user:', error);
    res.status(500).json({ error: 'Failed to follow user' });
  }
};

export const unfollowUser = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;

  try {
    await pool.query(
      'DELETE FROM user_follows WHERE follower_id = $1 AND following_id = $2',
      [userId, id]
    );
    res.json({ message: 'Unfollowed user' });
  } catch (error) {
    console.error('Error unfollowing user:', error);
    res.status(500).json({ error: 'Failed to unfollow user' });
  }
};

export const getFollowers = async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const result = await pool.query(
      `SELECT u.id, u.name, u.email, u.avatar_url, u.community_karma, u.role, u.license_verified
       FROM user_follows f
       JOIN users u ON f.follower_id = u.id
       WHERE f.following_id = $1
       ORDER BY f.created_at DESC`,
      [id]
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Error getting followers:', error);
    res.status(500).json({ error: 'Failed to get followers' });
  }
};

export const getFollowing = async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const result = await pool.query(
      `SELECT u.id, u.name, u.email, u.avatar_url, u.community_karma, u.role, u.license_verified
       FROM user_follows f
       JOIN users u ON f.following_id = u.id
       WHERE f.follower_id = $1
       ORDER BY f.created_at DESC`,
      [id]
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Error getting following:', error);
    res.status(500).json({ error: 'Failed to get following' });
  }
};

// ============== USER PROFILE ==============

export const getCommunityProfile = async (req: Request, res: Response) => {
  const currentUserId = (req as any).user?.id;
  const { id } = req.params;

  try {
    let query = `
      SELECT
        u.id, u.name, u.email, u.bio, u.avatar_url, u.banner_url,
        u.community_karma, u.post_count, u.comment_count,
        u.role, u.license_verified, u.show_pets_on_profile,
        u.created_at,
        (SELECT COUNT(*) FROM user_follows WHERE following_id = u.id) as followers_count,
        (SELECT COUNT(*) FROM user_follows WHERE follower_id = u.id) as following_count
    `;

    const params: any[] = [id];

    if (currentUserId) {
      query += `,
        EXISTS(SELECT 1 FROM user_follows WHERE follower_id = $2 AND following_id = u.id) as is_following
      `;
      params.push(currentUserId);
    }

    query += ` FROM users u WHERE u.id = $1`;

    const result = await pool.query(query, params);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const profile = result.rows[0];

    // Get user's pets if enabled
    let pets: any[] = [];
    if (profile.show_pets_on_profile) {
      const petsResult = await pool.query(
        'SELECT id, name, species, breed, photo_url FROM pets WHERE owner_id = $1',
        [id]
      );
      pets = petsResult.rows;
    }

    // Get user's recent posts
    const postsResult = await pool.query(
      `SELECT p.*, c.name as category_name, c.color as category_color
       FROM community_posts p
       LEFT JOIN community_categories c ON p.category_id = c.id
       WHERE p.author_id = $1 AND p.is_removed = FALSE AND p.visibility = 'public'
       ORDER BY p.created_at DESC
       LIMIT 20`,
      [id]
    );

    res.json({
      user: profile,
      posts: postsResult.rows,
      pets: pets,
      is_following: profile.is_following || false,
      is_current_user: currentUserId === id
    });
  } catch (error) {
    console.error('Error getting community profile:', error);
    res.status(500).json({ error: 'Failed to get profile' });
  }
};

export const getUserPosts = async (req: Request, res: Response) => {
  const { id } = req.params;
  const { page = 1, limit = 20 } = req.query;
  const offset = (Number(page) - 1) * Number(limit);

  try {
    const result = await pool.query(
      `SELECT p.*, c.name as category_name, c.color as category_color
       FROM community_posts p
       LEFT JOIN community_categories c ON p.category_id = c.id
       WHERE p.author_id = $1 AND p.is_removed = FALSE AND p.visibility = 'public'
       ORDER BY p.created_at DESC
       LIMIT $2 OFFSET $3`,
      [id, limit, offset]
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Error getting user posts:', error);
    res.status(500).json({ error: 'Failed to get posts' });
  }
};

export const updateCommunityProfile = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { bio, show_pets_on_profile, show_activity_on_profile, allow_location_sharing } = req.body;

  // Handle avatar upload
  const file = req.file;
  const avatarUrl = file ? `/uploads/community/${file.filename}` : undefined;

  try {
    const result = await pool.query(
      `UPDATE users
       SET bio = COALESCE($1, bio),
           avatar_url = COALESCE($2, avatar_url),
           show_pets_on_profile = COALESCE($3, show_pets_on_profile),
           show_activity_on_profile = COALESCE($4, show_activity_on_profile),
           allow_location_sharing = COALESCE($5, allow_location_sharing)
       WHERE id = $6
       RETURNING id, name, email, bio, avatar_url, community_karma,
                 show_pets_on_profile, show_activity_on_profile, allow_location_sharing`,
      [bio, avatarUrl, show_pets_on_profile, show_activity_on_profile, allow_location_sharing, userId]
    );
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error updating profile:', error);
    res.status(500).json({ error: 'Failed to update profile' });
  }
};

// ============== FOLLOWING FEED ==============

export const getFollowingFeed = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { page = 1, limit = 20 } = req.query;
  const offset = (Number(page) - 1) * Number(limit);

  try {
    const result = await pool.query(
      `SELECT p.*, u.name as author_name, u.avatar_url as author_avatar_url,
              u.role as author_role, u.license_verified as author_is_verified_vet,
              c.name as category_name, c.color as category_color,
              (SELECT vote FROM community_votes WHERE user_id = $1 AND post_id = p.id) as user_vote
       FROM community_posts p
       JOIN users u ON p.author_id = u.id
       LEFT JOIN community_categories c ON p.category_id = c.id
       WHERE p.author_id IN (SELECT following_id FROM user_follows WHERE follower_id = $1)
         AND p.is_removed = FALSE AND p.visibility = 'public'
       ORDER BY p.created_at DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit, offset]
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Error getting following feed:', error);
    res.status(500).json({ error: 'Failed to get feed' });
  }
};

// ============== REPORTS ==============

export const reportPost = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;
  const { reason, details } = req.body;

  try {
    await pool.query(
      'INSERT INTO community_reports (reporter_id, post_id, reason, details) VALUES ($1, $2, $3, $4)',
      [userId, id, reason, details]
    );
    res.json({ message: 'Report submitted' });
  } catch (error) {
    console.error('Error reporting post:', error);
    res.status(500).json({ error: 'Failed to submit report' });
  }
};

export const reportComment = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;
  const { reason, details } = req.body;

  try {
    await pool.query(
      'INSERT INTO community_reports (reporter_id, comment_id, reason, details) VALUES ($1, $2, $3, $4)',
      [userId, id, reason, details]
    );
    res.json({ message: 'Report submitted' });
  } catch (error) {
    console.error('Error reporting comment:', error);
    res.status(500).json({ error: 'Failed to submit report' });
  }
};

// ============== SEARCH ==============

export const search = async (req: Request, res: Response) => {
  const { q, type = 'posts', page = 1, limit = 20 } = req.query;
  const offset = (Number(page) - 1) * Number(limit);

  if (!q) {
    return res.status(400).json({ error: 'Search query required' });
  }

  try {
    let result;

    if (type === 'users') {
      result = await pool.query(
        `SELECT id, name, email, avatar_url, community_karma, role, license_verified
         FROM users
         WHERE name ILIKE $1 OR email ILIKE $1
         ORDER BY community_karma DESC
         LIMIT $2 OFFSET $3`,
        [`%${q}%`, limit, offset]
      );
    } else {
      // Search posts
      result = await pool.query(
        `SELECT p.*, u.name as author_name, c.name as category_name, c.color as category_color
         FROM community_posts p
         LEFT JOIN users u ON p.author_id = u.id
         LEFT JOIN community_categories c ON p.category_id = c.id
         WHERE p.is_removed = FALSE AND p.visibility = 'public'
           AND (
             to_tsvector('english', coalesce(p.title, '') || ' ' || coalesce(p.content, ''))
             @@ plainto_tsquery('english', $1)
             OR p.title ILIKE $2
           )
         ORDER BY p.score DESC
         LIMIT $3 OFFSET $4`,
        [q, `%${q}%`, limit, offset]
      );
    }

    res.json(result.rows);
  } catch (error) {
    console.error('Error searching:', error);
    res.status(500).json({ error: 'Search failed' });
  }
};

// ============== NEARBY POSTS ==============

export const getNearbyPosts = async (req: Request, res: Response) => {
  const userId = (req as any).user?.id;
  const { lat, lng, radius = 10 } = req.query;

  if (!lat || !lng) {
    return res.status(400).json({ error: 'Latitude and longitude required' });
  }

  try {
    let query = `
      SELECT
        p.*,
        u.name as author_name,
        u.avatar_url as author_avatar_url,
        u.license_verified as author_is_verified_vet,
        c.name as category_name,
        c.color as category_color,
        (
          6371 * acos(
            cos(radians($1)) * cos(radians(p.location_lat)) *
            cos(radians(p.location_lng) - radians($2)) +
            sin(radians($1)) * sin(radians(p.location_lat))
          )
        ) as distance_km
    `;

    const params: any[] = [lat, lng];
    let paramIndex = 3;

    if (userId) {
      query += `,
        (SELECT vote FROM community_votes WHERE user_id = $${paramIndex} AND post_id = p.id) as user_vote
      `;
      params.push(userId);
      paramIndex++;
    }

    query += `
      FROM community_posts p
      LEFT JOIN users u ON p.author_id = u.id
      LEFT JOIN community_categories c ON p.category_id = c.id
      WHERE p.is_removed = FALSE
        AND p.visibility = 'public'
        AND p.location_lat IS NOT NULL
        AND p.location_lng IS NOT NULL
        AND (
          6371 * acos(
            cos(radians($1)) * cos(radians(p.location_lat)) *
            cos(radians(p.location_lng) - radians($2)) +
            sin(radians($1)) * sin(radians(p.location_lat))
          )
        ) <= $${paramIndex}
      ORDER BY distance_km ASC
      LIMIT 100
    `;
    params.push(radius);

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Error getting nearby posts:', error);
    res.status(500).json({ error: 'Failed to get nearby posts' });
  }
};

// ============== REAL-TIME UPDATES ==============

export const getPostUpdates = async (req: Request, res: Response) => {
  const userId = (req as any).user?.id;
  const { since, category } = req.query;

  if (!since) {
    return res.status(400).json({ error: 'Since timestamp required' });
  }

  try {
    // Get new posts since timestamp
    let postsQuery = `
      SELECT
        p.*,
        u.name as author_name,
        u.avatar_url as author_avatar_url,
        u.license_verified as author_is_verified_vet,
        c.name as category_name,
        c.color as category_color
    `;

    const params: any[] = [since];
    let paramIndex = 2;

    if (userId) {
      postsQuery += `,
        (SELECT vote FROM community_votes WHERE user_id = $${paramIndex} AND post_id = p.id) as user_vote,
        EXISTS(SELECT 1 FROM post_bookmarks WHERE user_id = $${paramIndex} AND post_id = p.id) as is_bookmarked
      `;
      params.push(userId);
      paramIndex++;
    }

    postsQuery += `
      FROM community_posts p
      LEFT JOIN users u ON p.author_id = u.id
      LEFT JOIN community_categories c ON p.category_id = c.id
      WHERE p.is_removed = FALSE
        AND p.visibility = 'public'
        AND p.created_at > $1
    `;

    if (category) {
      postsQuery += ` AND c.slug = $${paramIndex++}`;
      params.push(category);
    }

    postsQuery += ` ORDER BY p.created_at DESC LIMIT 50`;

    const postsResult = await pool.query(postsQuery, params);

    // Get vote count updates for posts modified since timestamp
    const voteUpdatesResult = await pool.query(
      `SELECT id, upvotes, downvotes
       FROM community_posts
       WHERE is_removed = FALSE
         AND updated_at > $1
       LIMIT 100`,
      [since]
    );

    const voteUpdates: Record<string, { upvotes: number; downvotes: number }> = {};
    voteUpdatesResult.rows.forEach(row => {
      voteUpdates[row.id] = { upvotes: row.upvotes, downvotes: row.downvotes };
    });

    res.json({
      posts: postsResult.rows,
      vote_updates: voteUpdates,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Error getting post updates:', error);
    res.status(500).json({ error: 'Failed to get updates' });
  }
};

// ============== TAGS ==============

export const getPopularTags = async (req: Request, res: Response) => {
  const { limit = 20 } = req.query;

  try {
    const result = await pool.query(
      `SELECT * FROM community_tags ORDER BY usage_count DESC LIMIT $1`,
      [limit]
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Error getting tags:', error);
    res.status(500).json({ error: 'Failed to get tags' });
  }
};
