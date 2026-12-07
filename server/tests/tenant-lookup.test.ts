import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { lookupByTin } from '../src/services/tenantLookup.js';
import { app, charges, createWorld, failure, lease, loginAs, makeBuilding, num, pay, tinNumber, type BuildingFixture, type World } from './helpers.js';

let w: World;
let b: BuildingFixture;

beforeAll(async () => {
  w = await createWorld();
  b = await makeBuilding(w, 'TL', 1, 3, 200000);
});

describe('tenant balance check by TIN (sign-in page, no account)', () => {
  it('shows the rooms, unpaid months, outstanding total and last payment', async () => {
    const room = b.floors[0]!.rooms[0]!;
    const { tenant, contract } = await lease(w, room.id, 2);
    const tin = tinNumber();
    await prisma.tenant.update({ where: { id: tenant.id }, data: { tin } });
    await pay(w, 'CASHIER', contract.id, room.rent + 50000);

    const [r] = await lookupByTin(`${tin.slice(0, 3)} ${tin.slice(3)}`, { ip: '127.0.0.1' });
    const open = (await charges(contract.id)).filter((c) => num(c.balance) > 0);
    expect(r!.tenant.fullName).toBe(tenant.fullName);
    expect(r!.rooms.map((x) => x.room)).toEqual([room.number]);
    expect(r!.unpaid).toHaveLength(open.length);
    expect(r!.unpaid[0]!.balance.toString()).toBe(open[0]!.balance.toString());
    expect(num(r!.outstanding)).toBe(open.reduce((a, c) => a + num(c.balance), 0));
    expect(num(r!.lastPayment!.amount)).toBe(room.rent + 50000);
    // Only the summary leaves the server: no contact details or identity numbers.
    expect(JSON.stringify(r)).not.toMatch(new RegExp(`${tenant.phone!.replace('+', '\\+')}|${tenant.idNumber}|"tin"`));
    expect(await prisma.auditLog.count({ where: { action: 'TENANT_SELF_LOOKUP', entityId: tenant.id } })).toBe(1);
  });

  it('answers clearly for a wrong or unknown TIN, without revealing anything', async () => {
    expect((await failure(lookupByTin('12345', {}))).code).toBe('TIN_INVALID');
    expect((await failure(lookupByTin('000000001', {}))).code).toBe('TIN_NOT_FOUND');
  });

  it('works without signing in', async () => {
    const res = await request(app).post('/api/v1/public/tenant-balance').send({ tin: '000000002' });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('TIN_NOT_FOUND');
  });
});

describe('EBM receipts (uploaded per month, downloaded with the TIN)', () => {
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

  it('lets staff attach a monthly EBM receipt that the tenant lists and downloads with their TIN only', async () => {
    const room = b.floors[0]!.rooms[1]!;
    const { tenant } = await lease(w, room.id, 1);
    const tin = tinNumber();
    await prisma.tenant.update({ where: { id: tenant.id }, data: { tin } });
    const staff = await loginAs(w.emails.MANAGEMENT!);
    const upload = (period: string | null, name: string, body: Buffer) => {
      const r = request(app).post('/api/v1/documents').set('Cookie', staff.cookie).set('X-CSRF-Token', staff.csrf)
        .field('entityType', 'Tenant').field('entityId', tenant.id).field('category', 'EBM_RECEIPT');
      return (period ? r.field('period', period) : r).attach('file', body, name);
    };
    expect((await upload('2026-11', 'ebm-nov.pdf', pdf)).status).toBe(201);
    expect((await upload('2026-12', 'ebm-dec.pdf', pdf)).status).toBe(201);
    // A month is required, and only a PDF or a photo is accepted.
    expect((await upload(null, 'ebm.pdf', pdf)).body.error.code).toBe('PERIOD_REQUIRED');
    expect((await upload('2026-12', 'ebm.docx', Buffer.from('PK\x03\x04 not an ebm'))).body.error.code).toBe('FILE_TYPE');
    expect((await upload('2026-10', 'ebm-oct.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]))).status).toBe(201);

    const [r] = await lookupByTin(tin, { ip: '127.0.0.1' });
    expect(r!.ebmReceipts.map((e) => [e.period, e.fileName, e.mimeType])).toEqual([['2026-12-01', 'ebm-dec.pdf', 'application/pdf'], ['2026-11-01', 'ebm-nov.pdf', 'application/pdf'], ['2026-10-01', 'ebm-oct.png', 'image/png']]);

    const ok = await request(app).post('/api/v1/public/tenant-ebm-receipt').send({ tin, id: r!.ebmReceipts[0]!.id }).buffer(true);
    expect(ok.status).toBe(200);
    expect(ok.headers['content-type']).toBe('application/pdf');
    expect(Buffer.from(ok.body).subarray(0, 5).toString()).toBe('%PDF-');
    expect(await prisma.auditLog.count({ where: { action: 'EBM_RECEIPT_DOWNLOADED', entityId: tenant.id } })).toBe(1);

    // A receipt saved under the wrong month can be moved to the right one.
    const moved = await request(app).patch(`/api/v1/documents/${r!.ebmReceipts[0]!.id}/period`).set('Cookie', staff.cookie).set('X-CSRF-Token', staff.csrf).send({ period: '2026-09' });
    expect(moved.status).toBe(200);
    const [again] = await lookupByTin(tin, { ip: '127.0.0.1' });
    expect(again!.ebmReceipts.map((e) => e.period)).toEqual(['2026-11-01', '2026-10-01', '2026-09-01']);
    expect(await prisma.auditLog.count({ where: { action: 'EBM_RECEIPT_MONTH_CHANGED', entityId: tenant.id } })).toBe(1);

    // Another TIN cannot fetch this tenant's receipt.
    const wrong = await request(app).post('/api/v1/public/tenant-ebm-receipt').send({ tin: '000000003', id: r!.ebmReceipts[0]!.id });
    expect(wrong.status).toBe(404);
  });
});
