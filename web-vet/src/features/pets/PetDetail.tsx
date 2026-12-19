import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../../api';

interface Pet {
  id: string;
  name: string;
  species: string;
  breed: string;
  date_of_birth: string;
  weight_kg: number;
  notes: string;
}

interface Vaccination {
  id: string;
  vaccine_name: string;
  date_administered: string;
  next_due_date: string;
}

interface MedicalEntry {
  id: string;
  date: string;
  description: string;
  attachment_url?: string;
}

export default function PetDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pet, setPet] = useState<Pet | null>(null);
  const [vaccinations, setVaccinations] = useState<Vaccination[]>([]);
  const [history, setHistory] = useState<MedicalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddNote, setShowAddNote] = useState(false);
  const [noteDate, setNoteDate] = useState(new Date().toISOString().split('T')[0]);
  const [noteDesc, setNoteDesc] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!id) return;
    Promise.all([
      api.getPet(id),
      api.getVaccinations(id),
      api.getMedicalHistory(id),
    ]).then(([petData, vaccData, histData]) => {
      setPet(petData);
      setVaccinations(vaccData);
      setHistory(histData);
    }).finally(() => setLoading(false));
  }, [id]);

  const handleAddNote = async () => {
    if (!id || !noteDesc.trim()) return;
    setSaving(true);
    try {
      await api.addMedicalEntryWithFile(id, noteDate, noteDesc, selectedFile || undefined);
      const histData = await api.getMedicalHistory(id);
      setHistory(histData);
      setShowAddNote(false);
      setNoteDesc('');
      setSelectedFile(null);
    } finally {
      setSaving(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
    }
  };

  if (loading) return <p>Loading...</p>;
  if (!pet) return <p>Pet not found</p>;

  return (
    <div>
      <button className="btn btn-secondary" onClick={() => navigate('/')} style={{ marginBottom: 20 }}>
        Back to Pets
      </button>

      <div className="card">
        <h2>{pet.name}</h2>
        <p><strong>Species:</strong> {pet.species}</p>
        {pet.breed && <p><strong>Breed:</strong> {pet.breed}</p>}
        {pet.date_of_birth && <p><strong>DOB:</strong> {new Date(pet.date_of_birth).toLocaleDateString()}</p>}
        {pet.weight_kg && <p><strong>Weight:</strong> {pet.weight_kg} kg</p>}
        {pet.notes && <p><strong>Notes:</strong> {pet.notes}</p>}
        <button className="btn btn-primary" onClick={() => navigate(`/chat/${pet.id}`)} style={{ marginTop: 16 }}>
          Chat with Owner
        </button>
      </div>

      <div className="card">
        <h3 style={{ marginBottom: 16 }}>Vaccinations</h3>
        {vaccinations.length === 0 ? (
          <p>No vaccinations recorded</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Vaccine</th>
                <th>Date Given</th>
                <th>Next Due</th>
              </tr>
            </thead>
            <tbody>
              {vaccinations.map((v) => (
                <tr key={v.id}>
                  <td>{v.vaccine_name}</td>
                  <td>{new Date(v.date_administered).toLocaleDateString()}</td>
                  <td>{v.next_due_date ? new Date(v.next_due_date).toLocaleDateString() : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3>Medical History</h3>
          <button className="btn btn-primary" onClick={() => setShowAddNote(true)}>Add Note</button>
        </div>
        {showAddNote && (
          <div style={{ marginBottom: 16, padding: 16, background: '#f9fafb', borderRadius: 8 }}>
            <div style={{ marginBottom: 12 }}>
              <label style={{ display: 'block', marginBottom: 4 }}>Date</label>
              <input type="date" className="input" value={noteDate} onChange={(e) => setNoteDate(e.target.value)} />
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={{ display: 'block', marginBottom: 4 }}>Description</label>
              <textarea
                className="input"
                rows={3}
                value={noteDesc}
                onChange={(e) => setNoteDesc(e.target.value)}
                placeholder="Enter medical note..."
              />
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={{ display: 'block', marginBottom: 4 }}>Attachment (optional)</label>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={handleFileChange}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => fileInputRef.current?.click()}
              >
                {selectedFile ? selectedFile.name : 'Choose file (PDF or image)'}
              </button>
              {selectedFile && (
                <button
                  type="button"
                  style={{ marginLeft: 8, color: '#dc2626', background: 'none', border: 'none', cursor: 'pointer' }}
                  onClick={() => setSelectedFile(null)}
                >
                  Remove
                </button>
              )}
            </div>
            <button className="btn btn-primary" onClick={handleAddNote} disabled={saving} style={{ marginRight: 8 }}>
              {saving ? 'Saving...' : 'Save'}
            </button>
            <button className="btn btn-secondary" onClick={() => { setShowAddNote(false); setSelectedFile(null); }}>
              Cancel
            </button>
          </div>
        )}
        {history.length === 0 ? (
          <p>No medical history recorded</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Description</th>
                <th>Attachment</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id}>
                  <td>{new Date(h.date).toLocaleDateString()}</td>
                  <td>{h.description}</td>
                  <td>{h.attachment_url ? 'Yes' : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
