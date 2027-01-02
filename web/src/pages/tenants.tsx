import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, ApiError, newSubmissionKey } from '../api';
import { useAuth, useMeta } from '../auth';
import { CONTRACT_LENGTHS, date, dateTime, endAfterMonths, label, money, monthRange, parsePhone, phone, smsLink, tenancyPeriod } from '../format';
import { DocumentsPanel, EbmReceiptsPanel, ImportPanel, LedgerTable, PaymentsTable, TimelinePanel, useAction, useApi } from '../shared';
import { Alert, AutoForm, Badge, Button, Card, Confirm, DL, Empty, enumOpts, ErrorBox, Field, Loading, Modal, opts, PageHead, Pager, Select, Stat, Table, Tabs, TextInput, useDebounced, useToast, type FieldDef } from '../ui';

// Only the name is required; the other details are printed on the contract (as blank lines when missing).
const TENANT_FIELDS: FieldDef[] = [
  { name: 'fullName', label: 'Full name', required: true }, { name: 'phone', label: 'Phone number', type: 'tel', placeholder: '078 812 3456', hint: 'Rwandan number (078…, 079…, 072…, 073…), or + and country code for other countries.' },
  { name: 'idType', label: 'ID type', type: 'select', options: enumOpts(['NATIONAL_ID', 'PASSPORT', 'OTHER']) }, { name: 'idNumber', label: 'ID / passport number' },
  { name: 'email', label: 'E-mail', type: 'email' }, { name: 'businessName', label: 'Business / company name' },
  { name: 'tin', label: 'TIN number', hint: '9 digits, from the RDB certificate. One TIN can belong to only one tenant.' },
  { name: 'district', label: 'District (Akarere)' }, { name: 'sector', label: 'Sector (Umurenge)' }, { name: 'cell', label: 'Cell (Akagari)' }, { name: 'village', label: 'Village (Umudugudu)' },
  { name: 'address', label: 'Address', full: true }, { name: 'emergencyContactName', label: 'Emergency contact name' }, { name: 'emergencyContactPhone', label: 'Emergency contact phone', type: 'tel', placeholder: '078 812 3456' },
  { name: 'notes', label: 'Notes', type: 'textarea' },
];

export function Tenants() {
  const { can, buildingId } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const status = params.get('status') ?? '';
  const withArrears = params.get('withArrears') === 'true';
  const q = useDebounced(search);
  const list = useApi('/tenants', { q, status, buildingId, withArrears: withArrears || undefined, page, pageSize: 25 });
  const [importing, setImporting] = useState(false);
  const [wiping, setWiping] = useState(false);
  const wipe = useAction((confirm: string) => api.post('/tenants/delete-all', { confirm }), 'All tenants deleted.');
  useEffect(() => setPage(1), [q, status, buildingId, withArrears]);
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }); };
  return (
    <div className="stack">
      <PageHead title="Tenants" sub="Current and former tenants.">
        {can('import.data') && <Button onClick={() => setImporting(true)}>Import from Excel</Button>}
        {can('data.delete') && <Button variant="danger" onClick={() => setWiping(true)}>Delete all tenants</Button>}
        {can('tenant.manage') && <Link to="/tenants/new" className="btn primary">Add tenant</Link>}
      </PageHead>
      <ErrorBox error={list.error} />
      <Card pad={false}>
        <div className="filters no-print">
          <TextInput wide label="Search" value={search} onChange={setSearch} placeholder="Name, TIN, phone, ID number, business" />
          <Select label="Status" value={status} onChange={(v) => set('status', v)} all="All statuses" options={enumOpts(['ACTIVE', 'INACTIVE', 'FORMER', 'BLACKLISTED', ...(can('tenant.archive') ? ['ARCHIVED'] : [])])} />
          <Select label="Balance" value={withArrears ? 'true' : ''} onChange={(v) => set('withArrears', v)} all="Any" options={[{ value: 'true', label: 'Owing rent' }]} />
        </div>
        <Table rows={list.data?.items} onRow={(t: any) => navigate(`/tenants/${t.id}`)} empty={<Empty title="No tenants found" />} columns={[
          { header: 'Tenant', cell: (t: any) => <><span className="strong">{t.fullName}</span><div className="muted small">{t.businessName ?? ''}</div></> },
          { header: 'Phone', cell: (t: any) => <span className="nowrap">{phone(t.phone)}</span> }, { header: 'ID number', cell: (t: any) => <>{t.idNumber}{t.tin && <div className="muted small">TIN {t.tin}</div>}</>, hideSm: true },
          { header: 'Room', cell: (t: any) => t.currentContracts.length ? t.currentContracts.map((c: any) => `${c.room.number} · ${c.building.name}`).join('; ') : <span className="muted">—</span> },
          { header: 'Monthly rent', num: true, hideSm: true, cell: (t: any) => t.currentContracts.length ? money(t.currentContracts.reduce((a: number, c: any) => a + Number(c.monthlyRent), 0)) : '—' },
          { header: 'Outstanding', num: true, cell: (t: any) => Number(t.outstanding) > 0 ? <span className="strong">{money(t.outstanding)}</span> : <span className="muted">0</span> },
          { header: 'Status', cell: (t: any) => <Badge status={t.status} /> },
        ]} />
        <Pager data={list.data} onPage={setPage} />
      </Card>
      {importing && <Modal wide title="Import tenants" onClose={() => setImporting(false)}><ImportPanel scope="tenants" /></Modal>}
      {wiping && (
        <Confirm title="Delete ALL tenants?" danger confirmLabel="Delete all tenants permanently" reason="Type the word DELETE to confirm" onClose={() => setWiping(false)} onConfirm={(text) => wipe.mutateAsync(text)}>
          This permanently deletes every tenant{list.data?.total ? ` (${list.data.total} in the current list, plus any hidden by filters)` : ''} together with ALL their contracts, rent charges, payments, receipts, invoices, deposits and messages. Occupied rooms become vacant. Buildings, rooms and expenses are kept. This cannot be undone.
        </Confirm>
      )}
    </div>
  );
}

type TenantTab = 'overview' | 'payments' | 'ledger' | 'contract' | 'documents' | 'ebm' | 'communication' | 'history';

function Communication({ tenant }: { tenant: any }) {
  const { can } = useAuth();
  const meta = useMeta();
  const toast = useToast();
  const log = useApi(`/tenants/${tenant.id}/messages`);
  const [draft, setDraft] = useState<any>(null);
  const [error, setError] = useState<unknown>(null);
  const create = useAction((v: any) => api.post('/messages', { tenantId: tenant.id, ...v }));
  const channels = meta.data?.channels ?? {};
  const generate = async (template: string, channel = 'COPY') => {
    setError(null);
    try { setDraft(await create.mutateAsync({ template, channel })); } catch (e) { setError(e); }
  };
  return (
    <div className="card-body stack">
      {can('message.create') && (
        <div className="row">
          <Button onClick={() => generate('PAYMENT_REMINDER')}>Generate payment reminder</Button>
          <Button disabled={!channels.SMS?.available} title={channels.SMS?.available ? '' : channels.SMS?.note} onClick={() => generate('PAYMENT_REMINDER', 'SMS')}>Send reminder by SMS</Button>
          <Button onClick={() => generate('CONTRACT_EXPIRY')}>Generate contract-expiry notice</Button>
          <Button disabled={!channels.EMAIL?.available || !tenant.email} title={!channels.EMAIL?.available ? channels.EMAIL?.note : !tenant.email ? 'This tenant has no e-mail address.' : ''} onClick={() => generate('PAYMENT_REMINDER', 'EMAIL')}>E-mail reminder</Button>
        </div>
      )}
      <p className="muted small">Messages are written from the tenant’s live balance. {channels.SMS?.available ? 'SMS is sent through your SMS provider.' : 'No SMS provider is connected: use “Open in SMS app” or copy the text and send it from your phone.'} {channels.EMAIL?.available ? 'E-mail is sent through the configured mail server.' : 'E-mail delivery is not configured on this server.'}</p>
      <ErrorBox error={error} />
      {draft && (
        <div className="alert blue">
          <div className="grow stack tight">
            <strong>{draft.status === 'SENT' ? `Sent to ${draft.email && draft.channel !== 'SMS' ? draft.email : phone(draft.phone)}` : draft.status === 'FAILED' ? `Could not be sent: ${draft.error}` : 'Message ready to copy or open in your SMS app'}</strong>
            <div>{draft.body}</div>
            <div className="row">
              <Button size="sm" onClick={async () => { await navigator.clipboard.writeText(draft.body); toast('Message copied.'); }}>Copy message</Button>
              {draft.status === 'GENERATED' && draft.phone && <a className="btn sm" href={smsLink(draft.phone, draft.body)}>Open in SMS app</a>}
              <span className="small">To: {phone(draft.phone)}</span>
            </div>
          </div>
        </div>
      )}
      <Table rows={log.data?.items} empty={<Empty title="No messages yet" />} columns={[
        { header: 'When', cell: (m: any) => dateTime(m.createdAt) }, { header: 'Type', cell: (m: any) => label(m.template) }, { header: 'Channel', cell: (m: any) => label(m.channel) },
        { header: 'Status', cell: (m: any) => <Badge status={m.status} text={m.status === 'GENERATED' ? 'Generated (not sent by system)' : undefined} /> },
        { header: 'Message', cell: (m: any) => <span className="small">{m.body}</span>, hideSm: true }, { header: 'By', cell: (m: any) => m.createdBy.fullName, hideSm: true },
      ]} />
    </div>
  );
}

export function TenantDetail() {
  const { id = '' } = useParams();
  const { can, me } = useAuth();
  const navigate = useNavigate();
  const q = useApi(`/tenants/${id}`);
  const [tab, setTab] = useState<TenantTab>('overview');
  const [dialog, setDialog] = useState<'' | 'edit' | 'room' | 'blacklist' | 'unblacklist' | 'delete' | 'archive' | 'restore'>('');
  const archive = useAction((v: any) => api.post(`/tenants/${id}/archive`, v), 'Tenant archived.');
  const restore = useAction(() => api.post(`/tenants/${id}/restore`, {}), 'Tenant restored as a former tenant.');
  const save = useAction((v: any) => api.patch(`/tenants/${id}`, v), 'Tenant updated.');
  const assignRoom = useAction((v: any) => api.post('/contracts', { ...v, tenantId: id, endDate: v.startDate, activate: true, withLease: false }), 'Room assigned. Rent is now billed and payments can be recorded.');
  const rooms = useApi('/rooms/map', undefined, dialog === 'room');
  const status = useAction((v: any) => api.post(`/tenants/${id}/status`, v), 'Tenant status changed.');
  const del = useAction(() => api.del(`/tenants/${id}`), 'Tenant deleted.');
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Loading />;
  const t = q.data;
  const current = t.currentContracts[0];
  const noContract = t.currentContracts.find((c: any) => !c.leaseStart);
  const archived = t.status === 'ARCHIVED';
  const payable = t.contracts.filter((c: any) => c.status !== 'DRAFT' && (c.billable || Number(c.outstanding) > 0));
  return (
    <div className="stack">
      <PageHead title={<>{t.fullName} <Badge status={t.status} /></>} sub={[t.businessName, t.phone && phone(t.phone), t.idNumber && `ID ${t.idNumber}`].filter(Boolean).join(' · ') || undefined}>
        {can('tenant.archive') && (archived ? <Button variant="primary" onClick={() => setDialog('restore')}>Restore tenant</Button> : <Button onClick={() => setDialog('archive')}>Archive tenant</Button>)}
        {!archived && can('payment.create') && payable.length > 0 && <Link className="btn primary" to={`/payments/new?contractId=${(payable.find((c: any) => Number(c.outstanding) > 0) ?? payable[0]).id}`}>Record payment</Link>}
        {!archived && can('contract.manage') && noContract && t.currentContracts.filter((c: any) => !c.leaseStart).length === 1 && <Link className="btn" to={`/contracts/${noContract.id}?give=1`} title={`Give a contract for room ${noContract.room.number}`}>Give contract</Link>}
        {!archived && can('contract.manage') && t.status !== 'BLACKLISTED' && <Button onClick={() => setDialog('room')} title="Rent one more room to this tenant, with the same TIN and details">{t.currentContracts.length ? 'Assign another room' : 'Assign room'}</Button>}
        {!archived && can('contract.manage') && t.status !== 'BLACKLISTED' && <Link className="btn" to={`/contracts/new?tenantId=${t.id}`} title={t.currentContracts.length ? 'A contract for one more room, for this same tenant' : undefined}>{t.currentContracts.length ? 'New contract for another room' : 'New contract'}</Link>}
        {can('tenant.manage') && <Button onClick={() => setDialog('edit')}>Edit</Button>}
        {can('data.delete') && <Button variant="ghost" onClick={() => setDialog('delete')}>Delete</Button>}
        {!archived && can('tenant.blacklist') && (t.status === 'BLACKLISTED' ? <Button onClick={() => setDialog('unblacklist')}>Remove from blacklist</Button> : <Button onClick={() => setDialog('blacklist')}>Blacklist</Button>)}
      </PageHead>
      {t.phoneProblem && <Alert tone="amber"><strong>This tenant’s phone number ({t.phone}) is not valid:</strong> {t.phoneProblem} Reminders cannot reach them by SMS. {can('tenant.manage') && 'Press Edit to correct it.'}</Alert>}
      {t.idNumberProblem && <Alert tone="amber"><strong>This tenant’s ID number ({t.idNumber}) is not valid:</strong> {t.idNumberProblem} {can('tenant.manage') && 'Press Edit to correct it.'}</Alert>}
      {archived && <Alert tone="blue"><strong>Archived{t.archivedAt ? ` on ${date(t.archivedAt)}` : ''}</strong>{t.statusReason ? `: ${t.statusReason}` : ''}. This tenant is hidden from tenant, payment and contract lists, search and reminders. The payments they made still count in all totals and reports. Press “Restore tenant” to bring them back as a former tenant.</Alert>}
      {t.status === 'BLACKLISTED' && <Alert>Blacklisted{t.statusReason ? `: ${t.statusReason}` : ''}. This tenant cannot be given a new contract.</Alert>}

      <div className="grid c4">
        <Stat k="Outstanding balance" v={<span style={{ color: Number(t.financial.outstanding) > 0 ? 'var(--red)' : undefined }}>{money(t.financial.outstanding)}</span>} s={`Overdue ${money(t.financial.overdue)}`} />
        <Stat k="Monthly rent" v={money(t.financial.monthlyRent)} s={!current ? 'No room at the moment' : current.leaseStart ? `Contract ends ${date(current.endDate)}` : `Room ${current.room.number} · no contract yet`} />
        <Stat k="Total paid to date" v={money(t.financial.totalPaid)} s={t.financial.lastPayment ? `Last payment ${date(t.financial.lastPayment.paidAt)} · ${money(t.financial.lastPayment.amount)}` : 'No payments yet'} />
        <Stat k="Advance credit" v={money(t.financial.credit)} s="Paid but not yet applied to a month" />
      </div>

      <Card pad={false}>
        <Tabs value={tab} onChange={setTab} tabs={[['overview', 'Overview'], ['payments', 'Payments'], ['ledger', 'Rent Ledger'], ['contract', 'Contract'], ['documents', 'Documents'], ['ebm', 'EBM receipts'], ['communication', 'Communication'], ['history', 'History']]} />
        {tab === 'overview' && (
          <div className="card-body grid c2">
            <div className="stack">
              <h3>Tenant profile</h3>
              <DL items={[['Full name', t.fullName], ['Phone', phone(t.phone)], [label(t.idType), t.idNumber || '—'], ['E-mail', t.email || '—'], ['Business', t.businessName || '—'], ['TIN', t.tin || '—'], ['Lives in', [t.village && `Umudugudu ${t.village}`, t.cell && `Akagari ${t.cell}`, t.sector && `Umurenge ${t.sector}`, t.district && `Akarere ${t.district}`].filter(Boolean).join(', ') || '—'], ['Address', t.address || '—'], ['Emergency contact', t.emergencyContactName ? `${t.emergencyContactName} · ${phone(t.emergencyContactPhone)}` : '—'], ['Notes', t.notes || '—'], ['Registered', date(t.createdAt)]]} />
            </div>
            <div className="stack">
              <h3>Current occupancy</h3>
              {t.currentContracts.length === 0 ? <Empty title="No current room">This tenant does not rent a room at the moment.</Empty> : t.currentContracts.map((c: any) => (
                <DL key={c.id} items={[
                  ['Building', c.building.name], ['Floor', c.floor.name], ['Room', <Link to={`/rooms/${c.room.id}`}>{c.room.number}</Link>], ['Monthly rent', money(c.monthlyRent)],
                  ['Contract', <><Link to={`/contracts/${c.id}`}>{c.contractNumber}</Link> <Badge status={c.status} />{!c.leaseStart && <> <Badge status="PENDING" text="No contract" /></>}</>], ['Period', tenancyPeriod(c)],
                  ...(t.currentContracts.length > 1 || !c.leaseStart ? [['', !c.leaseStart && !archived && can('contract.manage')
                    ? <Link className="btn sm primary" to={`/contracts/${c.id}?give=1`}>Give contract for room {c.room.number}</Link>
                    : <Link className="btn sm" to={`/contracts/${c.id}`}>Open contract for room {c.room.number}</Link>] as [string, ReactNode]] : []),
                ]} />
              ))}
            </div>
          </div>
        )}
        {tab === 'payments' && (can('payment.view') ? <PaymentsTable params={{ tenantId: id }} showTenant={false} /> : <Empty title="You do not have access to payments" />)}
        {tab === 'ledger' && (can('rent.view') ? <LedgerTable params={{ tenantId: id }} /> : <Empty title="You do not have access to the rent ledger" />)}
        {tab === 'contract' && (
          <Table rows={t.contracts} onRow={(c: any) => navigate(`/contracts/${c.id}`)} empty={<Empty title="No contracts" />} columns={[
            { header: 'Contract', cell: (c: any) => c.contractNumber }, { header: 'Room', cell: (c: any) => `${c.room.number} · ${c.building.name}` },
            { header: 'Period', cell: (c: any) => tenancyPeriod(c) }, { header: 'Rent', num: true, cell: (c: any) => money(c.monthlyRent) },
            { header: 'Outstanding', num: true, cell: (c: any) => money(c.outstanding) }, { header: 'Status', cell: (c: any) => <Badge status={c.cancelledAt ? 'CANCELLED' : c.status} /> },
          ]} />
        )}
        {tab === 'documents' && <div className="card-body"><DocumentsPanel entityType="Tenant" entityId={id} defaultCategory="ID_DOCUMENT" /></div>}
        {tab === 'ebm' && <div className="card-body"><EbmReceiptsPanel tenantId={id} today={me!.organization.today} /></div>}
        {tab === 'communication' && <Communication tenant={t} />}
        {tab === 'history' && <div className="card-body"><TimelinePanel entityType="Tenant" entityId={id} /></div>}
      </Card>

      {dialog === 'edit' && (
        <Modal title="Edit tenant" wide onClose={() => setDialog('')}>
          <AutoForm fields={TENANT_FIELDS} initial={Object.fromEntries(TENANT_FIELDS.map((f) => [f.name, t[f.name] ?? '']))} onCancel={() => setDialog('')} onSubmit={async (v) => { await save.mutateAsync(v); setDialog(''); }} />
        </Modal>
      )}
      {dialog === 'archive' && (
        <Confirm title={`Archive ${t.fullName}?`} danger confirmLabel="Archive tenant" reason="Reason (kept on record)" onClose={() => setDialog('')} onConfirm={(reason) => archive.mutateAsync({ reason })}>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {t.currentContracts.length > 0 && <li>Their tenancy ends today: {t.currentContracts.map((c: any) => `room ${c.room.number}`).join(', ')} becomes free and no more rent is billed.</li>}
            {Number(t.financial.outstanding) > 0 ? <li>The rent they still owe, <strong>{money(t.financial.outstanding)}</strong>, is cancelled (waived).</li> : <li>They owe no rent.</li>}
            <li>They disappear from tenant, payment and contract lists, search and reminders. Only people allowed to archive tenants can still open them.</li>
            <li>The <strong>{money(t.financial.totalPaid)}</strong> they paid stays in the books and keeps counting in totals and reports.</li>
            <li>A security deposit, if any, is not refunded automatically. Refund it from their contract page.</li>
          </ul>
        </Confirm>
      )}
      {dialog === 'restore' && <Confirm title={`Restore ${t.fullName}?`} confirmLabel="Restore tenant" onClose={() => setDialog('')} onConfirm={() => restore.mutateAsync(undefined as never)}>{t.fullName} will appear in the lists again as a former tenant. Their ended tenancy and the rent that was waived stay as they are; to rent a room to them again, create a new contract.</Confirm>}
      {dialog === 'room' && (
        <Modal title={t.currentContracts.length ? `Assign another room to ${t.fullName}` : `Assign a room to ${t.fullName}`} onClose={() => setDialog('')}>
          {!rooms.data ? <Loading /> : (
            <AutoForm submitLabel="Assign room" onCancel={() => setDialog('')} initial={{ startDate: me!.organization.today }} fields={[
              { name: 'roomId', label: 'Room', type: 'select', searchable: true, required: true, options: vacantRoomOptions(rooms.data), placeholder: 'Choose a vacant room…', hint: 'Search by building, floor, room number or rent.' },
              { name: 'startDate', label: 'Moved in on', type: 'date', required: true, hint: 'Rent is counted from this day.' },
            ]} onSubmit={async (v) => { await assignRoom.mutateAsync(v); setDialog(''); }}>
              {t.currentContracts.length > 0 && <p className="small">{t.fullName} keeps {t.currentContracts.map((c: any) => `room ${c.room.number}`).join(', ')}. The new room is added to the same tenant (same TIN and details) and billed separately.</p>}
              <p className="muted small">No contract is made. {t.fullName} rents the room, rent is billed every month and you can record payments. You can give a contract later, whenever you decide.</p>
            </AutoForm>
          )}
        </Modal>
      )}
      {dialog === 'delete' && (
        <Confirm title={`Delete ${t.fullName}?`} danger confirmLabel="Delete permanently" onClose={() => setDialog('')} onConfirm={async () => { await del.mutateAsync(undefined as never); navigate('/tenants'); }}>
          {t.contracts.some((c: any) => c.status !== 'DRAFT') ? `${t.fullName} has contracts, so their rent and payment records must be kept and they cannot be deleted — you will be shown the details. If they have left, terminate the contract and they will be listed as Former.` : `${t.fullName} has no contracts or payments and will be removed permanently, with their documents.`}
        </Confirm>
      )}
      {dialog === 'blacklist' && <Confirm title={`Blacklist ${t.fullName}?`} confirmLabel="Blacklist tenant" danger reason="Reason (kept on record)" onClose={() => setDialog('')} onConfirm={(reason) => status.mutateAsync({ status: 'BLACKLISTED', reason })}>A blacklisted tenant cannot be given a new contract or have one renewed. This action is recorded in the audit log.</Confirm>}
      {dialog === 'unblacklist' && <Confirm title="Remove from blacklist?" confirmLabel="Remove from blacklist" reason="Reason" onClose={() => setDialog('')} onConfirm={(reason) => status.mutateAsync({ status: t.currentContracts.length ? 'BLACKLISTED' : 'FORMER', reason })}>{t.fullName} will be able to receive contracts again.</Confirm>}
    </div>
  );
}

/** Vacant rooms of the room map as select options: "Building · Floor · Room 12 — 150,000 RWF". */
function vacantRoomOptions(map: any): Array<{ value: string; label: string }> {
  return (map?.buildings ?? []).flatMap((b: any) => b.floors.flatMap((f: any) => f.rooms.filter((r: any) => r.status === 'VACANT')
    .map((r: any) => ({ value: r.id, label: `${b.name} · ${f.name} · Room ${r.number} — ${money(r.monthlyRent)}` }))));
}

/**
 * Registers a tenant with as little as a name, and optionally the room they rent. No contract is made:
 * rent is billed and payments are recorded as usual, and a contract can be given later from the tenancy page.
 */
export function RegisterTenant() {
  const { can, me } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const canAssign = can('contract.manage');
  const rooms = useApi('/rooms/map', undefined, canAssign);
  // The ID or TIN typed belongs to a tenant already registered: offer to give them the room instead of a second record.
  const [dup, setDup] = useState<{ tenantId: string; fullName: string; roomId: string; startDate: string; what: string } | null>(null);
  const [giving, setGiving] = useState(false);
  if (canAssign && !rooms.data) return rooms.error ? <ErrorBox error={rooms.error} /> : <Loading />;
  const roomLabel = (roomId: string) => vacantRoomOptions(rooms.data).find((o) => o.value === roomId)?.label ?? 'the room';
  const giveToExisting = async () => {
    if (!dup) return;
    setGiving(true);
    try {
      await api.post('/contracts', { tenantId: dup.tenantId, roomId: dup.roomId, startDate: dup.startDate, endDate: dup.startDate, activate: true, withLease: false });
      await qc.invalidateQueries();
      toast(`${dup.fullName} now also rents ${roomLabel(dup.roomId)}.`);
      navigate(`/tenants/${dup.tenantId}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'The room could not be assigned.', 'error');
    } finally {
      setGiving(false);
    }
  };
  return (
    <div className="stack">
      <PageHead title="Add tenant" sub="Only the name is required. The other details can be added now or later.">
        {canAssign && <Link className="btn" to="/contracts/new" title="The step-by-step form that also makes the contract">Register with a contract instead</Link>}
      </PageHead>
      <Card>
        <AutoForm submitLabel="Save tenant" onCancel={() => navigate(-1)} initial={{ roomId: params.get('roomId') ?? '', startDate: me!.organization.today, idType: 'NATIONAL_ID' }} fields={[
          TENANT_FIELDS[0]!,
          ...(canAssign ? [
            { name: 'roomId', label: 'Room', type: 'select' as const, searchable: true, options: vacantRoomOptions(rooms.data), placeholder: 'No room yet', hint: 'Only vacant rooms are listed. Search by building, floor, room number or rent.' },
            { name: 'startDate', label: 'Moved in on', type: 'date' as const, required: true, when: (v: any) => Boolean(v.roomId), hint: 'Rent is counted from this day.' },
          ] : []),
          ...TENANT_FIELDS.slice(1),
        ]} onSubmit={async (v) => {
          setDup(null);
          let created;
          try {
            created = await api.post('/tenants', v);
          } catch (e) {
            if (e instanceof ApiError && (e.code === 'DUPLICATE_TIN' || e.code === 'DUPLICATE_TENANT') && e.details?.tenantId) {
              setDup({ tenantId: e.details.tenantId, fullName: e.details.fullName, roomId: v.roomId ?? '', startDate: v.startDate ?? me!.organization.today, what: e.code === 'DUPLICATE_TIN' ? 'TIN' : 'ID number' });
            }
            throw e;
          }
          await qc.invalidateQueries();
          toast(v.roomId ? `${created.fullName} registered and now rents the room. Record their payments from their page.` : `${created.fullName} registered.`);
          navigate(`/tenants/${created.id}`);
        }}>
          {dup && (
            <div className="alert amber"><div className="grow"><strong>{dup.fullName}</strong> is already registered with this {dup.what}. A tenant can rent several rooms under one record — {dup.roomId ? <>give {roomLabel(dup.roomId)} to {dup.fullName} instead of registering them again.</> : <>open {dup.fullName} and press “Assign another room”.</>}</div>
              {dup.roomId && canAssign && <Button size="sm" variant="primary" busy={giving} onClick={giveToExisting}>Give this room to {dup.fullName}</Button>}
              <Link className="btn sm" to={`/tenants/${dup.tenantId}`}>Open {dup.fullName}</Link>
            </div>
          )}
          <div className="alert blue"><div>No contract is made here. The tenant rents the room, rent is billed every month and you can record their payments. Whenever you decide to give them a contract, open their tenancy and press <strong>Give contract</strong> — you choose its start date then.</div></div>
        </AutoForm>
      </Card>
    </div>
  );
}

// ───────────── Onboarding wizard (also used for "Create contract" with an existing tenant) ─────────────

/** Default contract end: one year after the start, on the same day of the month. */
function defaultEnd(start: string): string {
  return endAfterMonths(start, 12);
}


const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthName = (iso: string) => `${MONTH_NAMES[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

const STEPS = ['Tenant', 'Building', 'Floor', 'Room', 'Rent', 'Contract', 'Deposit', 'Documents', 'Review'];

export function Onboarding({ existing }: { existing?: boolean }) {
  const { can, me } = useAuth();
  const meta = useMeta();
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const today = me!.organization.today;
  const [step, setStep] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [tenant, setTenant] = useState<Record<string, any>>({});
  const [tenantId, setTenantId] = useState(params.get('tenantId') ?? '');
  const [tenantSearch, setTenantSearch] = useState('');
  const [buildingId, setBuildingId] = useState('');
  const [floorId, setFloorId] = useState('');
  const [roomId, setRoomId] = useState(params.get('roomId') ?? '');
  const [terms, setTerms] = useState<Record<string, any>>({ startDate: '', endDate: '', graceDays: '', specialTerms: '', customRent: false, monthlyRent: '', rentOverrideReason: '', paidNow: '', methodId: '', reference: '', length: '', remainder: 'credit' });
  const [deposit, setDeposit] = useState<Record<string, any>>({ depositAmount: '', payNow: false, paidAmount: '', methodId: '', reference: '' });
  const [files, setFiles] = useState<Array<{ file: File; category: string }>>([]);

  const phoneCheck = parsePhone(String(tenant.phone ?? ''));
  const idType = tenant.idType ?? 'NATIONAL_ID';
  const idTyped = useDebounced(String(tenant.idNumber ?? '').trim(), 350);
  const idQuery = useApi('/tenants/check-id', { idType, idNumber: idTyped }, !existing && idTyped.length > 0);
  const idCheck: { ok: boolean; message: string; existing: any } = !idTyped || !idQuery.data || idQuery.data.normalized !== idTyped.replace(/[\s\-./]/g, '').toUpperCase()
    ? { ok: false, message: '', existing: null }
    : idQuery.data.problem ? { ok: false, message: idQuery.data.problem, existing: null }
      : idQuery.data.existing ? { ok: false, message: `Already registered to ${idQuery.data.existing.fullName}.`, existing: idQuery.data.existing }
        : { ok: true, message: 'Valid and not registered yet', existing: null };
  const tinTyped = useDebounced(String(tenant.tin ?? '').trim(), 350);
  const tinQuery = useApi('/tenants/check-tin', { tin: tinTyped }, !existing && tinTyped.length > 0);
  const tinCheck: { ok: boolean; message: string; existing: any } = !tinTyped || !tinQuery.data || tinQuery.data.normalized !== tinTyped.replace(/[\s\-./]/g, '')
    ? { ok: false, message: '', existing: null }
    : tinQuery.data.problem ? { ok: false, message: tinQuery.data.problem, existing: null }
      : tinQuery.data.existing ? { ok: false, message: `Already registered to ${tinQuery.data.existing.fullName}.`, existing: tinQuery.data.existing }
        : { ok: true, message: 'Valid and not registered yet', existing: null };
  const missingAddress = ([['tin', 'TIN number'], ['district', 'district'], ['sector', 'sector'], ['cell', 'cell'], ['village', 'village']] as const).filter(([k]) => !String(tenant[k] ?? '').trim()).map(([, l]) => l);
  const term = useDebounced(tenantSearch);
  const [tenantPage, setTenantPage] = useState(1);
  useEffect(() => setTenantPage(1), [term]);
  const found = useApi('/tenants', { q: term, page: tenantPage, pageSize: 10 }, existing === true && !tenantId);
  const chosenTenant = useApi(`/tenants/${tenantId}`, undefined, Boolean(tenantId));
  const floors = useApi('/floors', { buildingId });
  const roomMap = useApi('/rooms/map', { buildingId });
  const [roomSearch, setRoomSearch] = useState('');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const preset = useApi(`/rooms/${roomId}`, undefined, Boolean(roomId));
  const room = preset.data;
  useEffect(() => {
    if (room && !buildingId) setBuildingId(room.building.id);
    if (room) setDeposit((d) => ({ ...d, depositAmount: d.depositAmount === '' ? String(Number(room.depositRequired)) : d.depositAmount }));
  }, [room]);
  useEffect(() => {
    if (meta.data) setTerms((t) => ({ ...t, graceDays: t.graceDays === '' ? meta.data.organization.defaultGraceDays : t.graceDays, endDate: t.endDate || defaultEnd(today) }));
  }, [meta.data]);

  const depositPaid = deposit.payNow ? Number(String(deposit.paidAmount).replace(/,/g, '')) || 0 : 0;
  const depositLeft = (Number(String(deposit.depositAmount).replace(/,/g, '')) || 0) - depositPaid;
  const rent = terms.customRent && terms.monthlyRent ? terms.monthlyRent : room ? Number(room.monthlyRent) : 0;
  // ── End date from the money paid: each full month's rent buys one calendar month, starting with the start month.
  const paidNow = Number(String(terms.paidNow ?? '').replace(/[,\s]/g, '')) || 0;
  const rentNum = Number(rent) || 0;
  const fullMonths = rentNum > 0 ? Math.floor(paidNow / rentNum) : 0;
  const leftOver = paidNow - fullMonths * rentNum;
  const coveredMonths = fullMonths + (leftOver > 0 && (terms.remainder === 'extend' || fullMonths < 1) ? 1 : 0);
  const canTakeRent = can('payment.create');
  // Contract length: chosen in months, 'custom' (pick the end date), or 'auto' (from the money paid now).
  const lengthChoice: string = terms.length || (paidNow > 0 ? 'auto' : '12');
  const autoEnd = lengthChoice === 'auto' && paidNow > 0 && coveredMonths > 0 && terms.startDate ? endAfterMonths(terms.startDate, coveredMonths) : '';
  const endDate = lengthChoice === 'custom' ? terms.endDate : lengthChoice === 'auto' ? autoEnd : terms.startDate ? endAfterMonths(terms.startDate, Number(lengthChoice)) : '';
  const paidMethod = (meta.data?.paymentMethods ?? []).find((m: any) => m.id === terms.methodId);
  const tenantName = existing ? chosenTenant.data?.fullName : tenant.fullName;
  const blockers: Array<string | false> = [
    existing ? !tenantId && 'Choose the tenant.' : (!tenant.fullName || !tenant.phone || !tenant.idNumber) ? 'Enter the tenant’s name, phone and ID number.' : phoneCheck.problem ? `Phone number: ${phoneCheck.problem}` : tenant.emergencyContactPhone && parsePhone(tenant.emergencyContactPhone).problem ? `Emergency contact phone: ${parsePhone(tenant.emergencyContactPhone).problem}` : !idCheck.ok ? (idCheck.message || 'Checking the ID number…')
      : missingAddress.length ? `Enter the tenant’s ${missingAddress.join(', ')} — they are printed on the contract.` : !tinCheck.ok && `TIN number: ${tinCheck.message || 'checking…'}`,
    false, false, !roomId && 'Select an available room.',
    terms.customRent && (!terms.monthlyRent || !terms.rentOverrideReason) && 'Enter the tenant-specific rent and the reason for it.',
    !terms.startDate ? 'Enter the day the tenant starts working.'
        : paidNow > 0 && coveredMonths > 1 && !can('payment.advance') ? 'Only a manager or accountant can record rent paid for more than one month in advance.'
        : paidNow > 0 && !terms.methodId ? 'Choose how the tenant paid.'
          : paidNow > 0 && paidMethod?.requiresReference && !String(terms.reference ?? '').trim() ? `Enter the ${paidMethod.name} transaction reference.`
            : (!endDate || endDate < terms.startDate) ? 'Enter the amount the tenant is paying, or set an end date after the start date.' : false,
    deposit.payNow && (depositPaid <= 0 ? 'Enter how much of the deposit was paid now.' : depositLeft < 0 ? 'The amount paid now is more than the deposit required.' : !deposit.methodId && 'Choose how the deposit was paid.'), false, false,
  ];
  const next = () => { if (blockers[step]) { setError(new Error()); return; } setError(null); setStep(step === 2 && roomId ? 4 : step + 1); };
  const prev = () => setStep(step === 4 ? 2 : step - 1);

  /** Registers just the tenant (no room, no contract). A room can be assigned later from the tenant's page. */
  async function saveTenantOnly() {
    if (blockers[0]) { setError(new Error()); return; }
    setBusy(true);
    setError(null);
    try {
      const created = await api.post('/tenants', tenant);
      await qc.invalidateQueries();
      toast(`${created.fullName} registered. Assign a room with “New contract” when ready.`);
      navigate(`/tenants/${created.id}`);
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  }

  const [paymentKey] = useState(() => newSubmissionKey());

  async function finish() {
    setBusy(true);
    setError(null);
    try {
      let id = tenantId;
      if (!existing && !id) {
        id = (await api.post('/tenants', tenant)).id;
        setTenantId(id); // if a later step fails, a retry reuses this tenant instead of creating a duplicate
      }
      const contract = await api.post('/contracts', {
        tenantId: id, roomId, startDate: terms.startDate, endDate, graceDays: terms.graceDays === '' ? undefined : terms.graceDays,
        specialTerms: terms.specialTerms, depositAmount: deposit.depositAmount === '' ? undefined : deposit.depositAmount, activate: true,
        ...(terms.customRent ? { monthlyRent: terms.monthlyRent, rentOverrideReason: terms.rentOverrideReason } : {}),
      });
      const problems: string[] = [];
      if (paidNow > 0) {
        // Applied month by month from the start month; anything beyond the last month stays as visible credit.
        await api.post('/payments', {
          contractId: contract.id, amount: paidNow, methodId: terms.methodId, reference: String(terms.reference ?? '').trim(), overpayment: 'ADVANCE',
          idempotencyKey: paymentKey, notes: 'Paid when the contract was created',
        }).catch((e) => problems.push(`Rent payment not recorded: ${e.message} Record it from the contract page.`));
      }
      if (deposit.payNow && depositPaid > 0) {
        await api.post(`/contracts/${contract.id}/deposits`, { amount: depositPaid, methodId: deposit.methodId, reference: deposit.reference }).catch((e) => problems.push(`Deposit not recorded: ${e.message}`));
      }
      for (const f of files) {
        const form = new FormData();
        form.set('entityType', f.category === 'CONTRACT' ? 'Contract' : 'Tenant');
        form.set('entityId', f.category === 'CONTRACT' ? contract.id : id);
        form.set('category', f.category);
        form.set('file', f.file);
        await api.post('/documents', form).catch((e) => problems.push(`${f.file.name}: ${e.message}`));
      }
      toast(problems.length ? `Contract ${contract.contractNumber} created, but: ${problems.join(' ')}` : `Contract ${contract.contractNumber} created. ${tenantName} now occupies room ${room?.number}.`, problems.length ? 'error' : 'ok');
      await qc.invalidateQueries();
      navigate(`/contracts/${contract.id}`);
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  }

  const input = (obj: Record<string, any>, set: (v: Record<string, any>) => void, name: string, text: string, type = 'text', extra: Record<string, any> = {}) => (
    <Field label={text} required={extra.required} hint={extra.hint}>
      {(fid) => <input id={fid} className="input" type={type === 'money' ? 'text' : type} inputMode={type === 'money' ? 'decimal' : undefined} value={obj[name] ?? ''} onChange={(e) => set({ ...obj, [name]: e.target.value })} {...(extra.min ? { min: extra.min } : {})} />}
    </Field>
  );

  const roomList = (step === 2 || step === 3) && (() => {
            const term = roomSearch.trim().toLowerCase();
            const groups = (roomMap.data?.buildings ?? []).flatMap((b: any) => b.floors.filter((f: any) => !floorId || f.id === floorId).map((f: any) => ({
              building: b, floor: f,
              rooms: f.rooms.filter((r: any) => (!term || r.number.toLowerCase().includes(term)) && (!onlyAvailable || r.status === 'VACANT' || r.id === roomId)),
            }))).filter((g: any) => g.rooms.length > 0);
            const all = (roomMap.data?.buildings ?? []).flatMap((b: any) => b.floors.flatMap((f: any) => f.rooms));
            return (
              <div className="stack tight">
                <div className="row" style={{ alignItems: 'flex-end' }}>
                  <TextInput label="Find a room number" value={roomSearch} onChange={setRoomSearch} placeholder="e.g. B3 01" />
                  <label className="check" style={{ paddingBottom: 8 }}><input type="checkbox" checked={onlyAvailable} onChange={(e) => setOnlyAvailable(e.target.checked)} /> Show available rooms only</label>
                  <span className="muted small" style={{ marginLeft: 'auto', paddingBottom: 8 }}>{all.filter((r: any) => r.status === 'VACANT').length} available of {all.length} rooms</span>
                </div>
                <p className="muted small">{step === 2 ? 'Choose a floor to narrow the list, or pick a room straight away. ' : ''}All rooms are listed with their number, rent and status. Only vacant rooms can be chosen; occupied ones show who is in them.</p>
                {!roomMap.data ? <Loading /> : groups.length === 0 ? <Empty title="No rooms match">Change the search, or go back and choose another building or floor.</Empty> : (
                  <div className="table-wrap" style={{ border: '1px solid var(--border)', borderRadius: 12, maxHeight: 420, overflowY: 'auto' }}>
                    <table className="table">
                      <thead><tr><th scope="col">Room</th><th scope="col" className="num">Monthly rent</th><th scope="col">Status</th><th scope="col">Current tenant</th><th scope="col"><span className="sr-only">Choose</span></th></tr></thead>
                      {groups.map((g: any) => (
                        <tbody key={g.floor.id}>
                          <tr><th colSpan={5} scope="colgroup" style={{ textAlign: 'left' }}>{g.building.name} — {g.floor.name}</th></tr>
                          {g.rooms.map((r: any) => {
                            const ok = r.status === 'VACANT' || (r.status === 'RESERVED' && r.id === roomId);
                            const chosen = roomId === r.id;
                            const pick = () => { setBuildingId(g.building.id); setRoomId(r.id); setDeposit({ ...deposit, depositAmount: '' }); };
                            return (
                              <tr key={r.id} className={ok ? 'click' : ''} onClick={ok ? pick : undefined} aria-selected={chosen} style={{ background: chosen ? 'var(--accent-soft)' : undefined, opacity: ok ? 1 : 0.6 }}>
                                <td className="strong">{r.number}</td>
                                <td className="num">{money(r.monthlyRent)}</td>
                                <td><Badge status={r.status} /></td>
                                <td>{r.tenantName ?? <span className="muted">—</span>}</td>
                                <td className="num">{ok ? <Button size="sm" variant={chosen ? 'primary' : undefined} onClick={(e) => { e.stopPropagation(); pick(); }} aria-pressed={chosen}>{chosen ? '✓ Selected' : 'Select'}</Button> : <span className="muted small">Not available</span>}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      ))}
                    </table>
                  </div>
                )}
              </div>
            );
          })();

  return (
    <div className="stack">
      <PageHead title={existing ? 'Create contract' : 'Add tenant'} sub="Step-by-step registration: tenant, room, contract, deposit and documents." />
      <ol className="steps" aria-label="Progress">
        {STEPS.map((s, i) => <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>{i + 1}. {s}</li>)}
      </ol>
      {step < STEPS.length - 1 && (
        <Alert tone="blue"><strong>Nothing is saved yet.</strong> The {existing ? 'contract is' : 'tenant and contract are'} created only when you press “{existing ? 'Create contract' : 'Create tenant and contract'}” on the last step (step {STEPS.length}).</Alert>
      )}
      <Card title={`Step ${step + 1} of ${STEPS.length} — ${STEPS[step]}`}>
        <div className="stack">
          {error instanceof Error && !(error as any).status && blockers[step] ? <Alert>{blockers[step]}</Alert> : <ErrorBox error={(error as any)?.message ? error : null} />}
          {step === 0 && (existing ? (
            <div className="stack">
              {tenantId && chosenTenant.data ? (
                <div className="alert green"><div className="grow">Tenant: <strong>{chosenTenant.data.fullName}</strong> · {chosenTenant.data.phone} · ID {chosenTenant.data.idNumber} <Badge status={chosenTenant.data.status} /></div><Button size="sm" onClick={() => setTenantId('')}>Change</Button></div>
              ) : null}
              {tenantId && chosenTenant.data && ['tin', 'district', 'sector', 'cell', 'village'].some((k) => !chosenTenant.data[k]) ? (
                <div className="alert amber"><div className="grow">This tenant has no {['tin', 'district', 'sector', 'cell', 'village'].filter((k) => !chosenTenant.data[k]).map((k) => (k === 'tin' ? 'TIN number' : k)).join(', ')} yet, so the contract will show dotted lines there. Add them on the tenant page (Edit) before printing.</div><Link className="btn sm" to={`/tenants/${tenantId}`}>Open tenant</Link></div>
              ) : null}
              {tenantId && chosenTenant.data ? null : (
                <>
                  <div className="row" style={{ alignItems: 'flex-end' }}>
                    <TextInput wide label="Search tenants" value={tenantSearch} onChange={setTenantSearch} placeholder="Name, TIN, phone, ID number or business" />
                    <span className="muted small" style={{ paddingBottom: 8 }}>{found.data ? `${found.data.total} tenant${found.data.total === 1 ? '' : 's'}${term ? ' found' : ' registered'}` : ''}</span>
                    {can('tenant.manage') && <Link to="/tenants/new" className="btn" style={{ marginLeft: 'auto' }}>Register a new tenant</Link>}
                  </div>
                  <div style={{ border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
                    <Table rows={found.data?.items} onRow={(t: any) => { if (t.status !== 'BLACKLISTED') setTenantId(t.id); }}
                      empty={<Empty title={term ? `No tenant matches “${term}”` : 'No tenants registered yet'}>{can('tenant.manage') && <Link to="/tenants/new">Register a new tenant</Link>}</Empty>} columns={[
                        { header: 'Tenant', cell: (t: any) => <><span className="strong">{t.fullName}</span>{t.businessName && <div className="muted small">{t.businessName}</div>}</> },
                        { header: 'Phone', cell: (t: any) => <span className="nowrap">{phone(t.phone)}</span> }, { header: 'ID number', cell: (t: any) => <>{t.idNumber}{t.tin && <div className="muted small">TIN {t.tin}</div>}</>, hideSm: true },
                        { header: 'Current room', cell: (t: any) => t.currentContracts.length ? t.currentContracts.map((c: any) => `${c.room.number} · ${c.building.name}`).join('; ') : <span className="muted">None</span> },
                        { header: 'Status', cell: (t: any) => <Badge status={t.status} /> },
                        { header: '', cell: (t: any) => t.status === 'BLACKLISTED' ? <span className="muted small">Blacklisted</span> : <Button size="sm" onClick={(e) => { e.stopPropagation(); setTenantId(t.id); }}>Select</Button> },
                      ]} />
                    <Pager data={found.data} onPage={setTenantPage} />
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="form-grid">
              {input(tenant, setTenant, 'fullName', 'Full name', 'text', { required: true })}
              <Field label="Phone number" required error={tenant.phone && phoneCheck.problem ? phoneCheck.problem : undefined} hint={phoneCheck.e164 ? <span style={{ color: 'var(--green)' }}>✓ Will be saved as {phone(phoneCheck.e164)}</span> : 'Rwandan number such as 078 812 3456, or + and country code for other countries.'}>
                {(fid) => <input id={fid} className={`input ${tenant.phone && phoneCheck.problem ? 'invalid' : ''}`} type="tel" inputMode="tel" placeholder="078 812 3456" value={tenant.phone ?? ''} onChange={(e) => setTenant({ ...tenant, phone: e.target.value })} aria-invalid={Boolean(tenant.phone && phoneCheck.problem)} />}
              </Field>
              <Select label="ID type" value={tenant.idType ?? 'NATIONAL_ID'} onChange={(v) => setTenant({ ...tenant, idType: v })} options={enumOpts(['NATIONAL_ID', 'PASSPORT', 'OTHER'])} />
              <Field label="ID / passport number" required error={idCheck.message && !idCheck.ok ? idCheck.message : undefined}
                hint={idCheck.ok ? <span style={{ color: 'var(--green)' }}>✓ {idCheck.message}</span> : idType === 'NATIONAL_ID' ? '16-digit Rwandan national ID, e.g. 1 1990 8 0012345 6 78' : 'Passport number as printed in the passport'}>
                {(fid) => <input id={fid} className={`input ${idCheck.message && !idCheck.ok ? 'invalid' : ''}`} value={tenant.idNumber ?? ''} inputMode={idType === 'NATIONAL_ID' ? 'numeric' : undefined} autoComplete="off"
                  onChange={(e) => setTenant({ ...tenant, idNumber: e.target.value })} aria-invalid={Boolean(idCheck.message && !idCheck.ok)} />}
              </Field>
              {idCheck.existing && <div className="full alert red"><div className="grow"><strong>{idCheck.existing.fullName}</strong> is already registered with this ID number. One ID number can belong to only one tenant.</div><Link className="btn sm" to={`/tenants/${idCheck.existing.id}`}>Open {idCheck.existing.fullName}</Link></div>}{input(tenant, setTenant, 'email', 'E-mail', 'email')}{input(tenant, setTenant, 'businessName', 'Business / company name')}
              <Field label="TIN number" required error={tinCheck.message && !tinCheck.ok ? tinCheck.message : undefined}
                hint={tinCheck.ok ? <span style={{ color: 'var(--green)' }}>✓ {tinCheck.message}</span> : '9 digits, from the RDB certificate. One TIN can belong to only one tenant.'}>
                {(fid) => <input id={fid} className="input" inputMode="numeric" value={tenant.tin ?? ''} onChange={(e) => setTenant({ ...tenant, tin: e.target.value })} />}
              </Field>
              {tinCheck.existing && <div className="full alert red"><div className="grow"><strong>{tinCheck.existing.fullName}</strong> is already registered with this TIN. One TIN can belong to only one tenant.</div><Link className="btn sm" to={`/tenants/${tinCheck.existing.id}`}>Open {tinCheck.existing.fullName}</Link></div>}
              {input(tenant, setTenant, 'district', 'District (Akarere)', 'text', { required: true })}{input(tenant, setTenant, 'sector', 'Sector (Umurenge)', 'text', { required: true })}{input(tenant, setTenant, 'cell', 'Cell (Akagari)', 'text', { required: true })}{input(tenant, setTenant, 'village', 'Village (Umudugudu)', 'text', { required: true })}{input(tenant, setTenant, 'address', 'Address (optional)')}{input(tenant, setTenant, 'emergencyContactName', 'Emergency contact name')}{input(tenant, setTenant, 'emergencyContactPhone', 'Emergency contact phone (optional)', 'tel', { hint: tenant.emergencyContactPhone && parsePhone(tenant.emergencyContactPhone).problem ? parsePhone(tenant.emergencyContactPhone).problem : undefined })}
            </div>
          ))}
          {step === 1 && <Select label="Building" value={buildingId} onChange={(v) => { setBuildingId(v); setFloorId(''); setRoomId(''); }} all="All buildings" options={opts(meta.data?.buildings?.filter((b: any) => b.status === 'ACTIVE'))} />}
          {step === 2 && (
            <div className="stack">
              <Select label="Floor" value={floorId} onChange={(v) => { setFloorId(v); setRoomId(''); }} all="All floors" options={(floors.data?.items ?? []).map((f: any) => ({ value: f.id, label: `${buildingId ? '' : `${f.building.name} — `}${f.name} — ${f.roomCount - f.occupiedCount} of ${f.roomCount} rooms not occupied` }))} />
              {roomList}
            </div>
          )}
          {step === 3 && roomList}
          {step === 4 && room && (
            <div className="stack">
              <DL items={[['Room', `${room.number} — ${room.floor.name}, ${room.building.name}`], ['Standard monthly rent', <span className="big-amount">{money(room.monthlyRent)}</span>]]} />
              <p className="muted">The rent is taken from the room automatically. You do not need to type it.</p>
              {can('contract.rent.override') && (
                <>
                  <label className="check"><input type="checkbox" checked={terms.customRent} onChange={(e) => setTerms({ ...terms, customRent: e.target.checked })} /> Use a different rent for this tenant (requires a reason; recorded in the audit log)</label>
                  {terms.customRent && <div className="form-grid">{input(terms, setTerms, 'monthlyRent', 'Tenant-specific monthly rent (RWF)', 'money', { required: true })}{input(terms, setTerms, 'rentOverrideReason', 'Reason', 'text', { required: true })}</div>}
                </>
              )}
            </div>
          )}
          {step === 5 && (
            <div className="stack">
              <div className="form-grid">
                {input(terms, setTerms, 'startDate', 'Day the tenant starts working', 'date', { required: true, hint: 'Rent and the contract (Ingingo 8) are counted from this day — not from the day the payment is recorded.' })}
                {canTakeRent ? input(terms, setTerms, 'paidNow', 'Rent the tenant is paying now (RWF)', 'money', { hint: `Monthly rent ${money(rentNum)}. The end date is worked out from this amount.` }) : <p className="muted small">Rent payments are recorded by finance staff after the contract is created.</p>}
                {paidNow > 0 && <>
                  <Select label="Paid by *" value={terms.methodId} onChange={(v) => setTerms({ ...terms, methodId: v })} all="Select…" options={opts(meta.data?.paymentMethods?.filter((m: any) => m.isActive))} />
                  {input(terms, setTerms, 'reference', `Transaction reference${paidMethod?.requiresReference ? ' *' : ''}`, 'text')}
                </>}
              </div>

              {lengthChoice === 'auto' && paidNow > 0 && (coveredMonths >= 1 ? (
                <div className="alert green">
                  <div className="grow stack tight">
                    <span><strong>{money(paidNow)}</strong> ÷ {money(rentNum)} a month = <strong>{fullMonths} month{fullMonths === 1 ? '' : 's'}</strong>{leftOver > 0 ? <> and {money(leftOver)} more</> : ''}.</span>
                    <span>Contract: <strong>{date(terms.startDate)} – {date(autoEnd)}</strong> ({monthName(terms.startDate)}{coveredMonths > 1 ? ` – ${monthName(autoEnd)}` : ''}, {coveredMonths} month{coveredMonths === 1 ? '' : 's'}).</span>
                  </div>
                </div>
              ) : <Alert>{money(paidNow)} is less than one month’s rent ({money(rentNum)}).</Alert>)}

              {lengthChoice === 'auto' && paidNow > 0 && leftOver > 0 && fullMonths >= 0 && (
                <fieldset className="stack tight" style={{ border: '1px solid var(--border)', borderRadius: 12, padding: '10px 14px' }}>
                  <legend className="small strong">The extra {money(leftOver)} is not a full month. What should happen?</legend>
                  {fullMonths >= 1 && <label className="check"><input type="radio" name="remainder" checked={terms.remainder === 'credit'} onChange={() => setTerms({ ...terms, remainder: 'credit' })} /> End after {fullMonths} month{fullMonths === 1 ? '' : 's'}; keep {money(leftOver)} as credit for the tenant</label>}
                  <label className="check"><input type="radio" name="remainder" checked={terms.remainder === 'extend' || fullMonths < 1} onChange={() => setTerms({ ...terms, remainder: 'extend' })} /> Run {fullMonths + 1} month{fullMonths + 1 === 1 ? '' : 's'}; the last month is part-paid and {money(rentNum - leftOver)} is still owed</label>
                </fieldset>
              )}

              <div className="form-grid">
                <Field label="Contract length" required hint="How long the contract lasts. Rent is billed for each calendar month.">
                  {(fid) => (
                    <select id={fid} className="input" value={lengthChoice} onChange={(e) => setTerms({ ...terms, length: e.target.value, endDate: e.target.value === 'custom' ? (endDate || defaultEnd(terms.startDate || today)) : terms.endDate })}>
                      {paidNow > 0 && <option value="auto">From the amount paid now</option>}
                      {CONTRACT_LENGTHS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  )}
                </Field>
                {lengthChoice === 'custom' && input(terms, setTerms, 'endDate', 'End date', 'date', { required: true, min: terms.startDate })}
              </div>
              {lengthChoice !== 'auto' && terms.startDate && endDate && endDate >= terms.startDate && (
                <div className="alert green"><div>Contract: <strong>{date(terms.startDate)} – {date(endDate)}</strong>{paidNow > 0 ? <> · the {money(paidNow)} paid now is applied month by month from {monthName(terms.startDate)}; anything beyond the contract stays as credit.</> : null}</div></div>
              )}

              <div className="form-grid">
                {input(terms, setTerms, 'graceDays', 'Grace period (days)', 'number', { hint: 'Days after the due date before rent counts as overdue.' })}
                <Field label="Special terms" full>{(fid) => <textarea id={fid} className="input" value={terms.specialTerms} onChange={(e) => setTerms({ ...terms, specialTerms: e.target.value })} />}</Field>
              </div>
            </div>
          )}
          {step === 6 && (
            <div className="stack">
              <Alert tone="blue"><strong>This step is for the security deposit only — it is not rent.</strong> A deposit is money held for the tenant and returned when they leave. Rent payments (full or partial) are recorded after the contract is created, with “Record payment”.</Alert>
              <div className="form-grid">{input(deposit, setDeposit, 'depositAmount', 'Security deposit required (RWF)', 'money', { hint: 'The total deposit this tenant must pay. Leave 0 if there is no deposit.' })}</div>
              {can('deposit.manage') && Number(deposit.depositAmount) > 0 && (
                <>
                  <label className="check"><input type="checkbox" checked={deposit.payNow} onChange={(e) => setDeposit({ ...deposit, payNow: e.target.checked, paidAmount: e.target.checked && deposit.paidAmount === '' ? deposit.depositAmount : deposit.paidAmount })} /> The tenant is paying some or all of the deposit now</label>
                  {deposit.payNow && <div className="form-grid">
                    {input(deposit, setDeposit, 'paidAmount', 'Deposit amount paid now (RWF)', 'money', { required: true, hint: depositLeft > 0 ? `Partial: ${money(depositLeft)} of the deposit will still be owed.` : depositLeft < 0 ? 'This is more than the deposit required.' : 'The deposit is paid in full.' })}
                    <Select label="Payment method" value={deposit.methodId} onChange={(v) => setDeposit({ ...deposit, methodId: v })} all="Select…" options={opts(meta.data?.paymentMethods?.filter((m: any) => m.isActive))} />
                    {input(deposit, setDeposit, 'reference', 'Transaction reference')}
                  </div>}
                </>
              )}
            </div>
          )}
          {step === 7 && (
            <div className="stack">
              <p className="muted">Optional. Attach the tenant’s ID and the signed contract (PDF, JPG, PNG — max 10 MB each). They are uploaded when the tenant is created.</p>
              {['ID_DOCUMENT', 'CONTRACT', 'PHOTO'].map((category) => (
                <Field key={category} label={label(category)}>{(fid) => <input id={fid} type="file" className="input" accept=".pdf,.jpg,.jpeg,.png,.webp,.docx" onChange={(e) => { const file = e.target.files?.[0]; setFiles((fs) => [...fs.filter((f) => f.category !== category), ...(file ? [{ file, category }] : [])]); }} />}</Field>
              ))}
            </div>
          )}
          {step === 8 && (
            <div className="stack">
              <DL items={[
                ['Tenant', <strong>{tenantName}</strong>], ['Room', room ? `${room.number} — ${room.floor.name}, ${room.building.name}` : '—'],
                ['Monthly rent', <strong>{money(rent)}</strong>], ...(terms.customRent ? [['Rent differs from room rent', `${money(room?.monthlyRent)} → ${money(rent)} (${terms.rentOverrideReason})`] as [string, string]] : []),
                ['Contract period', `${date(terms.startDate)} – ${date(endDate)}`], ['Rent paid now', paidNow > 0 ? `${money(paidNow)} by ${paidMethod?.name ?? '—'}${terms.reference ? ` (ref. ${terms.reference})` : ''} — covers ${fullMonths} full month${fullMonths === 1 ? '' : 's'}${leftOver > 0 ? ` + ${money(leftOver)}` : ''}` : 'Nothing — record payments after creating the contract'], ['Rent due', `Every month on day ${terms.startDate ? Number(terms.startDate.slice(8, 10)) : '—'} (the start day), ${terms.graceDays} day(s) grace`],
                ['Security deposit required', money(deposit.depositAmount || 0)],
                ...(Number(deposit.depositAmount) > 0 ? [['Deposit paid now', depositPaid <= 0 ? 'Nothing yet' : depositLeft > 0 ? <><strong>{money(depositPaid)}</strong> — partial, {money(depositLeft)} still to pay</> : <><strong>{money(depositPaid)}</strong> — paid in full</>] as [string, any]] : []),
                ['Rent paid', 'None recorded here. Record the first rent payment (full or partial) after creating the contract.'], ['Documents', files.length ? files.map((f) => f.file.name).join(', ') : 'None'],
              ]} />
              <div className="alert blue"><div>Creating the contract will mark room {room?.number} as <strong>Occupied</strong> and generate rent charges from {date(terms.startDate)}{terms.startDate < monthRange(today).from ? ' (including past months, which will show as owing)' : ''}.</div></div>
            </div>
          )}
          <div className="row between">
            <Button onClick={() => (step === 0 ? navigate(-1) : prev())} disabled={busy}>{step === 0 ? 'Cancel' : 'Back'}</Button>
            {step === 0 && !existing && can('tenant.manage') && (
              <Button busy={busy} style={{ marginLeft: 'auto' }} title="Register the tenant now and assign a room later" onClick={saveTenantOnly}>Save tenant only (no room yet)</Button>
            )}
            {step < STEPS.length - 1 ? <Button variant="primary" onClick={next}>Continue</Button> : <Button variant="primary" busy={busy} onClick={finish}>{existing ? 'Create contract' : 'Create tenant and contract'}</Button>}
          </div>
        </div>
      </Card>
    </div>
  );
}
