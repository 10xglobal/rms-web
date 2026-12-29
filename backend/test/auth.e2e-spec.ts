import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Role, UserStatus } from '@prisma/client';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { PasswordService } from '../src/auth/password.service';
import { MailService } from '../src/notifications/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './utils/app';
import { resetTestData } from './utils/db';

const PASSWORD = 'test-only-password';

/** Pulls the rms_refresh cookie pair ("rms_refresh=value") out of a response. */
function refreshCookie(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = (raw ?? []).find((c) => c.startsWith('rms_refresh='));
  if (!cookie) throw new Error('No refresh cookie on the response');
  return cookie.split(';')[0];
}

/** Last link of the given path found in the mail outbox for an address. */
function linkToken(mail: MailService, to: string, path: string): string {
  const message = [...mail.sent()].reverse().find((m) => m.to === to && m.text.includes(path));
  const match = message ? new RegExp(`${path}\\?token=([A-Za-z0-9_-]+)`).exec(message.text) : null;
  if (!match) throw new Error(`No ${path} link sent to ${to}`);
  return match[1];
}

describe('auth, users and settings (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let mail: MailService;
  let http: TestAgent;

  async function makeUser(email: string, role: Role, status: UserStatus = 'ACTIVE'): Promise<string> {
    const passwordHash = await app.get(PasswordService).hash(PASSWORD);
    const user = await prisma.user.create({ data: { name: email.split('@')[0], email, role, status, passwordHash } });
    return user.id;
  }

  function login(email: string, password = PASSWORD, rememberMe = false) {
    return http.post('/api/v1/auth/login').send({ email, password, rememberMe });
  }

  async function tokenFor(email: string): Promise<string> {
    const res = await login(email).expect(200);
    return (res.body as { accessToken: string }).accessToken;
  }

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    mail = app.get(MailService);
    http = request(app.getHttpServer());
    await resetTestData(prisma);
    await prisma.billingSettings.create({ data: { id: 1 } });
    await prisma.reminderSchedule.create({ data: { id: 1 } });
    await makeUser('admin@rms.test', 'SUPER_ADMIN');
    await makeUser('accounts@rms.test', 'ACCOUNTANT');
    await makeUser('locked@rms.test', 'MANAGER');
    await makeUser('reset@rms.test', 'MANAGER');
    await makeUser('off@rms.test', 'MANAGER', 'DISABLED');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('login', () => {
    it('returns the user and an access token and sets the refresh cookie', async () => {
      const res = await login('Admin@RMS.test ', PASSWORD, true).expect(200);
      expect(res.body).toMatchObject({ user: { email: 'admin@rms.test', role: 'SUPER_ADMIN' }, expiresIn: 900 });
      expect(typeof res.body.accessToken).toBe('string');
      const cookie = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('rms_refresh='));
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/Path=\/api\/v1\/auth/);
      expect(cookie).toMatch(/SameSite=Lax/i);
      expect(cookie).toMatch(/Expires=/);
    });

    it('rejects a wrong password with INVALID_CREDENTIALS', async () => {
      const res = await login('admin@rms.test', 'wrong-password').expect(401);
      expect(res.body).toEqual({ statusCode: 401, code: 'INVALID_CREDENTIALS', message: 'Incorrect email or password.' });
    });

    it('treats an unknown email the same as a wrong password', async () => {
      const res = await login('nobody@rms.test').expect(401);
      expect(res.body.code).toBe('INVALID_CREDENTIALS');
    });

    it('rejects a disabled account after a correct password', async () => {
      const res = await login('off@rms.test').expect(403);
      expect(res.body.code).toBe('ACCOUNT_DISABLED');
    });

    it('validates the body with 422 and field errors', async () => {
      const res = await http.post('/api/v1/auth/login').send({ email: 'not-an-email' }).expect(422);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(Object.keys(res.body.errors)).toEqual(expect.arrayContaining(['email', 'password']));
    });

    it('locks the account for 15 minutes after 5 failed attempts', async () => {
      for (let i = 0; i < 5; i++) await login('locked@rms.test', 'wrong-password').expect(401);
      const res = await login('locked@rms.test').expect(429);
      expect(res.body.code).toBe('TOO_MANY_ATTEMPTS');
      const row = await prisma.user.findUniqueOrThrow({ where: { email: 'locked@rms.test' } });
      expect(row.lockedUntil!.getTime()).toBeGreaterThan(Date.now() + 14 * 60_000);
    });
  });

  describe('session', () => {
    it('requires a bearer token on protected routes', async () => {
      const res = await http.get('/api/v1/auth/me').expect(401);
      expect(res.body.code).toBe('UNAUTHENTICATED');
      await http.get('/api/v1/auth/me').set('Authorization', 'Bearer garbage').expect(401);
    });

    it('returns the signed in user from /auth/me', async () => {
      const token = await tokenFor('accounts@rms.test');
      const res = await http.get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`).expect(200);
      expect(res.body).toMatchObject({ email: 'accounts@rms.test', role: 'ACCOUNTANT', status: 'ACTIVE' });
      expect(res.body.passwordHash).toBeUndefined();
    });

    it('rotates the refresh token and revokes the family when an old one is reused', async () => {
      const first = refreshCookie(await login('accounts@rms.test').expect(200));

      const rotated = await http.post('/api/v1/auth/refresh').set('Cookie', first).expect(200);
      expect(typeof rotated.body.accessToken).toBe('string');
      const second = refreshCookie(rotated);
      expect(second).not.toEqual(first);

      // Replaying the first cookie looks like theft: it fails and kills the whole family.
      await http.post('/api/v1/auth/refresh').set('Cookie', first).expect(401);
      await http.post('/api/v1/auth/refresh').set('Cookie', second).expect(401);
    });

    it('logs out and the refresh cookie stops working', async () => {
      const res = await login('accounts@rms.test').expect(200);
      const cookie = refreshCookie(res);
      await http
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${res.body.accessToken}`)
        .set('Cookie', cookie)
        .expect(204);
      await http.post('/api/v1/auth/refresh').set('Cookie', cookie).expect(401);
    });

    it('refuses refresh without a cookie', async () => {
      await http.post('/api/v1/auth/refresh').expect(401);
    });
  });

  describe('passwords', () => {
    it('resets a password with a single use emailed token', async () => {
      await http.post('/api/v1/auth/forgot-password').send({ email: 'reset@rms.test' }).expect(204);
      const token = linkToken(mail, 'reset@rms.test', '/reset-password');

      await http.post('/api/v1/auth/reset-password').send({ token, password: 'short' }).expect(422);
      await http.post('/api/v1/auth/reset-password').send({ token, password: 'brand-new-pass' }).expect(204);
      const again = await http.post('/api/v1/auth/reset-password').send({ token, password: 'brand-new-pass' }).expect(410);
      expect(again.body.code).toBe('TOKEN_INVALID');

      await login('reset@rms.test').expect(401);
      await login('reset@rms.test', 'brand-new-pass').expect(200);
    });

    it('answers forgot-password with 204 for unknown emails too', async () => {
      await http.post('/api/v1/auth/forgot-password').send({ email: 'ghost@rms.test' }).expect(204);
    });

    it('changes the password only with the current one', async () => {
      const res = await login('reset@rms.test', 'brand-new-pass').expect(200);
      const auth = `Bearer ${res.body.accessToken as string}`;

      const wrong = await http
        .post('/api/v1/auth/change-password')
        .set('Authorization', auth)
        .send({ currentPassword: 'not-it', newPassword: 'third-pass-3' })
        .expect(422);
      expect(wrong.body.errors).toEqual({ currentPassword: ['Incorrect password'] });

      await http
        .post('/api/v1/auth/change-password')
        .set('Authorization', auth)
        .send({ currentPassword: 'brand-new-pass', newPassword: 'third-pass-3' })
        .expect(204);
      await login('reset@rms.test', 'third-pass-3').expect(200);
    });
  });

  describe('users and roles', () => {
    it('is limited to Super Admin', async () => {
      const token = await tokenFor('accounts@rms.test');
      const res = await http.get('/api/v1/users').set('Authorization', `Bearer ${token}`).expect(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('lists users with pagination', async () => {
      const token = await tokenFor('admin@rms.test');
      const res = await http.get('/api/v1/users?pageSize=2').set('Authorization', `Bearer ${token}`).expect(200);
      expect(res.body).toMatchObject({ page: 1, pageSize: 2, total: 5 });
      expect(res.body.items).toHaveLength(2);
    });

    it('invites a new user who then sets a password and signs in', async () => {
      const token = await tokenFor('admin@rms.test');
      const created = await http
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'New Staff', email: 'staff@rms.test', role: 'MAINTENANCE' })
        .expect(201);
      expect(created.body).toMatchObject({ email: 'staff@rms.test', role: 'MAINTENANCE', status: 'ACTIVE' });

      await http
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Dup', email: 'STAFF@rms.test', role: 'MAINTENANCE' })
        .expect(409);

      await login('staff@rms.test').expect(401);
      const invite = linkToken(mail, 'staff@rms.test', '/set-password');
      await http.post('/api/v1/auth/set-password').send({ token: invite, password: 'first-pass-1' }).expect(204);
      await login('staff@rms.test', 'first-pass-1').expect(200);
    });

    it('cuts off a disabled user straight away', async () => {
      const admin = await tokenFor('admin@rms.test');
      const staff = (await login('staff@rms.test', 'first-pass-1').expect(200)).body.accessToken as string;
      const { id } = await prisma.user.findUniqueOrThrow({ where: { email: 'staff@rms.test' } });

      await http.patch(`/api/v1/users/${id}`).set('Authorization', `Bearer ${admin}`).send({ status: 'DISABLED' }).expect(200);
      await http.get('/api/v1/auth/me').set('Authorization', `Bearer ${staff}`).expect(401);
    });

    it('stops an admin from disabling their own account', async () => {
      const admin = await tokenFor('admin@rms.test');
      const { id } = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@rms.test' } });
      await http.patch(`/api/v1/users/${id}`).set('Authorization', `Bearer ${admin}`).send({ status: 'DISABLED' }).expect(409);
    });
  });

  describe('settings', () => {
    it('lets the accountant read but not change billing settings', async () => {
      const token = await tokenFor('accounts@rms.test');
      const res = await http.get('/api/v1/settings/billing').set('Authorization', `Bearer ${token}`).expect(200);
      expect(res.body).toEqual({
        billingDay: expect.any(Number),
        penaltyRateBps: expect.any(Number),
        penaltyGraceDays: expect.any(Number),
        penaltyCapPct: expect.anything(),
        rentIncreaseBps: expect.any(Number),
      });
      await http.put('/api/v1/settings/billing').set('Authorization', `Bearer ${token}`).send(res.body).expect(403);
    });

    it('validates and saves billing settings with an audit entry', async () => {
      const token = await tokenFor('admin@rms.test');
      const body = { billingDay: 25, penaltyRateBps: 150, penaltyGraceDays: 5, penaltyCapPct: null, rentIncreaseBps: 1000 };

      const bad = await http
        .put('/api/v1/settings/billing')
        .set('Authorization', `Bearer ${token}`)
        .send({ ...body, billingDay: 31 })
        .expect(422);
      expect(bad.body.errors.billingDay).toEqual(['Billing day must be between 1 and 28']);

      const res = await http.put('/api/v1/settings/billing').set('Authorization', `Bearer ${token}`).send(body).expect(200);
      expect(res.body).toEqual(body);

      const audit = await http
        .get('/api/v1/audit-logs?entity=BillingSettings')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(audit.body.items[0]).toMatchObject({ action: 'UPDATE', entity: 'BillingSettings' });
    });

    it('saves the reminder schedule for a manager', async () => {
      await makeUser('manager@rms.test', 'MANAGER');
      const token = await tokenFor('manager@rms.test');
      const body = { daysBeforeDue: 3, onDueDate: true, overdueEveryDays: 7, expiry90: true, expiry60: false, expiry30: true };
      const res = await http.put('/api/v1/settings/reminders').set('Authorization', `Bearer ${token}`).send(body).expect(200);
      expect(res.body).toEqual(body);
    });
  });
});
