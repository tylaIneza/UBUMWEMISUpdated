/**
 * One-off: re-bills the rent charges of current tenancies so that each rent month runs from the
 * tenant's start date (15 Oct – 14 Nov, …) instead of by calendar month.
 *
 *   npm run rebill-cycles -w server            # dry run: lists what would change
 *   npm run rebill-cycles -w server -- --apply # makes the changes
 *
 * For each occupying contract, a charge is voided and billed again when its cycle is not billable,
 * when its cycle has not started yet and nothing is paid on it, or when its amount or due date
 * differs from the new rule. Money paid to a voided charge returns as credit and is applied again,
 * oldest month first. Contracts with a waived charge or a charge in a closed period are skipped.
 */
import { inTransaction, lockContract, prisma } from '../src/db.js';
import { isoDate, periodLabel } from '../src/lib/dates.js';
import { money } from '../src/lib/money.js';
import { applyCredit, cycleStart, dueDatesFor, generateChargesForContract, isBillablePeriod, rentForPeriod, voidCharge } from '../src/services/charges.js';
import { orgToday } from '../src/services/org.js';
import { isPeriodClosed } from '../src/services/periods.js';
import { OCCUPYING_STATUSES } from '../src/services/property.js';

const apply = process.argv.includes('--apply');

class DryRun extends Error {}

async function main() {
  const contracts = await prisma.contract.findMany({ where: { status: { in: [...OCCUPYING_STATUSES] } }, include: { tenant: { select: { fullName: true } } }, orderBy: { contractNumber: 'asc' } });
  console.log(`${apply ? 'APPLYING' : 'DRY RUN'}: ${contracts.length} current tenancies\n`);
  for (const { id, contractNumber, tenant } of contracts) {
    try {
      await inTransaction(async (tx) => {
        await lockContract(tx, id);
        const contract = await tx.contract.findUniqueOrThrow({ where: { id } });
        const today = await orgToday(contract.orgId, tx);
        const owing = async () => money((await tx.rentCharge.aggregate({ where: { contractId: id, status: { in: ['UNPAID', 'PARTIAL', 'OVERDUE'] } }, _sum: { balance: true } }))._sum.balance);
        const before = await owing();
        const charges = await tx.rentCharge.findMany({ where: { contractId: id, status: { not: 'VOID' } }, orderBy: { period: 'asc' } });
        const stale = [];
        for (const c of charges) {
          if (c.note?.startsWith('Opening balance')) continue;
          const notStarted = cycleStart(contract, c.period) > today && money(c.amountPaid).isZero();
          const { due } = await rentForPeriod(tx, contract, c.period);
          if (!isBillablePeriod(contract, c.period) || notStarted || !due.equals(money(c.amountDue)) || dueDatesFor(contract, c.period).dueDate.getTime() !== c.dueDate.getTime()) stale.push(c);
        }
        const label = `${contractNumber} ${tenant.fullName} (starts ${isoDate(contract.startDate)})`;
        if (!stale.length) {
          const created = await generateChargesForContract(tx, contract, today);
          if (!created.length) { console.log(`  ${label}: already correct`); throw new DryRun(); }
        }
        const blocked = stale.find((c) => money(c.amountWaived).greaterThan(0));
        if (blocked) { console.log(`  ${label}: SKIPPED — ${periodLabel(blocked.period)} has a waiver`); throw new DryRun(); }
        for (const c of stale) {
          if (await isPeriodClosed(tx, contract.orgId, c.period)) { console.log(`  ${label}: SKIPPED — ${periodLabel(c.period)} is in a closed period`); throw new DryRun(); }
          await voidCharge(tx, c, 'Voided: rent re-billed in monthly cycles from the tenant start date', today);
        }
        await generateChargesForContract(tx, contract, today);
        await applyCredit(tx, id, today);
        const after = await tx.rentCharge.findMany({ where: { contractId: id, status: { not: 'VOID' } }, orderBy: { period: 'asc' } });
        console.log(`  ${label}: outstanding ${before.toFixed(0)} → ${(await owing()).toFixed(0)}`);
        for (const c of after) console.log(`      ${isoDate(cycleStart(contract, c.period))}  due ${money(c.amountDue).toFixed(0).padStart(9)}  paid ${money(c.amountPaid).toFixed(0).padStart(9)}  ${c.status}`);
        if (!apply) throw new DryRun();
      });
    } catch (err) {
      if (!(err instanceof DryRun)) throw err;
    }
  }
  if (!apply) console.log('\nNothing was changed. Run again with --apply to make these changes.');
}

main().finally(() => prisma.$disconnect());
