import fs from 'fs';
import path from 'path';
import { createAdmin } from '../src/db/create-admin';
import { todayInAthens } from '../src/http/dates';
import { dispatchDue } from '../src/push/dispatcher';
import { addDays } from '../src/reminders/schedule';
import { alertHelpers } from '../src/lost/alerts';
import { announceOffers } from '../src/shops/announce';
import { api, newUser, TestUser } from '../test/helpers';
import { resetDatabase, testPool } from '../test/setup';

// How long the things an owner waits for take, with the database filled as it might be
// after a good year: 20,000 owners, their pets, records, wishes, shops, places and alerts.
// Run with `npm run bench`. Numbers are milliseconds in this process, database included.

const USERS = 20_000;
const sql = (text: string, params: unknown[] = []) => testPool.query(text, params);

let me: TestUser;
let keeper: TestUser;
let admin: Record<string, string>;
let pet: string;
let shop: string;
const results: Array<{ what: string; median: number; worst: number; kb: string }> = [];

async function time(what: string, run: () => Promise<{ status?: number } | unknown>, times = 15): Promise<void> {
  const samples: number[] = [];
  let bytes = -1;
  for (let i = 0; i < times; i++) {
    const started = performance.now();
    const res: any = await run();
    samples.push(performance.now() - started);
    if (res && res.text !== undefined) bytes = Buffer.byteLength(res.text ?? '');
    if (res && typeof res.status === 'number' && res.status >= 400) throw new Error(`${what}: status ${res.status} ${JSON.stringify(res.body).slice(0, 200)}`);
  }
  samples.sort((a, b) => a - b);
  results.push({ what, median: Math.round(samples[Math.floor(samples.length / 2)]), worst: Math.round(samples[samples.length - 1]), kb: bytes < 0 ? '' : `${(bytes / 1024).toFixed(1)} KB` });
}

beforeAll(async () => {
  await resetDatabase();
  const { resetRateLimits } = await import('../src/middleware/rateLimit');
  me = await newUser('me@example.com');
  keeper = await newUser('keeper@example.com');
  await createAdmin(testPool, 'admin@example.com', 'admin-password-12');
  admin = { Authorization: `Bearer ${(await api().post('/api/auth/login').send({ email: 'admin@example.com', password: 'admin-password-12' })).body.token}` };

  // Around Athens, spread over roughly 60 km.
  const lat = `37.98 + (random() - 0.5) * 0.6`;
  const lng = `23.73 + (random() - 0.5) * 0.6`;

  await sql(`INSERT INTO users (email, password, name, help_nearby, help_lat, help_lng, home_lat, home_lng)
             SELECT 'u' || n || '@example.com', 'x', 'User ' || n, n % 4 = 0, ${lat}, ${lng}, ${lat}, ${lng} FROM generate_series(1, ${USERS}) n`);
  await sql(`INSERT INTO pets (name, species, date_of_birth) SELECT 'Pet ' || n, 'dog', '2020-01-01' FROM generate_series(1, ${USERS}) n`);
  await sql(`INSERT INTO pet_members (pet_id, user_id, role)
             SELECT p.id, u.id, 'owner' FROM (SELECT id, row_number() OVER (ORDER BY created_at, id) AS n FROM pets) p
             JOIN (SELECT id, row_number() OVER (ORDER BY created_at, id) AS n FROM users WHERE email LIKE 'u%') u USING (n)`);
  await sql(`INSERT INTO timeline_entries (pet_id, type, entry_date, title, notes)
             SELECT p.id, (ARRAY['vaccination','vet_visit','medication','note'])[1 + (g % 4)], CURRENT_DATE - (g * 20), 'Entry ' || g, repeat('note ', 20)
             FROM pets p, generate_series(1, 10) g`);
  await sql(`INSERT INTO reminders (pet_id, type, title, repeat_kind, next_due_on)
             SELECT p.id, 'custom', 'Reminder ' || g, 'none', CURRENT_DATE + g FROM pets p, generate_series(1, 3) g`);
  await sql(`INSERT INTO wish_items (pet_id, kind, text, norm)
             SELECT p.id, 'brand', 'Brand ' || (1 + (row_number() OVER ()) % 200), 'brand ' || (1 + (row_number() OVER ()) % 200) FROM pets p`);
  await sql(`INSERT INTO wish_items (pet_id, kind, text, norm)
             SELECT p.id, 'product', 'Brand ' || (1 + (row_number() OVER ()) % 200) || ' adult dry food', 'brand ' || (1 + (row_number() OVER ()) % 200) || ' adult dry food' FROM pets p`);

  await sql(`INSERT INTO shops (name, city, lat, lng, status, brands) SELECT 'Shop ' || n, 'Athens', ${lat}, ${lng}, 'approved', ARRAY['Brand 1'] FROM generate_series(1, 400) n`);
  await sql(`INSERT INTO places (name, kind, lat, lng, pets_allowed) SELECT 'Place ' || n, 'cafe', ${lat}, ${lng}, 'inside' FROM generate_series(1, 800) n`);
  await sql(`INSERT INTO offers (shop_id, title, brand, brand_norm, discount, starts_on, ends_on, how, announced_at)
             SELECT s.id, 'Offer ' || g, 'Brand ' || (1 + (row_number() OVER ()) % 200), 'brand ' || (1 + (row_number() OVER ()) % 200), '-10%', CURRENT_DATE - 1, CURRENT_DATE + 10, 'in_shop', NOW()
             FROM shops s, generate_series(1, 3) g`);
  await sql(`INSERT INTO lost_reports (pet_id, token, last_seen_at, lat, lng, alerted_km)
             SELECT id, 'tok' || row_number() OVER (), NOW(), ${lat}, ${lng}, 25 FROM pets ORDER BY id LIMIT 300`);
  await sql(`INSERT INTO found_posts (user_id, lat, lng, description) SELECT id, round((${lat})::numeric, 2), round((${lng})::numeric, 2), 'Found' FROM users WHERE email LIKE 'u%' LIMIT 300`);
  await sql(`INSERT INTO push_outbox (user_id, kind, title_el, title_en, body_el, body_en, send_after, sent_at)
             SELECT id, 'offer', 't', 't', 'b', 'b', NOW() - interval '2 days', NOW() - interval '2 days' FROM users, generate_series(1, 3)`);

  // The person being measured: three pets with a long record, wishes, visits.
  for (let i = 0; i < 3; i++) {
    const made = await api().post('/api/pets').set(me.auth).send({ name: `Mine ${i}`, species: 'dog' });
    pet = made.body.id;
    await sql(`INSERT INTO timeline_entries (pet_id, type, entry_date, title, notes) SELECT $1, 'note', CURRENT_DATE - g, 'Entry ' || g, repeat('note ', 30) FROM generate_series(1, 300) g`, [pet]);
    await sql(`INSERT INTO reminders (pet_id, type, title, repeat_kind, next_due_on) SELECT $1, 'custom', 'Reminder ' || g, 'none', CURRENT_DATE + g FROM generate_series(1, 20) g`, [pet]);
    await sql(`INSERT INTO wish_items (pet_id, kind, text, norm) VALUES ($1, 'brand', 'Brand 7', 'brand 7'), ($1, 'product', 'Brand 9 adult', 'brand 9 adult')`, [pet]);
  }
  await sql(`INSERT INTO checkins (user_id, listing_type, listing_id, points) SELECT $1, 'place', id, 10 FROM places LIMIT 40`, [me.id]);
  await api().put('/api/users/me/help').set(me.auth).send({ enabled: true, lat: 37.98, lng: 23.73 });

  shop = (await api().post('/api/shops').set(keeper.auth).send({ name: 'Bench Shop', lat: 37.98, lng: 23.73 })).body.id;
  await api().put(`/api/admin/shops/${shop}/status`).set(admin).send({ status: 'approved' });
  await sql('ANALYZE');
  await resetRateLimits();
});

test('how long an owner waits', async () => {
  const { resetRateLimits } = await import('../src/middleware/rateLimit');
  const today = todayInAthens();
  const get = (path: string, as: Record<string, string> = me.auth) => () => api().get(path).set(as);

  await time('home: my pets', get('/api/pets'));
  await time('home: all my reminders', get('/api/reminders'));
  await time('a pet', get(`/api/pets/${pet}`));
  await time('a pet: timeline (300 entries)', get(`/api/pets/${pet}/timeline`));
  await time('a pet: weights', get(`/api/pets/${pet}/weights`));
  await time('a pet: wishes', get(`/api/pets/${pet}/wishes`));
  await time('offers for me', get('/api/offers'));
  await time('map (1,200 listings)', get('/api/map'));
  await time('my points', get('/api/users/me/points'));
  await time('lost pets near me', get('/api/lost/nearby'));
  await time('found pets near me', get('/api/found-posts?lat=37.98&lng=23.73'));
  await time('notification settings', get('/api/notification-settings'));
  await time('account export', get('/api/users/me/export'), 5);
  await time('shop: its offers with counts', get(`/api/shops/${shop}/offers`, keeper.auth));
  await time('shop: what owners ask for', get(`/api/shops/${shop}/demand`, keeper.auth));

  await resetRateLimits();
  let n = 0;
  await time('add a timeline entry', () => api().post(`/api/pets/${pet}/timeline`).set(me.auth).send({ type: 'note', entry_date: today, title: `Bench ${n++}` }));
  await time('add a reminder', () => api().post(`/api/pets/${pet}/reminders`).set(me.auth).send({ type: 'custom', title: `Bench ${n++}`, next_due_on: addDays(today, 3) }));
  await time('shop publishes an offer (matching owners are told)', () =>
    api().post(`/api/shops/${shop}/offers`).set(keeper.auth).send({ title: `Bench ${n++}`, brand: `Brand ${1 + (n % 200)}`, discount: '-10%', starts_on: today, ends_on: addDays(today, 5), how: 'in_shop' }), 8);
  await time('mark a pet missing (helpers nearby are alerted)', async () => {
    const res = await api().post(`/api/pets/${pet}/lost`).set(me.auth).send({ last_seen_at: new Date(Date.now() - 60_000).toISOString(), lat: 37.98, lng: 23.73 });
    await api().post(`/api/pets/${pet}/lost/found`).set(me.auth);
    await sql("DELETE FROM lost_reports WHERE pet_id = $1", [pet]);
    return res;
  }, 5);

  await time('timer: announce offers (nothing due)', () => announceOffers(testPool));
  await time('timer: widen lost-pet alerts (nothing due)', () => alertHelpers(testPool));
  await time('timer: dispatch notifications (100 due)', () => dispatchDue(testPool, async () => 'sent'), 5);

  const report = results.map((r) => `${String(r.median).padStart(6)} ms  (worst ${String(r.worst).padStart(5)})  ${r.kb.padStart(9)}  ${r.what}`).join('\n');
  // Kept next to the harness so two runs can be compared.
  fs.writeFileSync(path.join(__dirname, 'results.txt'), report + '\n');
});
