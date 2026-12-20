import { useEffect, useState } from 'react';
import { api, ListingType, SERVER_URL } from '../api';
import { button, ErrorNote, message, quiet } from './ui';

// The photo and the door sticker of a shop or a place.
export default function ListingExtras({ type, id, photoUrl, canReplace }: { type: ListingType; id: string; photoUrl?: string | null; canReplace: boolean }) {
  const [photo, setPhoto] = useState(photoUrl ?? null);
  const [sticker, setSticker] = useState<{ code: string; url: string } | null>(null);
  const [image, setImage] = useState('');
  const [error, setError] = useState('');

  const loadSticker = async () => {
    try {
      setSticker(await api.sticker(type, id));
      setImage(await api.stickerImage(type, id));
    } catch (e) {
      setError(message(e));
    }
  };
  useEffect(() => { loadSticker(); }, [type, id]);

  return (
    <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>
      <ErrorNote error={error} />
      <div>
        {photo && <img src={`${SERVER_URL}${photo}`} alt="" style={{ width: 200, height: 140, objectFit: 'cover', borderRadius: 8, display: 'block', marginBottom: 8 }} />}
        <label style={{ ...quiet, display: 'inline-block' }}>
          {photo ? 'Αλλαγή φωτογραφίας' : 'Προσθήκη φωτογραφίας'}
          <input
            type="file"
            accept="image/jpeg,image/png"
            style={{ display: 'none' }}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setError('');
              try { setPhoto((await api.uploadPhoto(type, id, file)).photo_url); } catch (err) { setError(message(err)); }
            }}
          />
        </label>
        {canReplace && photo && (
          <button style={{ ...quiet, marginLeft: 8 }} onClick={async () => { try { await api.removePhoto(type, id); setPhoto(null); } catch (e) { setError(message(e)); } }}>
            Αφαίρεση
          </button>
        )}
        <div style={{ fontSize: 12, color: '#6b7280', marginTop: 4 }}>JPEG ή PNG, έως 5 MB.</div>
      </div>
      {sticker && (
        <div>
          {image && <img src={image} alt="QR" style={{ width: 160, height: 160, display: 'block' }} />}
          <div style={{ fontFamily: 'monospace', letterSpacing: 2 }}>{sticker.code}</div>
          <div style={{ fontSize: 12, color: '#6b7280', wordBreak: 'break-all', maxWidth: 220 }}>{sticker.url}</div>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            {image && <a href={image} download={`sticker-${sticker.code}.svg`} style={{ ...button, textDecoration: 'none' }}>Λήψη για εκτύπωση</a>}
            {canReplace && (
              <button
                style={quiet}
                onClick={async () => {
                  if (!window.confirm('Ο τωρινός κωδικός θα πάψει να λειτουργεί. Θα χρειαστεί νέο αυτοκόλλητο. Συνέχεια;')) return;
                  try { await api.replaceSticker(type, id); await loadSticker(); } catch (e) { setError(message(e)); }
                }}
              >
                Νέος κωδικός
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
