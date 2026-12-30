import { createHmac } from 'node:crypto';
import { isIPv6 } from 'node:net';
import { config } from '../config.js';
import { prisma } from '../db.js';
import { logger } from '../logger.js';

/**
 * The part of an address that stays the same for one visitor. An IPv6 device changes the second half of its address
 * by itself every day or so, so only the network half counts; IPv4 addresses are used whole.
 */
export function visitorKey(ip: string): string {
  const plain = ip.replace(/^::ffff:(?=\d+\.)/i, '');
  if (!isIPv6(plain)) return plain;
  const [head = '', tail] = plain.toLowerCase().split('%')[0]!.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':');
}

const hash = (ip: string) => createHmac('sha256', config.SESSION_SECRET).update(`visitor:${visitorKey(ip)}`).digest('hex');

/** Notes that an address opened the website. Counting must never get in the way of the page, so failures are only logged. */
export async function recordVisit(ip: string | undefined, checkedTenant = false): Promise<void> {
  if (!ip) return;
  const now = new Date();
  const check = checkedTenant ? now : null;
  try {
    await prisma.$executeRaw`
      INSERT INTO site_visitors (ipHash, firstSeenAt, lastSeenAt, tenantCheckAt) VALUES (${hash(ip)}, ${now}, ${now}, ${check})
      ON DUPLICATE KEY UPDATE lastSeenAt = ${now}, tenantCheckAt = COALESCE(${check}, tenantCheckAt)`;
  } catch (err) {
    logger.warn({ err }, 'visit could not be counted');
  }
}

/** Different addresses that ever opened the website, that opened it today, and that found a tenant's balance by TIN. */
export async function visitorCounts(timezone: string) {
  const now = new Date();
  const local = new Date(`${now.toLocaleString('sv-SE', { timeZone: timezone }).replace(' ', 'T')}Z`);
  const midnight = new Date(now.getTime() - (local.getTime() % 86_400_000));
  const [total, today, tenants] = await Promise.all([
    prisma.siteVisitor.count(),
    prisma.siteVisitor.count({ where: { lastSeenAt: { gte: midnight } } }),
    prisma.siteVisitor.count({ where: { tenantCheckAt: { not: null } } }),
  ]);
  return { total, today, tenants };
}
