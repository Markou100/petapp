import { Request, Response } from 'express';
import { pool } from '../config/db';

// Search/list vets with filters
export const searchVets = async (req: Request, res: Response) => {
  const { city, name, specialization, postal_code, page = 1, limit = 20 } = req.query;
  const offset = (Number(page) - 1) * Number(limit);

  try {
    let query = `
      SELECT id, name, email, clinic_name, specialization,
             office_address, office_city, office_postal_code, phone,
             license_number, license_verified, slot_duration
      FROM users
      WHERE role = 'vet'
    `;
    const params: any[] = [];
    let paramIndex = 1;

    if (city) {
      query += ` AND office_city ILIKE $${paramIndex++}`;
      params.push(`%${city}%`);
    }

    if (name) {
      query += ` AND (name ILIKE $${paramIndex} OR clinic_name ILIKE $${paramIndex})`;
      params.push(`%${name}%`);
      paramIndex++;
    }

    if (specialization) {
      query += ` AND specialization ILIKE $${paramIndex++}`;
      params.push(`%${specialization}%`);
    }

    if (postal_code) {
      query += ` AND office_postal_code LIKE $${paramIndex++}`;
      params.push(`${postal_code}%`);
    }

    query += ` ORDER BY name ASC LIMIT $${paramIndex++} OFFSET $${paramIndex}`;
    params.push(limit, offset);

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Error searching vets:', error);
    res.status(500).json({ error: 'Failed to search vets' });
  }
};

// Get vet profile by ID
export const getVetProfile = async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const result = await pool.query(
      `SELECT id, name, email, clinic_name, specialization,
              office_address, office_city, office_postal_code, phone,
              license_number, license_verified, slot_duration, contact_info
       FROM users WHERE id = $1 AND role = 'vet'`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Vet not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error getting vet profile:', error);
    res.status(500).json({ error: 'Failed to get vet profile' });
  }
};

// Update own vet profile
export const updateVetProfile = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const userRole = (req as any).user.role;

  if (userRole !== 'vet') {
    return res.status(403).json({ error: 'Only vets can update vet profile' });
  }

  const {
    name, clinic_name, specialization, office_address,
    office_city, office_postal_code, phone, contact_info, slot_duration
  } = req.body;

  try {
    const result = await pool.query(
      `UPDATE users SET
        name = COALESCE($2, name),
        clinic_name = COALESCE($3, clinic_name),
        specialization = COALESCE($4, specialization),
        office_address = COALESCE($5, office_address),
        office_city = COALESCE($6, office_city),
        office_postal_code = COALESCE($7, office_postal_code),
        phone = COALESCE($8, phone),
        contact_info = COALESCE($9, contact_info),
        slot_duration = COALESCE($10, slot_duration),
        updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING id, name, email, clinic_name, specialization,
                 office_address, office_city, office_postal_code, phone,
                 license_number, license_verified, slot_duration, contact_info, photo_url`,
      [userId, name, clinic_name, specialization, office_address,
       office_city, office_postal_code, phone, contact_info, slot_duration]
    );

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error updating vet profile:', error);
    res.status(500).json({ error: 'Failed to update vet profile' });
  }
};

// Upload vet photo
export const uploadPhoto = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const file = (req as any).file;

  if (!file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }

  try {
    const photoUrl = `/uploads/${file.filename}`;

    const result = await pool.query(
      `UPDATE users SET photo_url = $2, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING id, name, email, photo_url`,
      [userId, photoUrl]
    );

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error uploading photo:', error);
    res.status(500).json({ error: 'Failed to upload photo' });
  }
};

// Get vet's weekly availability
export const getVetAvailability = async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const result = await pool.query(
      `SELECT id, day_of_week, start_time, end_time, is_active
       FROM vet_availability
       WHERE vet_id = $1
       ORDER BY day_of_week, start_time`,
      [id]
    );

    res.json(result.rows);
  } catch (error) {
    console.error('Error getting vet availability:', error);
    res.status(500).json({ error: 'Failed to get availability' });
  }
};

// Add availability slot
export const addAvailability = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { day_of_week, start_time, end_time } = req.body;

  try {
    const result = await pool.query(
      `INSERT INTO vet_availability (vet_id, day_of_week, start_time, end_time)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [userId, day_of_week, start_time, end_time]
    );

    res.status(201).json(result.rows[0]);
  } catch (error: any) {
    if (error.code === '23505') {
      return res.status(400).json({ error: 'This time slot already exists' });
    }
    console.error('Error adding availability:', error);
    res.status(500).json({ error: 'Failed to add availability' });
  }
};

// Update availability slot
export const updateAvailability = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;
  const { start_time, end_time, is_active } = req.body;

  try {
    const result = await pool.query(
      `UPDATE vet_availability SET
        start_time = COALESCE($3, start_time),
        end_time = COALESCE($4, end_time),
        is_active = COALESCE($5, is_active),
        updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND vet_id = $1
       RETURNING *`,
      [userId, id, start_time, end_time, is_active]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Availability slot not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error updating availability:', error);
    res.status(500).json({ error: 'Failed to update availability' });
  }
};

// Delete availability slot
export const deleteAvailability = async (req: Request, res: Response) => {
  const userId = (req as any).user.id;
  const { id } = req.params;

  try {
    const result = await pool.query(
      'DELETE FROM vet_availability WHERE id = $1 AND vet_id = $2 RETURNING id',
      [id, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Availability slot not found' });
    }

    res.json({ message: 'Availability slot deleted' });
  } catch (error) {
    console.error('Error deleting availability:', error);
    res.status(500).json({ error: 'Failed to delete availability' });
  }
};

// Get available booking slots for a specific date
export const getAvailableSlots = async (req: Request, res: Response) => {
  const { id } = req.params;
  const { date } = req.query; // YYYY-MM-DD format

  if (!date) {
    return res.status(400).json({ error: 'Date is required' });
  }

  try {
    // Get vet's slot duration
    const vetResult = await pool.query(
      'SELECT slot_duration FROM users WHERE id = $1 AND role = $2',
      [id, 'vet']
    );

    if (vetResult.rows.length === 0) {
      return res.status(404).json({ error: 'Vet not found' });
    }

    const slotDuration = vetResult.rows[0].slot_duration || 30;

    // Get day of week for the requested date (0-6)
    const requestedDate = new Date(date as string);
    const dayOfWeek = requestedDate.getDay();

    // Get availability for that day
    const availabilityResult = await pool.query(
      `SELECT start_time, end_time
       FROM vet_availability
       WHERE vet_id = $1 AND day_of_week = $2 AND is_active = true
       ORDER BY start_time`,
      [id, dayOfWeek]
    );

    if (availabilityResult.rows.length === 0) {
      return res.json({ date, slots: [] });
    }

    // Get existing appointments for that date (not cancelled)
    const appointmentsResult = await pool.query(
      `SELECT start_time, end_time
       FROM appointments
       WHERE vet_id = $1 AND appointment_date = $2 AND status != 'cancelled'`,
      [id, date]
    );

    const bookedSlots = appointmentsResult.rows.map(a => ({
      start: a.start_time,
      end: a.end_time
    }));

    // Generate available slots
    const availableSlots: { start: string; end: string }[] = [];

    for (const availability of availabilityResult.rows) {
      let currentStart = timeToMinutes(availability.start_time);
      const periodEnd = timeToMinutes(availability.end_time);

      while (currentStart + slotDuration <= periodEnd) {
        const slotStart = minutesToTime(currentStart);
        const slotEnd = minutesToTime(currentStart + slotDuration);

        // Check if slot overlaps with any booked appointment
        const isBooked = bookedSlots.some(booked => {
          const bookedStart = timeToMinutes(booked.start);
          const bookedEnd = timeToMinutes(booked.end);
          return currentStart < bookedEnd && currentStart + slotDuration > bookedStart;
        });

        // Check if slot is in the past
        const now = new Date();
        const slotDateTime = new Date(`${date}T${slotStart}`);
        const isPast = slotDateTime < now;

        if (!isBooked && !isPast) {
          availableSlots.push({ start: slotStart, end: slotEnd });
        }

        currentStart += slotDuration;
      }
    }

    res.json({ date, slots: availableSlots });
  } catch (error) {
    console.error('Error getting available slots:', error);
    res.status(500).json({ error: 'Failed to get available slots' });
  }
};

// Helper functions
function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function minutesToTime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
}
