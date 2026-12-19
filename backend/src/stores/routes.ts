import { Router } from 'express';
import { authenticate, requireAdmin, requireStoreOwner } from '../middleware/auth';
import * as controller from './controller';

const router = Router();

// ============== PUBLIC ROUTES ==============

// Get approved stores (public)
router.get('/', controller.getStores);

// Get products (public) - must be before /:id
router.get('/products', controller.getProducts);

// Get categories (public) - must be before /:id
router.get('/categories', controller.getCategories);

// Webhook endpoint for e-shop updates (no auth, uses signature verification)
router.post('/webhook/:store_id', controller.handleWebhook);

// Get product by ID (public)
router.get('/products/:id', controller.getProduct);

// Get store by ID (public) - must be after specific routes
router.get('/:id', controller.getStore);

// ============== AUTHENTICATED ROUTES ==============

// Register a new store (any logged-in user)
router.post('/register', authenticate, controller.registerStore);

// User favorites
router.get('/favorites', authenticate, controller.getFavorites);
router.post('/favorites', authenticate, controller.addFavorite);
router.delete('/favorites/:product_id', authenticate, controller.removeFavorite);

// Favorite discounts
router.get('/favorites/discounts', authenticate, controller.getFavoriteDiscounts);

// Notification preferences
router.get('/notifications/preferences', authenticate, controller.getNotificationPreferences);
router.put('/notifications/preferences', authenticate, controller.updateNotificationPreferences);

// ============== STORE OWNER ROUTES ==============

// Update own store
router.put('/:id', authenticate, controller.updateStore);

// Store owner: manage own products
router.post('/products', authenticate, requireStoreOwner, controller.createProduct);
router.put('/products/:id', authenticate, requireStoreOwner, controller.updateProduct);
router.delete('/products/:id', authenticate, requireStoreOwner, controller.deleteProduct);

// Store owner: manage integrations
router.get('/:store_id/integrations', authenticate, requireStoreOwner, controller.getIntegrations);
router.post('/integrations', authenticate, requireStoreOwner, controller.createIntegration);
router.post('/integrations/:integration_id/sync', authenticate, requireStoreOwner, controller.triggerSync);

// ============== ADMIN ROUTES ==============

// Admin: get pending stores
router.get('/admin/pending', authenticate, requireAdmin, controller.getPendingStores);

// Admin: approve/reject store
router.put('/admin/:id/status', authenticate, requireAdmin, controller.updateStoreStatus);

// Admin: create categories
router.post('/categories', authenticate, requireAdmin, controller.createCategory);

export default router;
