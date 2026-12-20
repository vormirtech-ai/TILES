import { useMemo, useState } from 'preact/hooks';
import { state, useStore, put, del, partyById } from '../db.js';
import { partyBalance, partyLedger, billStatus } from '../calc.js';
import { money, dmy, num, gstinOk } from '../util.js';
import { TopBar, Icon, Field, Input, NumInput, Sheet, go, back, toast, confirm } from '../ui.jsx';
import { PaymentSheet, LedgerSheet } from './sheets.jsx';
import { Empty, typeName } from './bills.jsx';

export function PartiesScreen() {
  const s = useStore();
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);
  const list = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return s.parties
      .filter((p) => !qq || p.name.toLowerCase().includes(qq) || (p.place || '').toLowerCase().includes(qq) || (p.mobile || '').includes(qq))
      .map((p) => ({ p, bal: partyBalance(p.id) }))
      .sort((a, b) => b.bal - a.bal || a.p.name.localeCompare(b.p.name));
  }, [s.parties, s.bills, s.payments, q]);
  const totalDue = list.reduce((t, x) => t + Math.max(0, x.bal), 0);
  return (
    <div class="screen">
      <TopBar title="Parties" sub={`Udhaar to collect ₹${money(totalDue)}`} onBack={false} right={
        <button class="text-btn" onClick={() => setEdit({})}>+ Add</button>
      } />
      <div class="pad"><label class="search"><Icon n="search" s={18} /><input placeholder="Search name, place, mobile" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label></div>
      <div class="list">
        {list.map(({ p, bal }) => (
          <button class="party-row" onClick={() => go('party', { id: p.id })}>
            <span class="avatar" aria-hidden="true">{p.name.trim().charAt(0).toUpperCase()}</span>
            <span class="grow"><b>{p.name}</b><span class="muted">{[p.place, p.mobile].filter(Boolean).join(' · ') || ' '}</span></span>
            <span class={'bal ' + (bal > 0 ? 'due' : bal < 0 ? 'adv' : 'ok')}>{bal > 0 ? `₹${money(bal)}` : bal < 0 ? `Adv ₹${money(-bal)}` : 'Settled'}</span>
          </button>
        ))}
        {!list.length && <Empty text={s.parties.length ? 'No party matches.' : 'Parties are added automatically when you save a bill, or add one here.'} />}
      </div>
      {edit && <PartySheet party={edit.id ? edit : null} onClose={() => setEdit(null)} />}
    </div>
  );
}

export function PartySheet({ party, onClose }) {
  const [p, setP] = useState(() => party ? { ...party } : { name: '', mobile: '', place: '', address: '', gstin: '', opening: '' });
  const set = (k) => (v) => setP({ ...p, [k]: v });
  const save = async () => {
    if (!p.name.trim()) { toast('Enter the party name.', 'err'); return; }
    if (p.gstin && !gstinOk(p.gstin)) { toast('GSTIN should be 15 characters, like 23ABCDE1234F1Z5.', 'err'); return; }
    if (state.parties.some((x) => x.id !== p.id && x.name.trim().toLowerCase() === p.name.trim().toLowerCase())) { toast('A party with this name already exists.', 'err'); return; }
    await put('parties', { ...p, name: p.name.trim(), gstin: (p.gstin || '').toUpperCase(), opening: num(p.opening) });
    toast(party ? 'Party updated' : 'Party added');
    onClose();
  };
  return (
    <Sheet title={party ? 'Edit party' : 'New party'} onClose={onClose} footer={<button class="btn primary big full" onClick={save}><Icon n="check" s={20} />Save party</button>}>
      <div class="stack-s">
        <Field label="Party / firm name"><Input value={p.name} onInput={set('name')} autoFocus={!party} /></Field>
        <div class="grid2">
          <Field label="Mobile"><Input value={p.mobile} onInput={set('mobile')} type="tel" inputMode="tel" /></Field>
          <Field label="Place"><Input value={p.place} onInput={set('place')} /></Field>
        </div>
        <Field label="Address (for GST bill)"><Input value={p.address} onInput={set('address')} /></Field>
        <Field label="GSTIN"><Input value={p.gstin} onInput={(v) => set('gstin')(v.toUpperCase().trim())} maxLength={15} autocapitalize="characters" /></Field>
        <Field label="Old udhaar (opening balance) ₹" hint="Money this party already owed before you started using the app."><NumInput value={p.opening} onInput={set('opening')} /></Field>
      </div>
    </Sheet>
  );
}

export function PartyView({ id }) {
  useStore();
  const p = partyById(id);
  const [sheet, setSheet] = useState(null);
  const [selecting, setSelecting] = useState(false);
  const [sel, setSel] = useState([]);
  if (!p) return <div class="screen"><TopBar title="Party" /><Empty text="This party was deleted." /></div>;
  const lg = partyLedger(id);
  const bal = lg.closing;
  const rows = [...lg.rows].reverse();
  const billCount = state.bills.filter((b) => b.partyId === id).length;
  const phone = (p.mobile || '').replace(/\D/g, '').slice(-10);

  const remove = async () => {
    if (billCount) { toast(`Delete or move this party's ${billCount} bills first.`, 'err'); return; }
    if (!(await confirm('Delete party?', `${p.name} and its payment records will be removed.`, 'Delete', true))) return;
    for (const x of state.payments.filter((x) => x.partyId === id)) await del('payments', x.id);
    await del('parties', id);
    back();
  };
  const toggle = (bid) => setSel((x) => (x.includes(bid) ? x.filter((i) => i !== bid) : [...x, bid]));

  return (
    <div class="screen has-bar">
      <TopBar title={p.name} sub={[p.place, p.gstin].filter(Boolean).join(' · ')} right={
        <button class="icon-btn" onClick={() => setSheet({ k: 'edit' })} aria-label="Edit party"><Icon n="edit" /></button>
      } />
      <div class="pad stack">
        <div class={'balance-card ' + (bal > 0 ? 'due' : 'ok')}>
          <span class="lbl">{bal > 0 ? 'Party has to pay' : bal < 0 ? 'Advance with us' : 'Account settled'}</span>
          <b class="huge">₹{money(Math.abs(bal))}</b>
          <span class="bal-sub">Billed ₹{money(lg.debit + lg.opening)} · Received ₹{money(lg.credit)}</span>
          <div class="row gap wrap">
            {phone && <a class="pill-btn" href={`tel:${phone}`}><Icon n="phone" s={16} />Call</a>}
            {phone && <a class="pill-btn" href={`https://wa.me/91${phone}?text=${encodeURIComponent(`Namaste ${p.name}, aapka baaki ₹${money(bal)} hai. — ${state.settings.firm.name}`)}`} target="_blank" rel="noopener"><Icon n="chat" s={16} />WhatsApp</a>}
            <button class="pill-btn" onClick={() => setSheet({ k: 'ledger' })}><Icon n="ledger" s={16} />Full statement</button>
          </div>
        </div>

        <div class="row gap">
          <button class="btn kachcha grow" onClick={() => go('bill-edit', { type: 'K', partyId: id })}><Icon n="plus" s={18} />Kachcha bill</button>
          <button class="btn pakka grow" onClick={() => go('bill-edit', { type: 'P', partyId: id })}><Icon n="plus" s={18} />GST bill</button>
        </div>

        <section class="card flush">
          <div class="card-head pad-x">
            <h3>Ledger</h3>
            <button class="text-btn" onClick={() => { setSelecting(!selecting); setSel([]); }}>{selecting ? 'Cancel' : 'Select bills'}</button>
          </div>
          {selecting && <p class="hint pad-x">Pick the bills the party asked for, then make the ledger PDF.</p>}
          {rows.map((r) => r.kind === 'bill' ? (
            <button class={'led-row' + (sel.includes(r.bill.id) ? ' sel' : '')} onClick={() => (selecting ? toggle(r.bill.id) : go('bill', { id: r.bill.id }))}>
              {selecting && <span class={'tick' + (sel.includes(r.bill.id) ? ' on' : '')}><Icon n="check" s={16} /></span>}
              <span class={'led-mark ' + (r.bill.type === 'K' ? 'k' : 'p')} />
              <span class="grow"><b>{typeName(r.bill.type)} bill {r.bill.no}</b><span class="muted">{dmy(r.date)} · {billStatus(r.bill).label}</span></span>
              <span class="led-amt"><b>+₹{money(r.debit)}</b><span class="muted">bal ₹{money(r.balance)}</span></span>
            </button>
          ) : (
            <button class="led-row pay" onClick={() => !selecting && setSheet({ k: 'pay', p: r.pay })} disabled={selecting}>
              {selecting && <span class="tick ghost" />}
              <span class="led-mark pay" />
              <span class="grow"><b>Payment · {r.pay.mode || 'Cash'}</b><span class="muted">{dmy(r.date)}{r.pay.note ? ' · ' + r.pay.note : ''}</span></span>
              <span class="led-amt"><b class="ok">−₹{money(r.credit)}</b><span class="muted">bal ₹{money(r.balance)}</span></span>
            </button>
          ))}
          {lg.opening ? <div class="led-row static"><span class="led-mark" /><span class="grow"><b>Opening balance</b></span><span class="led-amt"><b>₹{money(lg.opening)}</b></span></div> : null}
          {!rows.length && !lg.opening && <p class="hint pad-x">No bills or payments yet.</p>}
        </section>
        <button class="btn danger-ghost" onClick={remove}><Icon n="trash" s={18} />Delete party</button>
      </div>
      <div class="action-bar">
        {selecting ? (
          <>
            <div class="action-sum"><b>{sel.length} bills</b></div>
            <button class="btn primary grow" disabled={!sel.length} onClick={() => setSheet({ k: 'ledger', ids: sel })}><Icon n="ledger" s={18} />Ledger PDF</button>
          </>
        ) : (
          <button class="btn primary grow big" onClick={() => setSheet({ k: 'pay' })}><Icon n="rupee" s={20} />Record payment / instalment</button>
        )}
      </div>
      {sheet?.k === 'pay' && <PaymentSheet partyId={id} payment={sheet.p} onClose={() => setSheet(null)} />}
      {sheet?.k === 'edit' && <PartySheet party={p} onClose={() => setSheet(null)} />}
      {sheet?.k === 'ledger' && <LedgerSheet partyId={id} billIds={sheet.ids || null} onClose={() => { setSheet(null); if (sheet.ids) { setSelecting(false); setSel([]); } }} />}
    </div>
  );
}
