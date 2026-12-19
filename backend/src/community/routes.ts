import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { authenticate, authMiddleware, optionalAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import * as controller from './controller';

const router = Router();

// Configure multer for community uploads
const storage = multer.diskStorage({
  destination: 'uploads/community/',
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (req, file, cb) => {
    const allowedTypes = /jpeg|jpg|png|gif|webp/;
    const ext = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mime = allowedTypes.test(file.mimetype);
    if (ext && mime) {
      cb(null, true);
    } else {
      cb(new Error('Only images are allowed'));
    }
  }
});

// ============== CATEGORIES ==============
router.get('/categories', controller.getCategories);

// ============== POSTS ==============
router.get('/posts/nearby', optionalAuth, controller.getNearbyPosts);
router.get('/posts/updates', optionalAuth, controller.getPostUpdates);
router.get('/posts', optionalAuth, controller.getPosts);
router.get('/posts/:id', optionalAuth, controller.getPost);
router.post('/posts',
  authenticate,
  upload.array('images', 5),
  validate([
    { field: 'title', required: true, type: 'string', minLength: 3, maxLength: 300 },
    { field: 'content', type: 'string', maxLength: 10000 },
    { field: 'category_id', type: 'uuid' },
    { field: 'post_type', type: 'enum', enum: ['text', 'photo', 'link', 'poll'] },
    { field: 'visibility', type: 'enum', enum: ['public', 'followers', 'private'] }
  ]),
  controller.createPost
);
router.put('/posts/:id',
  authenticate,
  validate([
    { field: 'title', type: 'string', minLength: 3, maxLength: 300 },
    { field: 'content', type: 'string', maxLength: 10000 }
  ]),
  controller.updatePost
);
router.delete('/posts/:id', authenticate, controller.deletePost);

// Post voting
router.post('/posts/:id/vote',
  authenticate,
  validate([{ field: 'vote', required: true, type: 'enum', enum: ['up', 'down'] }]),
  controller.votePost
);
router.delete('/posts/:id/vote', authenticate, controller.removePostVote);

// Post bookmarks
router.post('/posts/:id/bookmark', authenticate, controller.bookmarkPost);
router.delete('/posts/:id/bookmark', authenticate, controller.removeBookmark);

// Post reports
router.post('/posts/:id/report',
  authenticate,
  validate([
    { field: 'reason', required: true, type: 'enum', enum: ['spam', 'harassment', 'misinformation', 'inappropriate', 'off_topic', 'self_promotion', 'other'] },
    { field: 'details', type: 'string', maxLength: 1000 }
  ]),
  controller.reportPost
);

// ============== COMMENTS ==============
router.get('/posts/:postId/comments', optionalAuth, controller.getComments);
router.post('/posts/:postId/comments',
  authenticate,
  validate([
    { field: 'content', required: true, type: 'string', minLength: 1, maxLength: 5000 },
    { field: 'parent_id', type: 'uuid' }
  ]),
  controller.createComment
);
router.put('/comments/:id',
  authenticate,
  validate([{ field: 'content', required: true, type: 'string', minLength: 1, maxLength: 5000 }]),
  controller.updateComment
);
router.delete('/comments/:id', authenticate, controller.deleteComment);
router.post('/comments/:id/vote',
  authenticate,
  validate([{ field: 'vote', required: true, type: 'enum', enum: ['up', 'down'] }]),
  controller.voteComment
);
router.post('/comments/:id/report',
  authenticate,
  validate([
    { field: 'reason', required: true, type: 'enum', enum: ['spam', 'harassment', 'misinformation', 'inappropriate', 'off_topic', 'self_promotion', 'other'] },
    { field: 'details', type: 'string', maxLength: 1000 }
  ]),
  controller.reportComment
);

// ============== TAGS ==============
router.get('/tags', controller.getPopularTags);

// ============== USER PROFILES ==============
router.get('/users/:id', optionalAuth, controller.getCommunityProfile);
router.get('/users/:id/posts', controller.getUserPosts);
router.get('/users/:id/followers', controller.getFollowers);
router.get('/users/:id/following', controller.getFollowing);
router.post('/users/:id/follow', authenticate, controller.followUser);
router.delete('/users/:id/follow', authenticate, controller.unfollowUser);

// ============== CURRENT USER ==============
router.put('/profile', authenticate, upload.single('avatar'), controller.updateCommunityProfile);
router.get('/profile/bookmarks', authenticate, controller.getBookmarks);

// ============== FEEDS ==============
router.get('/feed/following', authenticate, controller.getFollowingFeed);

// ============== SEARCH ==============
router.get('/search', controller.search);

export default router;
