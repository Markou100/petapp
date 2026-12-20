import { CSSProperties, ReactNode } from 'react';

export const card: CSSProperties = { background: 'white', borderRadius: 12, padding: 20, marginBottom: 16, boxShadow: '0 1px 3px rgba(0,0,0,0.08)' };
export const input: CSSProperties = { width: '100%', padding: '9px 11px', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' };
export const button: CSSProperties = { padding: '9px 16px', background: '#2D6A4F', color: 'white', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 500 };
export const quiet: CSSProperties = { ...button, background: '#e5e7eb', color: '#111827' };
export const danger: CSSProperties = { ...button, background: '#b91c1c' };

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: 'block', marginBottom: 12, fontSize: 13, fontWeight: 500, color: '#374151' }}>
      {label}
      <div style={{ marginTop: 4 }}>{children}</div>
    </label>
  );
}

const STATUS: Record<string, { text: string; color: string }> = {
  pending: { text: 'Σε αναμονή έγκρισης', color: '#b45309' },
  approved: { text: 'Εγκεκριμένο', color: '#15803d' },
  rejected: { text: 'Απορρίφθηκε', color: '#b91c1c' },
  suspended: { text: 'Σε αναστολή', color: '#b91c1c' },
  scheduled: { text: 'Προγραμματισμένη', color: '#1d4ed8' },
  active: { text: 'Ενεργή', color: '#15803d' },
  ended: { text: 'Έληξε', color: '#6b7280' },
  withdrawn: { text: 'Αποσύρθηκε', color: '#6b7280' },
};

export function Badge({ status }: { status: string }) {
  const known = STATUS[status] ?? { text: status, color: '#6b7280' };
  return <span style={{ fontSize: 12, fontWeight: 600, color: known.color, border: `1px solid ${known.color}`, borderRadius: 999, padding: '2px 10px' }}>{known.text}</span>;
}

export function ErrorNote({ error }: { error: string }) {
  return error ? <div style={{ background: '#fee2e2', color: '#991b1b', padding: '10px 12px', borderRadius: 8, marginBottom: 12, fontSize: 14 }}>{error}</div> : null;
}

export const message = (error: unknown) => (error instanceof Error ? error.message : 'Κάτι πήγε στραβά');
