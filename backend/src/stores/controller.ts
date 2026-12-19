import { Request, Response } from 'express';
import { pool } from '../config/db';
import { v4 as uuidv4 } from 'uuid';
import crypto from 'crypto';

// ============== STORES ==============

// Register a new store (self-registration)
export const registerStore = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const {
    name, description, email, phone, website,
    address, city, postal_code, latitude, longitude,
    tax_id, business_type
  } = req.body;

  try {
    const result = await pool.query(
      `INSERT INTO stores (owner_id, name, description, email, phone, website,
        address, city, postal_code, latitude, longitude, tax_id, business_type, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'pending')
       RETURNING *`,
      [userId, name, description, email, phone, website,
       address, city, postal_code, latitude, longitude, tax_id, business_type]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Error registering store:', error);
    res.status(500).json({ error: 'Failed to register store' });
  }
};

// Get all stores (with filters)
export const getStores = async (req: Request, res: Response) => {
  const { status, postal_code, city, lat, lng, radius_km, page = 1, limit = 20 } = req.query;
  const offset = (Number(page) - 1) * Number(limit);

  try {
    let query = `SELECT * FROM stores WHERE 1=1`;
    const params: any[] = [];
    let paramIndex = 1;

    if (status) {
      query += ` AND status = $${paramIndex++}`;
      params.push(status);
    }

    if (postal_code) {
      query += ` AND postal_code LIKE $${paramIndex++}`;
      params.push(`${postal_code}%`);
    }

    if (city) {
      query += ` AND city ILIKE $${paramIndex++}`;
      params.push(`%${city}%`);
    }

    // Distance-based filter
    if (lat && lng && radius_km) {
      query += ` AND (
        6371 * acos(
          cos(radians($${paramIndex})) * cos(radians(latitude)) *
          cos(radians(longitude) - radians($${paramIndex + 1})) +
          sin(radians($${paramIndex})) * sin(radians(latitude))
        )
      ) <= $${paramIndex + 2}`;
      params.push(lat, lng, radius_km);
      paramIndex += 3;
    }

    query += ` ORDER BY created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex}`;
    params.push(limit, offset);

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Error getting stores:', error);
    res.status(500).json({ error: 'Failed to get stores' });
  }
};

// Get store by ID
export const getStore = async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const result = await pool.query('SELECT * FROM stores WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Store not found' });
    }
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error getting store:', error);
    res.status(500).json({ error: 'Failed to get store' });
  }
};

// Update store
export const updateStore = async (req: Request, res: Response) => {
  const { id } = req.params;
  const userId = (req as any).user.id;
  const userRole = (req as any).user.role;
  const updates = req.body;

  try {
    // Check ownership or admin
    const store = await pool.query('SELECT owner_id FROM stores WHERE id = $1', [id]);
    if (store.rows.length === 0) {
      return res.status(404).json({ error: 'Store not found' });
    }
    if (store.rows[0].owner_id !== userId && userRole !== 'admin') {
      return res.status(403).json({ error: 'Not authorized' });
    }

    const fields = Object.keys(updates);
    const values = Object.values(updates);
    const setClause = fields.map((f, i) => `${f} = $${i + 2}`).join(', ');

    const result = await pool.query(
      `UPDATE stores SET ${setClause}, updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING *`,
      [id, ...values]
    );
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error updating store:', error);
    res.status(500).json({ error: 'Failed to update store' });
  }
};

// ============== ADMIN: STORE MANAGEMENT ==============

// Approve/reject store
export const updateStoreStatus = async (req: Request, res: Response) => {
  const { id } = req.params;
  const adminId = (req as any).user.id;
  const { status, status_notes } = req.body;

  try {
    const approvedAt = status === 'approved' ? 'CURRENT_TIMESTAMP' : 'NULL';
    const result = await pool.query(
      `UPDATE stores SET status = $1, status_notes = $2, approved_at = ${approvedAt},
       approved_by = $3, updated_at = CURRENT_TIMESTAMP WHERE id = $4 RETURNING *`,
      [status, status_notes, adminId, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Store not found' });
    }
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error updating store status:', error);
    res.status(500).json({ error: 'Failed to update store status' });
  }
};

// Get pending stores for approval
export const getPendingStores = async (req: Request, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT s.*, u.name as owner_name, u.email as owner_email
       FROM stores s
       LEFT JOIN users u ON s.owner_id = u.id
       WHERE s.status = 'pending'
       ORDER BY s.created_at ASC`
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Error getting pending stores:', error);
    res.status(500).json({ error: 'Failed to get pending stores' });
  }
};

// ============== PRODUCTS ==============

// Create product
export const createProduct = async (req: Request, res: Response) => {
  const { store_id, category_id, name, description, brand, sku, barcode,
    price, original_price, image_url, images, weight, attributes } = req.body;

  try {
    // Calculate discount percentage if original_price exists
    let discountPct = null;
    if (original_price && original_price > price) {
      discountPct = Math.round(((original_price - price) / original_price) * 100);
    }

    const result = await pool.query(
      `INSERT INTO products (store_id, category_id, name, description, brand, sku, barcode,
        price, original_price, image_url, images, weight, attributes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING *`,
      [store_id, category_id, name, description, brand, sku, barcode,
       price, original_price, image_url, JSON.stringify(images || []),
       weight, JSON.stringify(attributes || {})]
    );

    // Record initial price
    await pool.query(
      `INSERT INTO price_history (product_id, price, original_price, discount_percentage)
       VALUES ($1, $2, $3, $4)`,
      [result.rows[0].id, price, original_price, discountPct]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Error creating product:', error);
    res.status(500).json({ error: 'Failed to create product' });
  }
};

// Get products (with filters)
export const getProducts = async (req: Request, res: Response) => {
  const {
    store_id, category_id, postal_code, min_price, max_price,
    search, in_stock, has_discount, lat, lng, radius_km,
    page = 1, limit = 20, sort = 'created_at', order = 'desc'
  } = req.query;

  const offset = (Number(page) - 1) * Number(limit);

  try {
    let query = `
      SELECT p.*, s.name as store_name, s.postal_code as store_postal_code,
             s.city as store_city, s.latitude as store_lat, s.longitude as store_lng,
             c.name as category_name,
             CASE WHEN p.original_price > p.price
                  THEN ROUND(((p.original_price - p.price) / p.original_price) * 100)
                  ELSE 0 END as discount_percentage
      FROM products p
      JOIN stores s ON p.store_id = s.id
      LEFT JOIN product_categories c ON p.category_id = c.id
      WHERE p.is_active = true AND s.status = 'approved'
    `;
    const params: any[] = [];
    let paramIndex = 1;

    if (store_id) {
      query += ` AND p.store_id = $${paramIndex++}`;
      params.push(store_id);
    }

    if (category_id) {
      query += ` AND p.category_id = $${paramIndex++}`;
      params.push(category_id);
    }

    if (postal_code) {
      query += ` AND s.postal_code LIKE $${paramIndex++}`;
      params.push(`${postal_code}%`);
    }

    if (min_price) {
      query += ` AND p.price >= $${paramIndex++}`;
      params.push(min_price);
    }

    if (max_price) {
      query += ` AND p.price <= $${paramIndex++}`;
      params.push(max_price);
    }

    if (search) {
      query += ` AND (p.name ILIKE $${paramIndex} OR p.brand ILIKE $${paramIndex} OR p.description ILIKE $${paramIndex})`;
      params.push(`%${search}%`);
      paramIndex++;
    }

    if (in_stock === 'true') {
      query += ` AND p.stock_status = 'in_stock'`;
    }

    if (has_discount === 'true') {
      query += ` AND p.original_price IS NOT NULL AND p.original_price > p.price`;
    }

    // Distance-based filter
    if (lat && lng && radius_km) {
      query += ` AND (
        6371 * acos(
          cos(radians($${paramIndex})) * cos(radians(s.latitude)) *
          cos(radians(s.longitude) - radians($${paramIndex + 1})) +
          sin(radians($${paramIndex})) * sin(radians(s.latitude))
        )
      ) <= $${paramIndex + 2}`;
      params.push(lat, lng, radius_km);
      paramIndex += 3;
    }

    // Sorting
    const validSorts = ['created_at', 'price', 'name', 'discount_percentage'];
    const sortField = validSorts.includes(sort as string) ? sort : 'created_at';
    const sortOrder = order === 'asc' ? 'ASC' : 'DESC';
    query += ` ORDER BY ${sortField} ${sortOrder}`;

    query += ` LIMIT $${paramIndex++} OFFSET $${paramIndex}`;
    params.push(limit, offset);

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Error getting products:', error);
    res.status(500).json({ error: 'Failed to get products' });
  }
};

// Get product by ID
export const getProduct = async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const result = await pool.query(
      `SELECT p.*, s.name as store_name, s.postal_code as store_postal_code,
              s.city as store_city, s.address as store_address, s.phone as store_phone,
              c.name as category_name
       FROM products p
       JOIN stores s ON p.store_id = s.id
       LEFT JOIN product_categories c ON p.category_id = c.id
       WHERE p.id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error getting product:', error);
    res.status(500).json({ error: 'Failed to get product' });
  }
};

// Update product (with price tracking)
export const updateProduct = async (req: Request, res: Response) => {
  const { id } = req.params;
  const updates = req.body;

  try {
    // Get current price for comparison
    const current = await pool.query('SELECT price, original_price FROM products WHERE id = $1', [id]);
    if (current.rows.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }

    const oldPrice = current.rows[0].price;
    const newPrice = updates.price || oldPrice;

    // Update product
    const fields = Object.keys(updates);
    const values = Object.values(updates);
    const setClause = fields.map((f, i) => `${f} = $${i + 2}`).join(', ');

    const result = await pool.query(
      `UPDATE products SET ${setClause}, updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING *`,
      [id, ...values]
    );

    // If price changed, record in history and check for discount notifications
    if (updates.price && updates.price !== oldPrice) {
      const discountPct = updates.original_price && updates.original_price > newPrice
        ? Math.round(((updates.original_price - newPrice) / updates.original_price) * 100)
        : null;

      await pool.query(
        `INSERT INTO price_history (product_id, price, original_price, discount_percentage)
         VALUES ($1, $2, $3, $4)`,
        [id, newPrice, updates.original_price, discountPct]
      );

      // If price dropped, queue notifications for users who favorited this product
      if (newPrice < oldPrice) {
        await queueDiscountNotifications(id, oldPrice, newPrice);
      }
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error updating product:', error);
    res.status(500).json({ error: 'Failed to update product' });
  }
};

// Delete product
export const deleteProduct = async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    await pool.query('DELETE FROM products WHERE id = $1', [id]);
    res.json({ message: 'Product deleted' });
  } catch (error) {
    console.error('Error deleting product:', error);
    res.status(500).json({ error: 'Failed to delete product' });
  }
};

// ============== CATEGORIES ==============

export const getCategories = async (req: Request, res: Response) => {
  try {
    const result = await pool.query(
      'SELECT * FROM product_categories ORDER BY sort_order ASC'
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Error getting categories:', error);
    res.status(500).json({ error: 'Failed to get categories' });
  }
};

export const createCategory = async (req: Request, res: Response) => {
  const { name, slug, description, icon, parent_id, sort_order } = req.body;

  try {
    const result = await pool.query(
      `INSERT INTO product_categories (name, slug, description, icon, parent_id, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [name, slug, description, icon, parent_id, sort_order || 0]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Error creating category:', error);
    res.status(500).json({ error: 'Failed to create category' });
  }
};

// ============== INTEGRATIONS ==============

// Create integration for a store
export const createIntegration = async (req: Request, res: Response) => {
  const { store_id, integration_type, name, api_url, api_key, api_secret,
    sync_products, sync_inventory, sync_prices, sync_interval_minutes } = req.body;

  try {
    // Generate webhook URL and secret
    const webhookSecret = crypto.randomBytes(32).toString('hex');
    const webhookUrl = `${process.env.API_BASE_URL}/api/stores/webhook/${store_id}`;

    const result = await pool.query(
      `INSERT INTO store_integrations (store_id, integration_type, name, api_url, api_key, api_secret,
        webhook_url, webhook_secret, sync_products, sync_inventory, sync_prices, sync_interval_minutes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *`,
      [store_id, integration_type, name, api_url, api_key, api_secret,
       webhookUrl, webhookSecret, sync_products, sync_inventory, sync_prices, sync_interval_minutes]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Error creating integration:', error);
    res.status(500).json({ error: 'Failed to create integration' });
  }
};

// Get store integrations
export const getIntegrations = async (req: Request, res: Response) => {
  const { store_id } = req.params;

  try {
    const result = await pool.query(
      'SELECT * FROM store_integrations WHERE store_id = $1',
      [store_id]
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Error getting integrations:', error);
    res.status(500).json({ error: 'Failed to get integrations' });
  }
};

// Webhook endpoint for e-shop updates
export const handleWebhook = async (req: Request, res: Response) => {
  const { store_id } = req.params;
  const signature = req.headers['x-webhook-signature'];
  const payload = req.body;

  try {
    // Verify webhook signature
    const integration = await pool.query(
      'SELECT * FROM store_integrations WHERE store_id = $1 AND is_active = true',
      [store_id]
    );

    if (integration.rows.length === 0) {
      return res.status(404).json({ error: 'Integration not found' });
    }

    // TODO: Verify signature with integration.rows[0].webhook_secret

    // Process webhook based on event type
    const { event, data } = payload;

    switch (event) {
      case 'product.created':
      case 'product.updated':
        await syncProductFromWebhook(store_id, data);
        break;
      case 'product.deleted':
        await pool.query(
          'UPDATE products SET is_active = false WHERE store_id = $1 AND external_id = $2',
          [store_id, data.id]
        );
        break;
      case 'inventory.updated':
        await pool.query(
          'UPDATE products SET stock_quantity = $1, stock_status = $2, updated_at = CURRENT_TIMESTAMP WHERE store_id = $3 AND external_id = $4',
          [data.quantity, data.quantity > 0 ? 'in_stock' : 'out_of_stock', store_id, data.id]
        );
        break;
    }

    res.json({ received: true });
  } catch (error) {
    console.error('Error handling webhook:', error);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
};

// Manual sync trigger
export const triggerSync = async (req: Request, res: Response) => {
  const { integration_id } = req.params;

  try {
    const integration = await pool.query(
      'SELECT * FROM store_integrations WHERE id = $1',
      [integration_id]
    );

    if (integration.rows.length === 0) {
      return res.status(404).json({ error: 'Integration not found' });
    }

    // Create sync log
    const syncLog = await pool.query(
      `INSERT INTO sync_logs (integration_id, status) VALUES ($1, 'running') RETURNING *`,
      [integration_id]
    );

    // TODO: Implement actual sync based on integration_type
    // This would fetch products from the e-shop API and update local database

    res.json({ message: 'Sync started', sync_id: syncLog.rows[0].id });
  } catch (error) {
    console.error('Error triggering sync:', error);
    res.status(500).json({ error: 'Failed to trigger sync' });
  }
};

// ============== FAVORITES & NOTIFICATIONS ==============

// Add to favorites
export const addFavorite = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { product_id } = req.body;

  try {
    await pool.query(
      'INSERT INTO user_favorites (user_id, product_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [userId, product_id]
    );
    res.json({ message: 'Added to favorites' });
  } catch (error) {
    console.error('Error adding favorite:', error);
    res.status(500).json({ error: 'Failed to add favorite' });
  }
};

// Remove from favorites
export const removeFavorite = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { product_id } = req.params;

  try {
    await pool.query(
      'DELETE FROM user_favorites WHERE user_id = $1 AND product_id = $2',
      [userId, product_id]
    );
    res.json({ message: 'Removed from favorites' });
  } catch (error) {
    console.error('Error removing favorite:', error);
    res.status(500).json({ error: 'Failed to remove favorite' });
  }
};

// Get user favorites
export const getFavorites = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;

  try {
    const result = await pool.query(
      `SELECT p.*, s.name as store_name, s.postal_code as store_postal_code,
              CASE WHEN p.original_price > p.price
                   THEN ROUND(((p.original_price - p.price) / p.original_price) * 100)
                   ELSE 0 END as discount_percentage
       FROM user_favorites f
       JOIN products p ON f.product_id = p.id
       JOIN stores s ON p.store_id = s.id
       WHERE f.user_id = $1
       ORDER BY f.created_at DESC`,
      [userId]
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Error getting favorites:', error);
    res.status(500).json({ error: 'Failed to get favorites' });
  }
};

// Update notification preferences
export const updateNotificationPreferences = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { discount_notifications, discount_threshold, postal_code_filter,
    max_distance_km, latitude, longitude, watched_categories } = req.body;

  try {
    await pool.query(
      `INSERT INTO user_notification_preferences
       (user_id, discount_notifications, discount_threshold, postal_code_filter,
        max_distance_km, latitude, longitude, watched_categories)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (user_id) DO UPDATE SET
         discount_notifications = $2, discount_threshold = $3, postal_code_filter = $4,
         max_distance_km = $5, latitude = $6, longitude = $7, watched_categories = $8,
         updated_at = CURRENT_TIMESTAMP`,
      [userId, discount_notifications, discount_threshold, postal_code_filter,
       max_distance_km, latitude, longitude, watched_categories]
    );
    res.json({ message: 'Preferences updated' });
  } catch (error) {
    console.error('Error updating preferences:', error);
    res.status(500).json({ error: 'Failed to update preferences' });
  }
};

// Get user notification preferences
export const getNotificationPreferences = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;

  try {
    const result = await pool.query(
      'SELECT * FROM user_notification_preferences WHERE user_id = $1',
      [userId]
    );
    res.json(result.rows[0] || {
      discount_notifications: true,
      discount_threshold: 10,
      postal_code_filter: null,
      max_distance_km: null
    });
  } catch (error) {
    console.error('Error getting preferences:', error);
    res.status(500).json({ error: 'Failed to get preferences' });
  }
};

// Get discounts on favorite products
export const getFavoriteDiscounts = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { postal_code } = req.query;

  try {
    let query = `
      SELECT p.*, s.name as store_name, s.postal_code as store_postal_code,
             ROUND(((p.original_price - p.price) / p.original_price) * 100) as discount_percentage
       FROM user_favorites f
       JOIN products p ON f.product_id = p.id
       JOIN stores s ON p.store_id = s.id
       WHERE f.user_id = $1
         AND p.original_price IS NOT NULL
         AND p.original_price > p.price
    `;
    const params: any[] = [userId];

    if (postal_code) {
      query += ` AND s.postal_code LIKE $2`;
      params.push(`${postal_code}%`);
    }

    query += ` ORDER BY discount_percentage DESC`;

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Error getting favorite discounts:', error);
    res.status(500).json({ error: 'Failed to get favorite discounts' });
  }
};

// ============== HELPER FUNCTIONS ==============

async function syncProductFromWebhook(storeId: string, data: any) {
  const existing = await pool.query(
    'SELECT id, price FROM products WHERE store_id = $1 AND external_id = $2',
    [storeId, data.id]
  );

  const productData = {
    name: data.name,
    description: data.description,
    price: data.price,
    original_price: data.compare_at_price || data.regular_price,
    sku: data.sku,
    stock_quantity: data.stock_quantity,
    stock_status: data.in_stock ? 'in_stock' : 'out_of_stock',
    image_url: data.image,
    images: JSON.stringify(data.images || [])
  };

  if (existing.rows.length > 0) {
    const oldPrice = existing.rows[0].price;
    const productId = existing.rows[0].id;

    // Update existing product
    await pool.query(
      `UPDATE products SET name = $1, description = $2, price = $3, original_price = $4,
       sku = $5, stock_quantity = $6, stock_status = $7, image_url = $8, images = $9,
       synced_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = $10`,
      [...Object.values(productData), productId]
    );

    // Check for price drop
    if (productData.price < oldPrice) {
      await queueDiscountNotifications(productId, oldPrice, productData.price);
    }
  } else {
    // Create new product
    await pool.query(
      `INSERT INTO products (store_id, external_id, name, description, price, original_price,
       sku, stock_quantity, stock_status, image_url, images, synced_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, CURRENT_TIMESTAMP)`,
      [storeId, data.id, ...Object.values(productData)]
    );
  }
}

async function queueDiscountNotifications(productId: string, oldPrice: number, newPrice: number) {
  const discountPct = Math.round(((oldPrice - newPrice) / oldPrice) * 100);

  // Get product and store info
  const product = await pool.query(
    'SELECT p.*, s.postal_code FROM products p JOIN stores s ON p.store_id = s.id WHERE p.id = $1',
    [productId]
  );

  if (product.rows.length === 0) return;

  const productPostal = product.rows[0].postal_code;

  // Find users who favorited this product and have notifications enabled
  const users = await pool.query(
    `SELECT DISTINCT f.user_id
     FROM user_favorites f
     LEFT JOIN user_notification_preferences n ON f.user_id = n.user_id
     WHERE f.product_id = $1
       AND (n.discount_notifications IS NULL OR n.discount_notifications = true)
       AND (n.discount_threshold IS NULL OR $2 >= n.discount_threshold)
       AND (n.postal_code_filter IS NULL OR $3 LIKE n.postal_code_filter || '%')`,
    [productId, discountPct, productPostal]
  );

  // Queue notifications
  for (const user of users.rows) {
    await pool.query(
      `INSERT INTO discount_notifications (user_id, product_id, old_price, new_price, discount_percentage)
       VALUES ($1, $2, $3, $4, $5)`,
      [user.user_id, productId, oldPrice, newPrice, discountPct]
    );
  }
}
