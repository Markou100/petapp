import { FormEvent, useState } from 'react';
import { Shop, ShopInput } from '../../api';
import { button, ErrorNote, Field, input, message } from '../../components/ui';

// The details a shop keeper fills in. Used to register a shop and to change one.
export default function ShopForm({ shop, submitLabel, onSubmit }: { shop?: Shop; submitLabel: string; onSubmit: (values: ShopInput) => Promise<void> }) {
  const [values, setValues] = useState({
    name: shop?.name ?? '',
    description: shop?.description ?? '',
    address: shop?.address ?? '',
    city: shop?.city ?? '',
    postal_code: shop?.postal_code ?? '',
    phone: shop?.phone ?? '',
    website: shop?.website ?? '',
    hours: shop?.hours ?? '',
    brands: (shop?.brands ?? []).join(', '),
    lat: shop?.lat?.toString() ?? '',
    lng: shop?.lng?.toString() ?? '',
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof values) => (e: { target: { value: string } }) => setValues({ ...values, [key]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const hasPosition = values.lat.trim() !== '' || values.lng.trim() !== '';
    const lat = Number(values.lat.replace(',', '.'));
    const lng = Number(values.lng.replace(',', '.'));
    if (hasPosition && (!Number.isFinite(lat) || !Number.isFinite(lng) || values.lat.trim() === '' || values.lng.trim() === '')) {
      setError('Δώστε και τις δύο συντεταγμένες ως αριθμούς, ή καμία.');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        name: values.name,
        description: values.description,
        address: values.address,
        city: values.city,
        postal_code: values.postal_code,
        phone: values.phone,
        website: values.website,
        hours: values.hours,
        brands: values.brands.split(',').map((b) => b.trim()).filter(Boolean),
        lat: hasPosition ? lat : null,
        lng: hasPosition ? lng : null,
      });
    } catch (err) {
      setError(message(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <ErrorNote error={error} />
      <Field label="Όνομα καταστήματος"><input style={input} value={values.name} onChange={set('name')} required maxLength={120} /></Field>
      <Field label="Περιγραφή"><textarea style={{ ...input, minHeight: 70 }} value={values.description} onChange={set('description')} maxLength={2000} /></Field>
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 12 }}>
        <Field label="Διεύθυνση"><input style={input} value={values.address} onChange={set('address')} maxLength={200} /></Field>
        <Field label="Πόλη"><input style={input} value={values.city} onChange={set('city')} maxLength={100} /></Field>
        <Field label="Τ.Κ."><input style={input} value={values.postal_code} onChange={set('postal_code')} maxLength={10} /></Field>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Τηλέφωνο"><input style={input} value={values.phone} onChange={set('phone')} /></Field>
        <Field label="Ιστοσελίδα (https://…)"><input style={input} value={values.website} onChange={set('website')} /></Field>
      </div>
      <Field label="Ώρες λειτουργίας"><input style={input} value={values.hours} onChange={set('hours')} maxLength={500} /></Field>
      <Field label="Μάρκες που διαθέτετε (χωρισμένες με κόμμα)"><input style={input} value={values.brands} onChange={set('brands')} /></Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Γεωγραφικό πλάτος (για τον χάρτη)"><input style={input} value={values.lat} onChange={set('lat')} placeholder="37.9757" /></Field>
        <Field label="Γεωγραφικό μήκος"><input style={input} value={values.lng} onChange={set('lng')} placeholder="23.7340" /></Field>
      </div>
      <button type="submit" style={button} disabled={saving}>{saving ? 'Αποθήκευση…' : submitLabel}</button>
    </form>
  );
}
