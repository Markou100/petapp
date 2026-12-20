import { useEffect, useState } from 'react';
import { api, Flagged, FoundPostRow, Report, SERVER_URL } from '../../api';
import { button, card, danger, ErrorNote, message } from '../../components/ui';

// What owners reported, and places several visitors said were not as described.
export default function AdminReports() {
  const [reports, setReports] = useState<Report[]>([]);
  const [flagged, setFlagged] = useState<Flagged[]>([]);
  const [found, setFound] = useState<FoundPostRow[]>([]);
  const [error, setError] = useState('');

  const load = async () => {
    try {
      setReports(await api.adminReports());
      setFlagged(await api.adminFlagged());
      setFound(await api.adminFoundPosts());
    } catch (e) {
      setError(message(e));
    }
  };
  useEffect(() => { load(); }, []);
  const act = async (work: () => Promise<unknown>) => { setError(''); try { await work(); await load(); } catch (e) { setError(message(e)); } };

  return (
    <div>
      <h2>Αναφορές ιδιοκτητών</h2>
      <ErrorNote error={error} />
      {reports.length === 0 && <div style={card}>Καμία ανοιχτή αναφορά.</div>}
      {reports.map((report) => (
        <div key={report.id} style={card}>
          <strong>{report.listing_name ?? '(διαγραμμένη καταχώριση)'}</strong> · {report.type === 'shop' ? 'Κατάστημα' : 'Χώρος'}
          <p style={{ margin: '6px 0', whiteSpace: 'pre-wrap' }}>{report.reason}</p>
          <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 8 }}>{report.reporter_email} · {new Date(report.created_at).toLocaleString('el-GR')}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button style={button} onClick={() => act(() => api.adminResolveReport(report.id))}>Κλείσιμο αναφοράς</button>
            {report.type === 'place' && (
              <button style={danger} onClick={() => act(async () => { await api.adminHidePlace(report.listing_id, true); await api.adminResolveReport(report.id); })}>Απόκρυψη χώρου και κλείσιμο</button>
            )}
            {report.type === 'shop' && (
              <button style={danger} onClick={() => act(async () => { // The keeper sees this note, so it never carries what the person who reported wrote.
                await api.adminSetStatus(report.listing_id, 'suspended', 'Σε έλεγχο μετά από αναφορά'); await api.adminResolveReport(report.id); })}>Αναστολή καταστήματος και κλείσιμο</button>
            )}
          </div>
        </div>
      ))}

      <h2>Χώροι που «δεν ήταν όπως περιγράφονται»</h2>
      <p style={{ color: '#6b7280', fontSize: 14 }}>Εμφανίζονται όταν τρεις ή περισσότεροι επισκέπτες απάντησαν «όχι».</p>
      {flagged.length === 0 && <div style={card}>Κανένας.</div>}
      {flagged.map((place) => (
        <div key={place.id} style={{ ...card, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <strong>{place.name}</strong> {place.city && `· ${place.city}`} {place.hidden && <em>(κρυμμένος)</em>}
            <div style={{ fontSize: 14 }}>Όχι: {place.no_answers} · Ναι: {place.yes_answers}</div>
          </div>
          {!place.hidden && <button style={danger} onClick={() => act(() => api.adminHidePlace(place.id, true))}>Απόκρυψη</button>}
        </div>
      ))}

      <h2>Αναρτήσεις «βρήκα κατοικίδιο»</h2>
      <p style={{ color: '#6b7280', fontSize: 14 }}>Δημοσιεύονται χωρίς έλεγχο. Οι αναφερμένες εμφανίζονται πρώτες.</p>
      {found.length === 0 && <div style={card}>Καμία ανοιχτή ανάρτηση.</div>}
      {found.map((post) => (
        <div key={post.id} style={{ ...card, display: 'flex', gap: 16, alignItems: 'flex-start' }}>
          {post.photo_url && <img src={`${SERVER_URL}${post.photo_url}`} alt="" style={{ width: 140, height: 140, objectFit: 'cover', borderRadius: 8 }} />}
          <div style={{ flex: 1 }}>
            <div>{post.description ?? '—'}</div>
            <div style={{ fontSize: 13, color: '#6b7280' }}>
              {post.author_email} · {new Date(post.created_at).toLocaleString('el-GR')} · Επικοινωνία: {post.contact ?? '—'}
            </div>
            {post.reports > 0 && <div style={{ color: '#b91c1c', fontSize: 14, marginTop: 4 }}>Αναφορές ({post.reports}): {post.reasons.join(' · ')}</div>}
          </div>
          <button style={danger} onClick={() => act(() => api.adminRemoveFoundPost(post.id))}>Αφαίρεση</button>
        </div>
      ))}
    </div>
  );
}
