import { Request, Response } from 'express';
import { pool } from '../config/db';
import { createNotification } from '../notifications/controller';

// Book a new appointment
export const createAppointment = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { pet_id, vet_id, appointment_date, start_time, notes } = req.body;

  try {
    // Get vet's slot duration to calculate end time
    const vetResult = await pool.query(
      'SELECT slot_duration, name FROM users WHERE id = $1 AND role = $2',
      [vet_id, 'vet']
    );

    if (vetResult.rows.length === 0) {
      return res.status(404).json({ error: 'Vet not found' });
    }

    const slotDuration = vetResult.rows[0].slot_duration || 30;
    const vetName = vetResult.rows[0].name;

    // Calculate end time
    const [hours, minutes] = start_time.split(':').map(Number);
    const endMinutes = hours * 60 + minutes + slotDuration;
    const endTime = `${Math.floor(endMinutes / 60).toString().padStart(2, '0')}:${(endMinutes % 60).toString().padStart(2, '0')}`;

    // Verify pet belongs to user
    const petResult = await pool.query(
      'SELECT id, name FROM pets WHERE id = $1 AND owner_id = $2',
      [pet_id, userId]
    );

    if (petResult.rows.length === 0) {
      return res.status(403).json({ error: 'Pet not found or not yours' });
    }

    const petName = petResult.rows[0].name;

    // Check if slot is available (within vet's availability and not already booked)
    const dayOfWeek = new Date(appointment_date).getDay();

    const availabilityCheck = await pool.query(
      `SELECT id FROM vet_availability
       WHERE vet_id = $1 AND day_of_week = $2 AND is_active = true
       AND start_time <= $3 AND end_time >= $4`,
      [vet_id, dayOfWeek, start_time, endTime]
    );

    if (availabilityCheck.rows.length === 0) {
      return res.status(400).json({ error: 'This time slot is not available' });
    }

    // Create the appointment
    const result = await pool.query(
      `INSERT INTO appointments (pet_id, vet_id, owner_id, appointment_date, start_time, end_time, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [pet_id, vet_id, userId, appointment_date, start_time, endTime, notes]
    );

    const appointment = result.rows[0];

    // Create notification for vet
    await createNotification(
      vet_id,
      'booking_confirmed',
      'New Appointment Booked',
      `${petName} has booked an appointment for ${appointment_date} at ${start_time}`,
      { appointment_id: appointment.id, pet_id, owner_id: userId }
    );

    res.status(201).json(appointment);
  } catch (error: any) {
    if (error.code === '23505') {
      return res.status(400).json({ error: 'This time slot is already booked' });
    }
    console.error('Error creating appointment:', error);
    res.status(500).json({ error: 'Failed to create appointment' });
  }
};

// Get user's appointments (for both owner and vet)
export const getAppointments = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const userRole = (req as any).user.role;
  const { status, upcoming } = req.query;

  try {
    let query = `
      SELECT a.*,
             p.name as pet_name, p.species as pet_species,
             v.name as vet_name, v.clinic_name,
             o.name as owner_name, o.email as owner_email
      FROM appointments a
      JOIN pets p ON a.pet_id = p.id
      JOIN users v ON a.vet_id = v.id
      JOIN users o ON a.owner_id = o.id
      WHERE 1=1
    `;
    const params: any[] = [];
    let paramIndex = 1;

    // Filter by role
    if (userRole === 'vet') {
      query += ` AND a.vet_id = $${paramIndex++}`;
      params.push(userId);
    } else {
      query += ` AND a.owner_id = $${paramIndex++}`;
      params.push(userId);
    }

    if (status) {
      query += ` AND a.status = $${paramIndex++}`;
      params.push(status);
    }

    if (upcoming === 'true') {
      query += ` AND a.appointment_date >= CURRENT_DATE AND a.status != 'cancelled'`;
    }

    query += ` ORDER BY a.appointment_date ASC, a.start_time ASC`;

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Error getting appointments:', error);
    res.status(500).json({ error: 'Failed to get appointments' });
  }
};

// Get single appointment
export const getAppointment = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;

  try {
    const result = await pool.query(
      `SELECT a.*,
              p.name as pet_name, p.species as pet_species,
              v.name as vet_name, v.clinic_name, v.office_address, v.phone as vet_phone,
              o.name as owner_name, o.email as owner_email
       FROM appointments a
       JOIN pets p ON a.pet_id = p.id
       JOIN users v ON a.vet_id = v.id
       JOIN users o ON a.owner_id = o.id
       WHERE a.id = $1 AND (a.vet_id = $2 OR a.owner_id = $2)`,
      [id, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Appointment not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error getting appointment:', error);
    res.status(500).json({ error: 'Failed to get appointment' });
  }
};

// Confirm appointment (vet only)
export const confirmAppointment = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;

  try {
    const result = await pool.query(
      `UPDATE appointments SET status = 'confirmed', updated_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND vet_id = $2 AND status = 'pending'
       RETURNING *`,
      [id, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Appointment not found or already processed' });
    }

    const appointment = result.rows[0];

    // Get pet name for notification
    const petResult = await pool.query('SELECT name FROM pets WHERE id = $1', [appointment.pet_id]);
    const petName = petResult.rows[0]?.name || 'Your pet';

    // Notify owner
    await createNotification(
      appointment.owner_id,
      'booking_confirmed',
      'Appointment Confirmed',
      `Your appointment for ${petName} on ${appointment.appointment_date} at ${appointment.start_time} has been confirmed`,
      { appointment_id: id, pet_id: appointment.pet_id }
    );

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error confirming appointment:', error);
    res.status(500).json({ error: 'Failed to confirm appointment' });
  }
};

// Cancel appointment (either party)
export const cancelAppointment = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;
  const { reason } = req.body;

  try {
    const result = await pool.query(
      `UPDATE appointments SET
         status = 'cancelled',
         cancelled_by = $2,
         cancellation_reason = $3,
         updated_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND (vet_id = $2 OR owner_id = $2) AND status != 'cancelled'
       RETURNING *`,
      [id, userId, reason]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Appointment not found or already cancelled' });
    }

    const appointment = result.rows[0];

    // Get pet name
    const petResult = await pool.query('SELECT name FROM pets WHERE id = $1', [appointment.pet_id]);
    const petName = petResult.rows[0]?.name || 'Your pet';

    // Notify the other party
    const notifyUserId = userId === appointment.vet_id ? appointment.owner_id : appointment.vet_id;

    await createNotification(
      notifyUserId,
      'booking_cancelled',
      'Appointment Cancelled',
      `The appointment for ${petName} on ${appointment.appointment_date} at ${appointment.start_time} has been cancelled`,
      { appointment_id: id, pet_id: appointment.pet_id, reason }
    );

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error cancelling appointment:', error);
    res.status(500).json({ error: 'Failed to cancel appointment' });
  }
};

// Mark appointment as completed (vet only)
export const completeAppointment = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;

  try {
    const result = await pool.query(
      `UPDATE appointments SET status = 'completed', updated_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND vet_id = $2 AND status IN ('pending', 'confirmed')
       RETURNING *`,
      [id, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Appointment not found or cannot be completed' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error completing appointment:', error);
    res.status(500).json({ error: 'Failed to complete appointment' });
  }
};

// Get vet's calendar (for a date range)
export const getVetCalendar = async (req: Request, res: Response) => {
  const { vetId } = req.params;
  const { start_date, end_date } = req.query;

  if (!start_date || !end_date) {
    return res.status(400).json({ error: 'start_date and end_date are required' });
  }

  try {
    const result = await pool.query(
      `SELECT a.*, p.name as pet_name, o.name as owner_name
       FROM appointments a
       JOIN pets p ON a.pet_id = p.id
       JOIN users o ON a.owner_id = o.id
       WHERE a.vet_id = $1
       AND a.appointment_date BETWEEN $2 AND $3
       AND a.status != 'cancelled'
       ORDER BY a.appointment_date, a.start_time`,
      [vetId, start_date, end_date]
    );

    res.json(result.rows);
  } catch (error) {
    console.error('Error getting vet calendar:', error);
    res.status(500).json({ error: 'Failed to get calendar' });
  }
};
