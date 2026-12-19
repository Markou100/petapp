import request from 'supertest';
import { createApp } from '../src/app';

test('health endpoint answers ok', async () => {
  const res = await request(createApp()).get('/health');
  expect(res.status).toBe(200);
  expect(res.body.status).toBe('ok');
});

test('unknown api route answers 404 as JSON', async () => {
  const res = await request(createApp()).get('/api/nope');
  expect(res.status).toBe(404);
  expect(res.body).toEqual({ error: 'Not found' });
});
