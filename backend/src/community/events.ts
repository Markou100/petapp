import { pool } from '../config/db';
import {
  emitToFeed,
  emitToCategory,
  emitToPost,
  emitToUser,
  emitToFollowers,
  broadcastVoteUpdate,
  EVENTS,
} from '../realtime/socket';
import { invalidatePostsCache, updateVoteCountsCache } from '../realtime/cache';

// Emit new post event
export async function emitNewPost(postId: string) {
  try {
    const result = await pool.query(
      `SELECT
        p.*,
        u.name as author_name,
        u.avatar_url as author_avatar_url,
        u.license_verified as author_is_verified_vet,
        c.name as category_name,
        c.id as category_id,
        c.slug as category_slug,
        c.color as category_color
       FROM community_posts p
       LEFT JOIN users u ON p.author_id = u.id
       LEFT JOIN community_categories c ON p.category_id = c.id
       WHERE p.id = $1`,
      [postId]
    );

    if (result.rows.length === 0) return;

    const post = result.rows[0];

    // Emit to main feed
    emitToFeed(EVENTS.NEW_POST, post);

    // Emit to specific category
    if (post.category_id) {
      emitToCategory(post.category_id, EVENTS.NEW_POST, post);
    }

    // Emit to followers of the author
    await emitToFollowers(post.author_id, EVENTS.NEW_POST, post);

    // Invalidate cache
    await invalidatePostsCache(post.category_slug);
  } catch (error) {
    console.error('Error emitting new post:', error);
  }
}

// Emit post updated event
export async function emitPostUpdated(postId: string) {
  try {
    const result = await pool.query(
      `SELECT p.*, c.id as category_id
       FROM community_posts p
       LEFT JOIN community_categories c ON p.category_id = c.id
       WHERE p.id = $1`,
      [postId]
    );

    if (result.rows.length === 0) return;

    const post = result.rows[0];

    emitToFeed(EVENTS.POST_UPDATED, { id: postId, ...post });

    if (post.category_id) {
      emitToCategory(post.category_id, EVENTS.POST_UPDATED, { id: postId, ...post });
    }
  } catch (error) {
    console.error('Error emitting post updated:', error);
  }
}

// Emit post deleted event
export function emitPostDeleted(postId: string, categoryId?: string) {
  emitToFeed(EVENTS.POST_DELETED, { id: postId });

  if (categoryId) {
    emitToCategory(categoryId, EVENTS.POST_DELETED, { id: postId });
  }
}

// Emit vote update event
export async function emitVoteUpdate(
  type: 'post' | 'comment',
  id: string,
  postId?: string
) {
  try {
    let upvotes: number, downvotes: number;

    if (type === 'post') {
      const result = await pool.query(
        'SELECT upvotes, downvotes FROM community_posts WHERE id = $1',
        [id]
      );
      if (result.rows.length === 0) return;
      upvotes = result.rows[0].upvotes;
      downvotes = result.rows[0].downvotes;

      // Update cache
      await updateVoteCountsCache(id, upvotes, downvotes);
    } else {
      const result = await pool.query(
        'SELECT upvotes, downvotes FROM community_comments WHERE id = $1',
        [id]
      );
      if (result.rows.length === 0) return;
      upvotes = result.rows[0].upvotes;
      downvotes = result.rows[0].downvotes;
    }

    broadcastVoteUpdate(type, id, upvotes, downvotes, postId);
  } catch (error) {
    console.error('Error emitting vote update:', error);
  }
}

// Emit new comment event
export async function emitNewComment(commentId: string, postId: string) {
  try {
    const result = await pool.query(
      `SELECT
        c.*,
        u.name as author_name,
        u.avatar_url as author_avatar_url,
        u.license_verified as author_is_verified_vet
       FROM community_comments c
       LEFT JOIN users u ON c.author_id = u.id
       WHERE c.id = $1`,
      [commentId]
    );

    if (result.rows.length === 0) return;

    const comment = result.rows[0];

    // Emit to post room
    emitToPost(postId, EVENTS.NEW_COMMENT, comment);

    // Notify the post author
    const postResult = await pool.query(
      'SELECT author_id FROM community_posts WHERE id = $1',
      [postId]
    );

    if (postResult.rows.length > 0 && postResult.rows[0].author_id !== comment.author_id) {
      emitToUser(postResult.rows[0].author_id, EVENTS.NOTIFICATION, {
        type: 'comment',
        postId,
        commentId,
        authorName: comment.author_name,
        content: comment.content.substring(0, 100),
      });
    }

    // If it's a reply, notify the parent comment author
    if (comment.parent_id) {
      const parentResult = await pool.query(
        'SELECT author_id FROM community_comments WHERE id = $1',
        [comment.parent_id]
      );

      if (parentResult.rows.length > 0 && parentResult.rows[0].author_id !== comment.author_id) {
        emitToUser(parentResult.rows[0].author_id, EVENTS.NOTIFICATION, {
          type: 'reply',
          postId,
          commentId,
          authorName: comment.author_name,
          content: comment.content.substring(0, 100),
        });
      }
    }
  } catch (error) {
    console.error('Error emitting new comment:', error);
  }
}

// Emit comment deleted event
export function emitCommentDeleted(commentId: string, postId: string) {
  emitToPost(postId, EVENTS.COMMENT_DELETED, { id: commentId });
}

// Emit new follower event
export async function emitNewFollower(followerId: string, followingId: string) {
  try {
    const result = await pool.query(
      'SELECT name, avatar_url FROM users WHERE id = $1',
      [followerId]
    );

    if (result.rows.length === 0) return;

    emitToUser(followingId, EVENTS.NEW_FOLLOWER, {
      followerId,
      followerName: result.rows[0].name,
      followerAvatar: result.rows[0].avatar_url,
    });

    emitToUser(followingId, EVENTS.NOTIFICATION, {
      type: 'follow',
      followerId,
      followerName: result.rows[0].name,
    });
  } catch (error) {
    console.error('Error emitting new follower:', error);
  }
}

// Emit karma update event
export async function emitKarmaUpdate(userId: string) {
  try {
    const result = await pool.query(
      'SELECT community_karma FROM users WHERE id = $1',
      [userId]
    );

    if (result.rows.length === 0) return;

    emitToUser(userId, EVENTS.KARMA_UPDATE, {
      karma: result.rows[0].community_karma,
    });
  } catch (error) {
    console.error('Error emitting karma update:', error);
  }
}
