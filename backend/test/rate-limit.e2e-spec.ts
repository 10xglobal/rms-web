import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';

/**
 * Per IP rate limits (slice 9). The app is booted with tiny limits, so the config module is loaded
 * after the environment is set, and the environment is restored for the suites that follow.
 */
describe('rate limits (e2e)', () => {
  let app: NestExpressApplication;
  let http: TestAgent;
  const saved = { api: process.env.API_RATE_LIMIT_PER_MINUTE, auth: process.env.AUTH_RATE_LIMIT_PER_MINUTE };

  beforeAll(async () => {
    process.env.API_RATE_LIMIT_PER_MINUTE = '5';
    process.env.AUTH_RATE_LIMIT_PER_MINUTE = '3';
    const { createTestApp } = await import('./utils/app');
    app = await createTestApp();
    http = request(app.getHttpServer());
  }, 60_000);

  afterAll(async () => {
    process.env.API_RATE_LIMIT_PER_MINUTE = saved.api;
    process.env.AUTH_RATE_LIMIT_PER_MINUTE = saved.auth;
    await app.close();
  });

  it('limits the public auth endpoints per route, without using the API budget', async () => {
    const login = () => http.post('/api/v1/auth/login').send({ email: 'nobody@rms.test', password: 'wrong-password' });
    for (let i = 0; i < 3; i++) await login().expect(401);
    const res = await login().expect(429);
    expect(res.body).toMatchObject({ statusCode: 429, code: 'TOO_MANY_ATTEMPTS' });
    // forgot-password has its own counter.
    await http.post('/api/v1/auth/forgot-password').send({ email: 'nobody@rms.test' }).expect(204);
  });

  it('limits every other route together, before authentication, and never the health check', async () => {
    const paths = ['/api/v1/units', '/api/v1/invoices', '/api/v1/tenants', '/api/v1/leases', '/api/v1/reports/arrears'];
    for (const path of paths) await http.get(path).expect(401);
    const res = await http.get('/api/v1/expenses').expect(429);
    expect(res.body.code).toBe('TOO_MANY_ATTEMPTS');
    for (let i = 0; i < 3; i++) await http.get('/api/v1/health').expect((r) => expect([200, 503]).toContain(r.status));
  });
});
