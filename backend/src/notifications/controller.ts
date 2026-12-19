import { Request, Response } from 'express';
import { pool } from '../config/db';

// Helper function to create a notification (used by other modules)
export const createNotification = async (
  userId: string,
  type: string,
  title: string,
  body: string,
  data?: object
) => {
  try {
    await pool.query(
      `INSERT INTO notifications (user_id, type, title, body, data)
       VALUES ($1, $2, $3, $4, $5)`,
      [userId, type, title, body, data ? JSON.stringify(data) : null]
    );
  } catch (error) {
    console.error('Error creating notification:', error);
  }
};

// Get user's notifications
export const getNotifications = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { unread_only, limit = 50 } = req.query;

  try {
    let query = `
      SELECT * FROM notifications
      WHERE user_id = $1
    `;
    const params: any[] = [userId];

    if (unread_only === 'true') {
      query += ` AND is_read = false`;
    }

    query += ` ORDER BY created_at DESC LIMIT $2`;
    params.push(limit);

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Error getting notifications:', error);
    res.status(500).json({ error: 'Failed to get notifications' });
  }
};

// Get unread count
export const getUnreadCount = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;

  try {
    const result = await pool.query(
      'SELECT COUNT(*) as count FROM notifications WHERE user_id = $1 AND is_read = false',
      [userId]
    );
    res.json({ count: parseInt(result.rows[0].count) });
  } catch (error) {
    console.error('Error getting unread count:', error);
    res.status(500).json({ error: 'Failed to get unread count' });
  }
};

// Mark notification as read
export const markAsRead = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;

  try {
    const result = await pool.query(
      `UPDATE notifications SET is_read = true
       WHERE id = $1 AND user_id = $2
       RETURNING *`,
      [id, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Notification not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error marking notification as read:', error);
    res.status(500).json({ error: 'Failed to mark as read' });
  }
};

// Mark all as read
export const markAllAsRead = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;

  try {
    await pool.query(
      'UPDATE notifications SET is_read = true WHERE user_id = $1 AND is_read = false',
      [userId]
    );
    res.json({ message: 'All notifications marked as read' });
  } catch (error) {
    console.error('Error marking all as read:', error);
    res.status(500).json({ error: 'Failed to mark all as read' });
  }
};

// Delete notification
export const deleteNotification = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;

  try {
    const result = await pool.query(
      'DELETE FROM notifications WHERE id = $1 AND user_id = $2 RETURNING id',
      [id, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Notification not found' });
    }

    res.json({ message: 'Notification deleted' });
  } catch (error) {
    console.error('Error deleting notification:', error);
    res.status(500).json({ error: 'Failed to delete notification' });
  }
};

// Schedule reminder notifications job (to be called by a cron job)
export const processReminderNotifications = async () => {
  try {
    const now = new Date();

    // Get appointments happening in 24 hours that haven't been notified
    const in24Hours = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const appointments24h = await pool.query(
      `SELECT a.*, p.name as pet_name
       FROM appointments a
       JOIN pets p ON a.pet_id = p.id
       WHERE a.status IN ('pending', 'confirmed')
       AND a.appointment_date = $1::date
       AND a.start_time BETWEEN $2::time AND $3::time
       AND NOT EXISTS (
         SELECT 1 FROM notifications n
         WHERE n.data->>'appointment_id' = a.id::text
         AND n.type = 'reminder_24h'
       )`,
      [in24Hours.toISOString().split('T')[0],
       in24Hours.toTimeString().slice(0, 5),
       new Date(in24Hours.getTime() + 15 * 60 * 1000).toTimeString().slice(0, 5)]
    );

    for (const apt of appointments24h.rows) {
      await createNotification(
        apt.owner_id,
        'reminder_24h',
        'Appointment Tomorrow',
        `Reminder: ${apt.pet_name} has an appointment tomorrow at ${apt.start_time}`,
        { appointment_id: apt.id, pet_id: apt.pet_id }
      );
    }

    // Get appointments happening in 1 hour
    const in1Hour = new Date(now.getTime() + 60 * 60 * 1000);
    const appointments1h = await pool.query(
      `SELECT a.*, p.name as pet_name
       FROM appointments a
       JOIN pets p ON a.pet_id = p.id
       WHERE a.status IN ('pending', 'confirmed')
       AND a.appointment_date = $1::date
       AND a.start_time BETWEEN $2::time AND $3::time
       AND NOT EXISTS (
         SELECT 1 FROM notifications n
         WHERE n.data->>'appointment_id' = a.id::text
         AND n.type = 'reminder_1h'
       )`,
      [in1Hour.toISOString().split('T')[0],
       in1Hour.toTimeString().slice(0, 5),
       new Date(in1Hour.getTime() + 15 * 60 * 1000).toTimeString().slice(0, 5)]
    );

    for (const apt of appointments1h.rows) {
      await createNotification(
        apt.owner_id,
        'reminder_1h',
        'Appointment in 1 Hour',
        `Reminder: ${apt.pet_name}'s appointment is in 1 hour at ${apt.start_time}`,
        { appointment_id: apt.id, pet_id: apt.pet_id }
      );
    }

    console.log(`Processed ${appointments24h.rows.length} 24h reminders, ${appointments1h.rows.length} 1h reminders`);
  } catch (error) {
    console.error('Error processing reminder notifications:', error);
  }
};
