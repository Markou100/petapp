import { useEffect, useState } from 'react';
import { api, Shop, ShopStatus } from '../../api';
import ListingExtras from '../../components/ListingExtras';
import { Badge, button, card, danger, ErrorNote, input, message, quiet } from '../../components/ui';

const FILTERS: Array<{ value: ShopStatus; label: string }> = [
  { value: 'pending', label: 'Σε αναμονή' },
  { value: 'approved', label: 'Εγκεκριμένα' },
  { value: 'rejected', label: 'Απορριφθέντα' },
  { value: 'suspended', label: 'Σε αναστολή' },
];

export default function AdminShops() {
  const [status, setStatus] = useState<ShopStatus>('pending');
  const [shops, setShops] = useState<Shop[]>([]);
  const [error, setError] = useState('');

  const load = () => api.adminShops(status).then(setShops).catch((e) => setError(message(e)));
  useEffect(() => { load(); }, [status]);

  const act = async (work: () => Promise<unknown>) => {
    setError('');
    try { await work(); await load(); } catch (e) { setError(message(e)); }
  };

  return (
    <div>
      <h2>Καταστήματα</h2>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {FILTERS.map((f) => (
          <button key={f.value} style={f.value === status ? button : quiet} onClick={() => setStatus(f.value)}>{f.label}</button>
        ))}
      </div>
      <ErrorNote error={error} />
      {shops.length === 0 && <div style={card}>Κανένα κατάστημα εδώ.</div>}
      {shops.map((shop) => (
        <div key={shop.id} style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <strong>{shop.name}</strong>
            <Badge status={shop.status} />
          </div>
          <div style={{ fontSize: 14, color: '#374151', margin: '6px 0' }}>
            {[shop.address, shop.city, shop.postal_code].filter(Boolean).join(', ') || '—'} · {shop.phone ?? '—'} · {shop.website ?? '—'}
            <br />
            Υπεύθυνος: {shop.owner_email ?? 'κανένας'} · Μάρκες: {shop.brands.join(', ') || '—'}
            {shop.status_note && <><br />Σημείωση: {shop.status_note}</>}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {shop.status !== 'approved' && <button style={button} onClick={() => act(() => api.adminSetStatus(shop.id, 'approved'))}>Έγκριση</button>}
            {shop.status === 'pending' && (
              <button style={danger} onClick={() => { const note = window.prompt('Λόγος απόρριψης (προαιρετικό)'); if (note === null) return; act(() => api.adminSetStatus(shop.id, 'rejected', note || undefined)); }}>Απόρριψη</button>
            )}
            {shop.status === 'approved' && (
              <button style={danger} onClick={() => { const note = window.prompt('Λόγος αναστολής (προαιρετικό)'); if (note === null) return; act(() => api.adminSetStatus(shop.id, 'suspended', note || undefined)); }}>Αναστολή</button>
            )}
            <OwnerField onSave={(email) => act(() => api.adminSetOwner(shop.id, email))} />
          </div>
          {shop.status === 'approved' && (
            <details style={{ marginTop: 12 }}>
              <summary style={{ cursor: 'pointer', fontSize: 14 }}>Φωτογραφία και αυτοκόλλητο πόρτας</summary>
              <div style={{ marginTop: 12 }}><ListingExtras type="shop" id={shop.id} canReplace /></div>
            </details>
          )}
        </div>
      ))}
    </div>
  );
}

// Gives the shop to the account with this email: how a shop the admin registered reaches its keeper.
function OwnerField({ onSave }: { onSave: (email: string) => void }) {
  const [email, setEmail] = useState('');
  return (
    <span style={{ display: 'inline-flex', gap: 6 }}>
      <input style={{ ...input, width: 220 }} type="email" placeholder="email νέου υπευθύνου" value={email} onChange={(e) => setEmail(e.target.value)} />
      <button style={quiet} disabled={!email} onClick={() => { onSave(email); setEmail(''); }}>Ανάθεση</button>
    </span>
  );
}
