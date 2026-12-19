import { Response } from 'express';
import { pool } from '../config/db';
import { AccessError, PetRequest, sendAccessError, withPetLocked } from '../pets/access';
import { ATTACHMENT, FileError, forgetFiles, prepareFile, recordFile, removeStoredFiles, sendFileError } from '../files/storage';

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

  let prepared = null;
  if (req.file) {
    try {
      prepared = await prepareFile(req.file, ATTACHMENT);
    } catch (error) {
      if (error instanceof FileError) return sendFileError(res, error);
      throw error;
    }
  }

  try {
    const row = await withPetLocked(pool, req.petId!, req.userId!, 'edit', async (client) => {
      const fileId = prepared ? await recordFile(client, req.petId!, req.userId!, prepared) : null;
      const result = await client.query(
        `INSERT INTO medical_history (pet_id, date, description, created_by, attachment_file_id)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [req.petId, date, description, req.userId, fileId]
      );
      return result.rows[0];
    });
    res.status(201).json(presentEntry(row));
  } catch (error) {
    // The entry was not saved, so its file must not stay on disk.
    if (prepared) removeStoredFiles([prepared.storedName]);
    if (error instanceof AccessError) return sendAccessError(res, error);
    throw error;
  }
};

export const getMedicalHistory = async (req: PetRequest, res: Response) => {
  const result = await pool.query('SELECT * FROM medical_history WHERE pet_id = $1 ORDER BY date DESC', [req.petId]);
  res.json(result.rows.map(presentEntry));
};

export const deleteMedicalEntry = async (req: PetRequest, res: Response) => {
  try {
    const removed = await withPetLocked(pool, req.petId!, req.userId!, 'edit', async (client) => {
      const entry = await client.query(
        'DELETE FROM medical_history WHERE id = $1 AND pet_id = $2 RETURNING attachment_file_id',
        [req.params.id, req.petId]
      );
      return forgetFiles(client, [entry.rows[0]?.attachment_file_id ?? null]);
    });
    removeStoredFiles(removed);
    res.status(204).send();
  } catch (error) {
    if (error instanceof AccessError) return sendAccessError(res, error);
    throw error;
  }
};
