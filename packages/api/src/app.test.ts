import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { MAX_PROMPT_BATCH_SIZE, createApp } from './app.ts';
import { getCatalogs } from './catalog.ts';

describe('POST /prompts/random-bulk', () => {
  const app = createApp();
  const catalogs = getCatalogs();
  const [genre] = catalogs.genres;
  const [plotPoint] = catalogs.plotPoints;
  const [setting] = catalogs.settings;

  it('generates a batch of random prompts with the requested count', async () => {
    const response = await request(app).post('/prompts/random-bulk').send({ count: 3 });

    expect(response.status).toBe(200);
    expect(Array.isArray(response.body.prompts)).toBe(true);
    expect(response.body.prompts).toHaveLength(3);
    expect(response.body.meta.count).toBe(3);
    expect(response.body.meta.mode).toBe('random');
    for (const prompt of response.body.prompts) {
      expect(prompt).toHaveProperty('prompt');
      expect(prompt).toHaveProperty('seed');
      expect(prompt).toHaveProperty('genre');
      expect(prompt).toHaveProperty('plotPoint');
      expect(prompt).toHaveProperty('setting');
    }
  });

  it('rejects requests that reference missing catalog entries', async () => {
    const response = await request(app)
      .post('/prompts/random-bulk')
      .send({ genreIds: ['non-existent-genre'] });

    expect(response.status).toBe(404);
    expect(response.body).toHaveProperty('error');
    expect(response.body).toHaveProperty('details');
  });

  it('produces deterministic batches when a seed is provided', async () => {
    const payload = {
      count: 2,
      seed: 12345,
      genreIds: genre?.id ? [genre.id] : undefined,
      plotPointIds: plotPoint?.id ? [plotPoint.id] : undefined,
      settingIds: setting?.id ? [setting.id] : undefined,
    };

    const first = await request(app).post('/prompts/random-bulk').send(payload);
    const second = await request(app).post('/prompts/random-bulk').send(payload);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body.prompts).toEqual(second.body.prompts);
    expect(first.body.meta.seed).toBe(12345);
    expect(second.body.meta.seed).toBe(12345);
  });

  it('rejects requests that exceed the maximum allowed batch size', async () => {
    const response = await request(app)
      .post('/prompts/random-bulk')
      .send({ count: MAX_PROMPT_BATCH_SIZE + 1 });

    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty('error');
    expect(String(response.body.error)).toContain('maximum');
  });

  it('rejects requests when count is not an integer', async () => {
    const response = await request(app)
      .post('/prompts/random-bulk')
      .send({ count: 2.5 });

    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty('error');
    expect(String(response.body.error)).toContain('count');
  });

  it('rejects requests when seed is not an integer', async () => {
    const response = await request(app)
      .post('/prompts/random-bulk')
      .send({ seed: '123abc' });

    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty('error');
    expect(String(response.body.error)).toContain('seed');
  });
});

describe('POST /prompts/bulk', () => {
  const app = createApp();

  it('rejects requests when the computed batch size would exceed the maximum', async () => {
    const response = await request(app)
      .post('/prompts/bulk')
      .send({ count: MAX_PROMPT_BATCH_SIZE + 1 });

    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty('error');
    expect(String(response.body.error)).toContain('maximum');
  });

  it('rejects cartesian requests without an explicit count when the cartesian product exceeds the maximum', async () => {
    const response = await request(app)
      .post('/prompts/bulk')
      .send({ mode: 'cartesian' });

    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty('error');
    expect(String(response.body.error)).toContain('maximum');
  });

  it('rejects requests when count is provided as a non-integer string', async () => {
    const response = await request(app)
      .post('/prompts/bulk')
      .send({ count: '15items' });

    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty('error');
    expect(String(response.body.error)).toContain('count');
  });
});
