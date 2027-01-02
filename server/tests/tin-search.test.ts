import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { createWorld, lease, loginAs, makeBuilding, pay, type Session, type World } from './helpers.js';

const TIN = '108234567';
let w: World;
let s: Session;
let tenantId: string;
let other: string;

beforeAll(async () => {
  w = await createWorld();
  const rooms = (await makeBuilding(w, 'TS', 1, 2)).floors[0]!.rooms;
  const a = await lease(w, rooms[0]!.id);
  const z = await lease(w, rooms[1]!.id);
  tenantId = a.tenant.id;
  other = z.tenant.id;
  await prisma.tenant.update({ where: { id: tenantId }, data: { tin: TIN } });
  await prisma.tenant.update({ where: { id: other }, data: { tin: '999222111' } });
  await pay(w, 'CASHIER', a.contract.id, 1000);
  await pay(w, 'CASHIER', z.contract.id, 1000);
  s = await loginAs(w.emails.MANAGEMENT);
});

const list = async (path: string, q: string) => {
  const res = await s.get(`${path}?q=${encodeURIComponent(q)}`);
  expect(res.status, `${path} ${q}`).toBe(200);
  return res.body.items as any[];
};

describe('finding a tenant by TIN', () => {
  it('works in the top search and on the tenant list: whole, in part, or typed with spaces or dashes', async () => {
    for (const q of [TIN, '108 234 567', '108-234-567', '10823']) {
      const hits = (await list('/search', q)).filter((h) => h.type === 'tenant');
      expect(hits.map((h) => h.id), q).toEqual([tenantId]);
      expect(hits[0].context).toContain(`TIN ${TIN}`);
      expect((await list('/tenants', q)).map((t) => t.id), q).toEqual([tenantId]);
    }
  });

  it('works on the contract, payment and invoice lists', async () => {
    for (const path of ['/contracts', '/payments']) expect((await list(path, TIN)).map((i) => i.tenant.fullName), path).toEqual([(await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } })).fullName]);
    await list('/invoices', TIN);
  });

  it('does not mix a short room number with TINs, and finds nobody for an unknown TIN', async () => {
    expect(await list('/contracts', '222')).toEqual([]);
    expect(await list('/tenants', '555666777')).toEqual([]);
    expect((await list('/tenants', (await prisma.tenant.findUniqueOrThrow({ where: { id: other } })).fullName)).map((t) => t.id)).toContain(other);
  });
});
