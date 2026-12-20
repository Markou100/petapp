import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, Shop } from '../../api';
import { Badge, button, card, ErrorNote, message } from '../../components/ui';
import ShopForm from './ShopForm';

export default function MyShops() {
  const [shops, setShops] = useState<Shop[] | null>(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);

  const load = () => api.myShops().then(setShops).catch((e) => setError(message(e)));
  useEffect(() => { load(); }, []);

  return (
    <div>
      <h2>Τα καταστήματά μου</h2>
      <ErrorNote error={error} />
      {shops?.length === 0 && !adding && (
        <div style={card}>Δεν έχετε καταχωρίσει κατάστημα. Καταχωρίστε το και θα εγκριθεί από τον διαχειριστή πριν εμφανιστεί στους ιδιοκτήτες κατοικιδίων.</div>
      )}
      {shops?.map((shop) => (
        <Link key={shop.id} to={`/shops/${shop.id}`} style={{ ...card, display: 'flex', justifyContent: 'space-between', alignItems: 'center', textDecoration: 'none', color: 'inherit' }}>
          <div>
            <strong>{shop.name}</strong>
            <div style={{ color: '#6b7280', fontSize: 14 }}>{[shop.address, shop.city].filter(Boolean).join(', ')}</div>
            {shop.status_note && <div style={{ color: '#b45309', fontSize: 13 }}>Σημείωση διαχειριστή: {shop.status_note}</div>}
          </div>
          <Badge status={shop.status} />
        </Link>
      ))}
      {adding ? (
        <div style={card}>
          <h3 style={{ marginTop: 0 }}>Νέο κατάστημα</h3>
          <ShopForm submitLabel="Καταχώριση" onSubmit={async (values) => { await api.registerShop(values); setAdding(false); await load(); }} />
        </div>
      ) : (
        <button style={button} onClick={() => setAdding(true)}>Καταχώριση καταστήματος</button>
      )}
    </div>
  );
}
