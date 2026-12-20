import { FormEvent, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, Demand, Offer, OfferInput, Shop } from '../../api';
import { Badge, button, card, danger, ErrorNote, Field, input, message, quiet } from '../../components/ui';
import ShopForm from './ShopForm';
import ListingExtras from '../../components/ListingExtras';

const HOW: Record<Offer['how'], string> = { in_shop: 'Στο κατάστημα', shipped: 'Αποστολή από το κατάστημα', delivery: 'Υπηρεσία διανομής (efood, Wolt)' };
const KIND: Record<Demand['kind'], string> = { brand: 'Μάρκα', product: 'Προϊόν', type: 'Είδος' };
// Today's date as the clocks in Athens show it, which is what the server goes by.
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens' }).format(new Date());

export default function ShopPage() {
  const { id = '' } = useParams();
  const [shop, setShop] = useState<Shop | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [demand, setDemand] = useState<Demand[] | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);

  const load = async () => {
    try {
      const mine = (await api.myShops()).find((s) => s.id === id) ?? (await api.getShop(id));
      setShop(mine);
      setOffers(await api.offers(id));
      setDemand(mine.status === 'approved' ? await api.demand(id) : null);
    } catch (e) {
      setError(message(e));
    }
  };
  useEffect(() => { load(); }, [id]);

  if (!shop) return <ErrorNote error={error || 'Φόρτωση…'} />;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <h2 style={{ margin: '12px 0' }}>{shop.name}</h2>
        <Badge status={shop.status} />
      </div>
      <ErrorNote error={error} />
      {shop.status !== 'approved' && (
        <div style={{ ...card, background: '#fffbeb' }}>
          Το κατάστημα δεν είναι ακόμη εγκεκριμένο. Μπορείτε να ετοιμάσετε προσφορές· θα σταλούν στους ιδιοκτήτες μόλις εγκριθεί.
        </div>
      )}

      <Redeem shopId={id} onUsed={load} />

      <div style={card}>
        <h3 style={{ marginTop: 0 }}>Προσφορές</h3>
        {offers.length === 0 && <p style={{ color: '#6b7280' }}>Καμία προσφορά ακόμη.</p>}
        {offers.map((offer) => (
          <div key={offer.id} style={{ borderTop: '1px solid #e5e7eb', padding: '12px 0', display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <strong>{offer.discount}</strong> · {offer.title} <Badge status={offer.status} />
              <div style={{ fontSize: 13, color: '#6b7280' }}>
                {[offer.brand, offer.product, offer.item_type].filter(Boolean).join(' · ')} · {offer.starts_on} έως {offer.ends_on} · {HOW[offer.how]}
              </div>
              <div style={{ fontSize: 13 }}>
                Ειδοποιήθηκαν: {offer.told} · {offer.how === 'in_shop' ? `Χρησιμοποιήθηκαν κωδικοί: ${offer.used}` : `Πάτησαν τον σύνδεσμο: ${offer.taps}`}
              </div>
            </div>
            {(offer.status === 'active' || offer.status === 'scheduled') && (
              <button
                style={{ ...danger, alignSelf: 'center' }}
                onClick={async () => {
                  if (!window.confirm('Να αποσυρθεί η προσφορά;')) return;
                  try { await api.withdrawOffer(offer.id); await load(); } catch (e) { setError(message(e)); }
                }}
              >
                Απόσυρση
              </button>
            )}
          </div>
        ))}
        <OfferForm shopId={id} onCreated={load} />
      </div>

      <div style={card}>
        <h3 style={{ marginTop: 0 }}>Τι ζητούν οι ιδιοκτήτες</h3>
        <p style={{ color: '#6b7280', fontSize: 14 }}>Πόσοι ιδιοκτήτες έχουν βάλει κάτι στη λίστα επιθυμιών τους. Δεν φαίνονται ονόματα.</p>
        {demand === null && <p>Διαθέσιμο μόλις εγκριθεί το κατάστημα.</p>}
        {demand?.length === 0 && <p>Δεν υπάρχουν ακόμη επιθυμίες.</p>}
        {demand && demand.length > 0 && (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <tbody>
              {demand.map((row) => (
                <tr key={`${row.kind}:${row.text}`} style={{ borderTop: '1px solid #e5e7eb' }}>
                  <td style={{ padding: '6px 0', color: '#6b7280', width: 90 }}>{KIND[row.kind]}</td>
                  <td>{row.text}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600 }}>{row.owners}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {shop.status === 'approved' && (
        <div style={card}>
          <h3 style={{ marginTop: 0 }}>Φωτογραφία και αυτοκόλλητο πόρτας</h3>
          <ListingExtras type="shop" id={id} canReplace={false} />
        </div>
      )}

      <div style={card}>
        <h3 style={{ marginTop: 0 }}>Στοιχεία καταστήματος</h3>
        {editing ? (
          <ShopForm shop={shop} submitLabel="Αποθήκευση" onSubmit={async (values) => { await api.updateShop(id, values); setEditing(false); await load(); }} />
        ) : (
          <>
            <p style={{ color: '#374151' }}>{[shop.address, shop.city, shop.postal_code].filter(Boolean).join(', ') || '—'}<br />{shop.phone} {shop.website}<br />{shop.hours}</p>
            <p style={{ fontSize: 13, color: '#6b7280' }}>Η αλλαγή ονόματος, διεύθυνσης ή πόλης στέλνει το κατάστημα ξανά για έγκριση.</p>
            <button style={quiet} onClick={() => setEditing(true)}>Αλλαγή στοιχείων</button>
          </>
        )}
      </div>
    </div>
  );
}

// The till: the customer shows a code in the app, the shop types it here.
function Redeem({ shopId, onUsed }: { shopId: string; onUsed: () => void }) {
  const [code, setCode] = useState('');
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const used = await api.redeem(shopId, code);
      setResult({ ok: true, text: `Ισχύει: ${used.discount} · ${used.offer}` });
      setCode('');
      onUsed();
    } catch (err) {
      setResult({ ok: false, text: message(err) });
    }
  };
  return (
    <form onSubmit={submit} style={{ ...card, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
      <strong>Κωδικός πελάτη</strong>
      <input style={{ ...input, width: 160, textTransform: 'uppercase', letterSpacing: 3 }} value={code} onChange={(e) => setCode(e.target.value)} maxLength={8} required />
      <button style={button} type="submit">Χρήση κωδικού</button>
      {result && <span style={{ color: result.ok ? '#15803d' : '#b91c1c', fontWeight: 500 }}>{result.text}</span>}
    </form>
  );
}

function OfferForm({ shopId, onCreated }: { shopId: string; onCreated: () => void }) {
  const empty = { title: '', brand: '', product: '', item_type: '', discount: '', starts_on: today(), ends_on: today(), how: 'in_shop' as Offer['how'], link_url: '', contact_phone: '', coupon_code: '' };
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(empty);
  const [error, setError] = useState('');
  const set = (key: keyof typeof values) => (e: { target: { value: string } }) => setValues({ ...values, [key]: e.target.value });

  if (!open) return <button style={{ ...button, marginTop: 12 }} onClick={() => setOpen(true)}>Νέα προσφορά</button>;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.createOffer(shopId, values as OfferInput);
      setValues(empty);
      setOpen(false);
      onCreated();
    } catch (err) {
      setError(message(err));
    }
  };

  return (
    <form onSubmit={submit} style={{ borderTop: '1px solid #e5e7eb', marginTop: 12, paddingTop: 12 }}>
      <ErrorNote error={error} />
      <p style={{ fontSize: 13, color: '#6b7280', marginTop: 0 }}>
        Η προσφορά στέλνεται μόνο σε ιδιοκτήτες που ζητούν αυτή τη μάρκα, το προϊόν ή το είδος. Συμπληρώστε τουλάχιστον ένα από τα τρία.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
        <Field label="Τίτλος"><input style={input} value={values.title} onChange={set('title')} required maxLength={120} /></Field>
        <Field label="Έκπτωση (π.χ. -20%)"><input style={input} value={values.discount} onChange={set('discount')} required maxLength={60} /></Field>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
        <Field label="Μάρκα"><input style={input} value={values.brand} onChange={set('brand')} /></Field>
        <Field label="Προϊόν"><input style={input} value={values.product} onChange={set('product')} /></Field>
        <Field label="Είδος (π.χ. Κρεβάτι)"><input style={input} value={values.item_type} onChange={set('item_type')} /></Field>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
        <Field label="Από"><input type="date" style={input} value={values.starts_on} onChange={set('starts_on')} required /></Field>
        <Field label="Έως"><input type="date" style={input} value={values.ends_on} onChange={set('ends_on')} required /></Field>
        <Field label="Πώς το παίρνει ο πελάτης">
          <select style={input} value={values.how} onChange={set('how')}>
            {Object.entries(HOW).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Field>
      </div>
      {values.how !== 'in_shop' && (
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 12 }}>
          <Field label="Σύνδεσμος παραγγελίας (https://…)"><input style={input} value={values.link_url} onChange={set('link_url')} /></Field>
          <Field label="Τηλέφωνο παραγγελίας"><input style={input} value={values.contact_phone} onChange={set('contact_phone')} /></Field>
          <Field label="Κουπόνι (προαιρετικό)"><input style={input} value={values.coupon_code} onChange={set('coupon_code')} maxLength={40} /></Field>
        </div>
      )}
      <button style={button} type="submit">Δημοσίευση</button>{' '}
      <button style={quiet} type="button" onClick={() => setOpen(false)}>Άκυρο</button>
    </form>
  );
}
