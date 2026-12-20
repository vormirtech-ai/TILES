import { useState } from 'preact/hooks';
import { state, put, del, partyById, billById } from '../db.js';
import { billStatus, partyBalance, partyLedger } from '../calc.js';
import { LedgerPages, Paper } from '../paper.jsx';
import { money, dmy, nice, today, num } from '../util.js';
import { Sheet, Field, Input, NumInput, Toggle, Seg, toast, confirm, busy, Icon } from '../ui.jsx';
import { makePdf, shareFile, saveFile, whatsappFile } from '../native.js';

const MODES = ['Cash', 'UPI', 'Bank transfer', 'Cheque'];

export function PaymentSheet({ partyId, billId, payment, onClose }) {
  const party = partyById(partyId);
  const [p, setP] = useState(() => payment ? { ...payment } : { partyId, billId: billId || '', date: today(), amount: '', mode: 'Cash', note: '' });
  const openBills = state.bills.filter((b) => b.partyId === partyId && (billStatus(b).due > 0 || b.id === p.billId))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const curBill = p.billId ? billById(p.billId) : null;
  const due = curBill ? billStatus(curBill).due + (payment?.billId === curBill.id ? num(payment.amount) : 0) : partyBalance(partyId) + (payment ? num(payment.amount) : 0);

  const save = async () => {
    if (!(num(p.amount) > 0)) { toast('Enter the amount received.', 'err'); return; }
    await put('payments', { ...p, amount: num(p.amount), billId: p.billId || null });
    toast(payment ? 'Payment updated' : `₹${money(p.amount)} recorded`);
    onClose();
  };
  const remove = async () => {
    if (!(await confirm('Delete this payment?', `₹${money(payment.amount)} on ${nice(payment.date)} will be removed from ${party?.name}'s ledger.`, 'Delete', true))) return;
    await del('payments', payment.id);
    toast('Payment deleted');
    onClose();
  };
  return (
    <Sheet title={payment ? 'Edit payment' : 'Record payment'} onClose={onClose} footer={
      <div class="row gap">
        {payment && <button class="btn danger-ghost" onClick={remove} aria-label="Delete payment"><Icon n="trash" s={18} /></button>}
        <button class="btn primary grow big" onClick={save}><Icon n="check" s={20} />Save payment</button>
      </div>
    }>
      <div class="stack-s">
        <p class="sheet-sub">{party?.name} · {curBill ? `bill ${curBill.no} balance` : 'total balance'} <b class={due > 0 ? 'due' : 'ok'}>₹{money(due)}</b></p>
        <Field label="Amount received ₹"><NumInput value={p.amount} onInput={(v) => setP({ ...p, amount: v })} autoFocus /></Field>
        {due > 0 && <button class="text-btn left" onClick={() => setP({ ...p, amount: String(due) })}>Full balance ₹{money(due)}</button>}
        <div class="grid2">
          <Field label="Date"><Input type="date" value={p.date} onInput={(v) => setP({ ...p, date: v })} /></Field>
          <Field label="Against bill">
            <select class="input" value={p.billId || ''} onChange={(e) => setP({ ...p, billId: e.currentTarget.value })}>
              <option value="">General (on account)</option>
              {openBills.map((b) => <option value={b.id}>{b.type === 'K' ? 'Kachcha' : 'GST'} {b.no} · {dmy(b.date)} · due ₹{money(billStatus(b).due)}</option>)}
            </select>
          </Field>
        </div>
        <div class="field"><span class="field-label">Mode</span>
          <div class="chips wrap">{MODES.map((m) => <button type="button" class={'chip-btn' + (p.mode === m ? ' on' : '')} onClick={() => setP({ ...p, mode: m })}>{m}</button>)}</div>
        </div>
        <Field label="Note (optional)"><Input value={p.note} onInput={(v) => setP({ ...p, note: v })} placeholder="Cheque no., UPI ref, who paid…" /></Field>
      </div>
    </Sheet>
  );
}

/**
 * Ledger statement for a set of bills (any number of parties) or a whole party.
 * billIds null + partyId = full account statement.
 */
export function LedgerSheet({ billIds = null, partyId = null, onClose }) {
  const [payMode, setPayMode] = useState('against');
  const [attach, setAttach] = useState(false);
  const [title, setTitle] = useState('Account Statement');
  const [note, setNote] = useState('');

  const bills = billIds ? billIds.map(billById).filter(Boolean) : [];
  const partyIds = billIds ? [...new Set(bills.map((b) => b.partyId))] : [partyId];
  const names = partyIds.map((id) => partyById(id)?.name).filter(Boolean);

  const build = () => partyIds.map((pid) => {
    const ids = billIds ? bills.filter((b) => b.partyId === pid).map((b) => b.id) : null;
    const lg = partyLedger(pid, { billIds: ids, paymentMode: payMode });
    const dates = lg.rows.map((r) => r.date).sort();
    return { ...lg, printedOn: today(), outstanding: partyBalance(pid), range: dates.length ? `${dmy(dates[0])} to ${dmy(dates[dates.length - 1])}` : '', ids };
  });

  const run = async (mode) => {
    try {
      busy('Making ledger PDF…');
      const ledgers = build();
      const pages = (
        <>
          {ledgers.map((lg) => (
            <>
              <LedgerPages ledger={lg} title={title} note={note} />
              {attach && lg.rows.filter((r) => r.kind === 'bill').map((r) => <Paper bill={r.bill} />)}
            </>
          ))}
        </>
      );
      const b64 = await makePdf(pages, (i, n) => busy(`Making ledger PDF… page ${i} of ${n}`));
      const name = `Ledger_${names.length === 1 ? names[0] : 'parties'}_${dmy(today())}.pdf`;
      const bal = ledgers.reduce((s, l) => s + l.closing, 0);
      const msg = `${state.settings.firm.name} — ${title}\n${names.join(', ')}\nBalance: ₹${money(bal)}`;
      if (mode === 'wa') await whatsappFile(b64, name, 'application/pdf', msg, partyIds.length === 1 ? partyById(partyIds[0])?.mobile : '');
      else if (mode === 'share') await shareFile(b64, name, 'application/pdf', msg);
      else toast('Saved to ' + (await saveFile(b64, name, 'application/pdf')));
      onClose();
    } catch (e) { toast(e.message || String(e), 'err'); } finally { busy(null); }
  };

  return (
    <Sheet title="Ledger PDF" onClose={onClose} footer={
      <div class="row gap">
        <button class="btn ghost" onClick={() => run('save')} aria-label="Save to phone"><Icon n="save" s={18} /></button>
        <button class="btn ghost" onClick={() => run('share')} aria-label="Share to other apps"><Icon n="share" s={18} /></button>
        <button class="btn whatsapp grow big" onClick={() => run('wa')}><Icon n="wa" s={20} />WhatsApp</button>
      </div>
    }>
      <div class="stack-s">
        <p class="sheet-sub">
          {billIds ? `${bills.length} bill${bills.length === 1 ? '' : 's'}` : 'All bills and payments'} · {names.join(', ')}
        </p>
        {names.length > 1 && <p class="hint">Bills from {names.length} parties are selected — each party gets its own statement in the same PDF.</p>}
        <Field label="Heading on the statement"><Input value={title} onInput={setTitle} /></Field>
        {billIds && (
          <div class="field"><span class="field-label">Payments to show</span>
            <Seg value={payMode} onChange={setPayMode} options={[['against', 'For these bills'], ['period', 'All since 1st bill'], ['none', 'None']]} />
          </div>
        )}
        <Toggle label="Attach a copy of each bill" hint="Adds every bill as its own page after the statement." checked={attach} onChange={setAttach} />
        <Field label="Note at the bottom (optional)"><Input value={note} onInput={setNote} placeholder="Kindly clear the balance by…" /></Field>
      </div>
    </Sheet>
  );
}
