import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { recordVisit, visitorCounts, visitorKey } from '../src/services/visitors.js';
import { app, createWorld, loginAs, type World } from './helpers.js';

const TZ = 'Africa/Kigali';
let w: World;
beforeAll(async () => {
  w = await createWorld();
  await prisma.siteVisitor.deleteMany();
});

describe('website visitors', () => {
  it('counts one visitor per IP address however many times it returns', async () => {
    for (let i = 0; i < 5; i++) await recordVisit('41.186.1.10');
    await recordVisit('::ffff:41.186.1.10');
    await recordVisit('41.186.1.11');
    expect(await visitorCounts(TZ)).toEqual({ total: 2, today: 2, tenants: 0 });
    await recordVisit('41.186.1.11', true);
    await recordVisit('41.186.1.11');
    expect(await visitorCounts(TZ)).toEqual({ total: 2, today: 2, tenants: 1 });
    // The address itself is never stored.
    expect((await prisma.siteVisitor.findMany()).every((v) => /^[0-9a-f]{64}$/.test(v.ipHash))).toBe(true);
  });

  it('counts only visits of the current day as today', async () => {
    await prisma.siteVisitor.updateMany({ data: { lastSeenAt: new Date(Date.now() - 25 * 3_600_000) } });
    expect(await visitorCounts(TZ)).toMatchObject({ total: 2, today: 0 });
    await recordVisit('41.186.1.10');
    expect(await visitorCounts(TZ)).toMatchObject({ total: 2, today: 1 });
  });

  it('treats the changing half of an IPv6 address as the same visitor', () => {
    expect(visitorKey('2c0f:eb68:1:2:aaaa:bbbb:cccc:dddd')).toBe(visitorKey('2c0f:eb68:0001:2::1'));
    expect(visitorKey('2c0f:eb68:1:2::1')).not.toBe(visitorKey('2c0f:eb68:1:3::1'));
  });

  it('counts a visitor who opens the site without signing in, and shows the numbers on the dashboard', async () => {
    await prisma.siteVisitor.deleteMany();
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);
    const manager = await loginAs(w.emails.MANAGEMENT);
    expect((await manager.get('/dashboard')).body.visitors).toEqual({ total: 1, today: 1, tenants: 0 });
  });
});
