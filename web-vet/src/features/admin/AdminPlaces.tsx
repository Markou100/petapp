import { FormEvent, useEffect, useState } from 'react';
import { api, Place, PlaceInput } from '../../api';
import ListingExtras from '../../components/ListingExtras';
import { button, card, danger, ErrorNote, Field, input, message, quiet } from '../../components/ui';

const KINDS: Record<Place['kind'], string> = { cafe: 'Καφέ', bar: 'Μπαρ', restaurant: 'Εστιατόριο', other: 'Άλλο' };

export default function AdminPlaces() {
  const [places, setPlaces] = useState<Place[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');

  const load = () => api.adminPlaces().then(setPlaces).catch((e) => setError(message(e)));
  useEffect(() => { load(); }, []);

  return (
    <div>
      <h2>Φιλικοί χώροι</h2>
      <ErrorNote error={error} />
      {adding ? (
        <div style={card}>
          <h3 style={{ marginTop: 0 }}>Νέος χώρος</h3>
          <PlaceForm submitLabel="Προσθήκη" onCancel={() => setAdding(false)} onSubmit={async (values) => { const made = await api.adminCreatePlace(values); setAdding(false); await load(); setOpen(made.id); }} />
        </div>
      ) : (
        <button style={{ ...button, marginBottom: 16 }} onClick={() => setAdding(true)}>Προσθήκη χώρου</button>
      )}
      {places.map((place) => (
        <div key={place.id} style={{ ...card, opacity: place.hidden ? 0.6 : 1 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div>
              <strong>{place.name}</strong> · {KINDS[place.kind]} {place.hidden && <em>(κρυμμένος)</em>}
              <div style={{ fontSize: 14, color: '#6b7280' }}>
                {[place.address, place.city].filter(Boolean).join(', ') || '—'} · {place.pets_allowed === 'inside' ? 'Και μέσα' : 'Μόνο έξω'}
                {place.water_bowl ? ' · Μπολ με νερό' : ''}{place.lat === null ? ' · ΧΩΡΙΣ ΘΕΣΗ ΣΤΟΝ ΧΑΡΤΗ' : ''}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button style={quiet} onClick={() => setOpen(open === place.id ? null : place.id)}>{open === place.id ? 'Κλείσιμο' : 'Άνοιγμα'}</button>
              <button style={place.hidden ? button : danger} onClick={async () => { try { await api.adminHidePlace(place.id, !place.hidden); await load(); } catch (e) { setError(message(e)); } }}>
                {place.hidden ? 'Εμφάνιση' : 'Απόκρυψη'}
              </button>
            </div>
          </div>
          {open === place.id && (
            <div style={{ borderTop: '1px solid #e5e7eb', marginTop: 12, paddingTop: 12 }}>
              <ListingExtras type="place" id={place.id} photoUrl={place.photo_url} canReplace />
              <div style={{ height: 16 }} />
              <PlaceForm place={place} submitLabel="Αποθήκευση" onSubmit={async (values) => { await api.adminUpdatePlace(place.id, values); await load(); }} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function PlaceForm({ place, submitLabel, onSubmit, onCancel }: { place?: Place; submitLabel: string; onSubmit: (values: PlaceInput) => Promise<void>; onCancel?: () => void }) {
  const [v, setV] = useState({
    name: place?.name ?? '', kind: place?.kind ?? 'cafe', description: place?.description ?? '', address: place?.address ?? '', city: place?.city ?? '',
    postal_code: place?.postal_code ?? '', phone: place?.phone ?? '', website: place?.website ?? '', hours: place?.hours ?? '',
    lat: place?.lat?.toString() ?? '', lng: place?.lng?.toString() ?? '', pets_allowed: place?.pets_allowed ?? 'inside', water_bowl: place?.water_bowl ?? false, size_limit: place?.size_limit ?? '',
  });
  const [error, setError] = useState('');
  const set = (key: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [key]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const hasPosition = v.lat.trim() !== '' || v.lng.trim() !== '';
    const lat = Number(v.lat.replace(',', '.'));
    const lng = Number(v.lng.replace(',', '.'));
    if (hasPosition && (v.lat.trim() === '' || v.lng.trim() === '' || !Number.isFinite(lat) || !Number.isFinite(lng))) {
      setError('Δώστε και τις δύο συντεταγμένες ως αριθμούς, ή καμία.');
      return;
    }
    try {
      await onSubmit({ ...v, kind: v.kind as Place['kind'], pets_allowed: v.pets_allowed as Place['pets_allowed'], lat: hasPosition ? lat : null, lng: hasPosition ? lng : null });
    } catch (err) {
      setError(message(err));
    }
  };

  return (
    <form onSubmit={submit}>
      <ErrorNote error={error} />
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
        <Field label="Όνομα"><input style={input} value={v.name} onChange={set('name')} required maxLength={120} /></Field>
        <Field label="Είδος">
          <select style={input} value={v.kind} onChange={set('kind')}>{Object.entries(KINDS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select>
        </Field>
      </div>
      <Field label="Περιγραφή"><textarea style={{ ...input, minHeight: 60 }} value={v.description} onChange={set('description')} /></Field>
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 12 }}>
        <Field label="Διεύθυνση"><input style={input} value={v.address} onChange={set('address')} /></Field>
        <Field label="Πόλη"><input style={input} value={v.city} onChange={set('city')} /></Field>
        <Field label="Τ.Κ."><input style={input} value={v.postal_code} onChange={set('postal_code')} /></Field>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
        <Field label="Τηλέφωνο"><input style={input} value={v.phone} onChange={set('phone')} /></Field>
        <Field label="Ιστοσελίδα (https://…)"><input style={input} value={v.website} onChange={set('website')} /></Field>
        <Field label="Ώρες"><input style={input} value={v.hours} onChange={set('hours')} /></Field>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Γεωγραφικό πλάτος (χρειάζεται για πόντους)"><input style={input} value={v.lat} onChange={set('lat')} placeholder="37.9757" /></Field>
        <Field label="Γεωγραφικό μήκος"><input style={input} value={v.lng} onChange={set('lng')} placeholder="23.7340" /></Field>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
        <Field label="Κατοικίδια">
          <select style={input} value={v.pets_allowed} onChange={set('pets_allowed')}><option value="inside">Και μέσα</option><option value="outside">Μόνο έξω</option></select>
        </Field>
        <Field label="Όριο μεγέθους (αν υπάρχει)"><input style={input} value={v.size_limit} onChange={set('size_limit')} maxLength={120} /></Field>
        <label style={{ alignSelf: 'center', fontSize: 14 }}>
          <input type="checkbox" checked={v.water_bowl} onChange={(e) => setV({ ...v, water_bowl: e.target.checked })} /> Μπολ με νερό
        </label>
      </div>
      <button type="submit" style={button}>{submitLabel}</button>{' '}
      {onCancel && <button type="button" style={quiet} onClick={onCancel}>Άκυρο</button>}
    </form>
  );
}
