import { Response } from 'express';
import { pool } from '../config/db';
import { PetRequest } from '../pets/access';
import { ATTACHMENT, deleteFiles, FileError, sendFileError, storeFile } from '../files/storage';

// Access is decided before these run: requirePet / requireRecord set req.petId.

function presentEntry(row: any) {
  const { attachment_file_id, ...entry } = row;
  return { ...entry, attachment_url: attachment_file_id ? `/api/files/${attachment_file_id}` : null };
}

export const createVaccination = async (req: PetRequest, res: Response) => {
  const { vaccine_name, date_administered, next_due_date } = req.body;
  const result = await pool.query(
    `INSERT INTO vaccinations (pet_id, vaccine_name, date_administered, next_due_date)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [req.petId, vaccine_name, date_administered, next_due_date || null]
  );
  res.status(201).json(result.rows[0]);
};

export const getVaccinations = async (req: PetRequest, res: Response) => {
  const result = await pool.query(
    'SELECT * FROM vaccinations WHERE pet_id = $1 ORDER BY date_administered DESC',
    [req.petId]
  );
  res.json(result.rows);
};

export const updateVaccination = async (req: PetRequest, res: Response) => {
  const { vaccine_name, date_administered, next_due_date } = req.body;
  const result = await pool.query(
    `UPDATE vaccinations SET vaccine_name = COALESCE($1, vaccine_name),
     date_administered = COALESCE($2, date_administered),
     next_due_date = COALESCE($3, next_due_date)
     WHERE id = $4 AND pet_id = $5 RETURNING *`,
    [vaccine_name, date_administered, next_due_date, req.params.id, req.petId]
  );
  res.json(result.rows[0]);
};

export const deleteVaccination = async (req: PetRequest, res: Response) => {
  await pool.query('DELETE FROM vaccinations WHERE id = $1 AND pet_id = $2', [req.params.id, req.petId]);
  res.status(204).send();
};

export const createMedicalEntry = async (req: PetRequest, res: Response) => {
  const { date, description } = req.body;

  let attachmentId: string | null = null;
  if (req.file) {
    try {
      const stored = await storeFile(pool, {
        petId: req.petId!,
        uploadedBy: req.userId!,
        buffer: req.file.buffer,
        originalName: req.file.originalname,
        ...ATTACHMENT,
      });
      attachmentId = stored.id;
    } catch (error) {
      if (error instanceof FileError) return sendFileError(res, error);
      throw error;
    }
  }

  const result = await pool.query(
    `INSERT INTO medical_history (pet_id, date, description, created_by, attachment_file_id)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [req.petId, date, description, req.userId, attachmentId]
  );
  res.status(201).json(presentEntry(result.rows[0]));
};

export const getMedicalHistory = async (req: PetRequest, res: Response) => {
  const result = await pool.query('SELECT * FROM medical_history WHERE pet_id = $1 ORDER BY date DESC', [req.petId]);
  res.json(result.rows.map(presentEntry));
};

export const deleteMedicalEntry = async (req: PetRequest, res: Response) => {
  const removed = await pool.query(
    'DELETE FROM medical_history WHERE id = $1 AND pet_id = $2 RETURNING attachment_file_id',
    [req.params.id, req.petId]
  );
  const fileId = removed.rows[0]?.attachment_file_id;
  if (fileId) await deleteFiles(pool, [fileId]);
  res.status(204).send();
};
