import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { state, useStore, put, del, partyById, itemById, billById, nextNo, saveSettings } from '../db.js';
import { totals, lineAmount, billStatus, paidFor } from '../calc.js';
import { Paper } from '../paper.jsx';
import { money, money2, qty, dmy, nice, today, num, uid, gstinOk, GST_STATES } from '../util.js';
import { TopBar, Icon, Field, Input, NumInput, Toggle, Seg, Sheet, go, replace, back, toast, confirm, busy } from '../ui.jsx';
import { PaymentSheet, LedgerSheet } from './sheets.jsx';
import { makePdf, shareFile, saveFile, whatsappFile } from '../native.js';

export const typeName = (t) => (t === 'K' ? 'Kachcha' : 'GST');

// ---------------- bill slip (list row) ----------------
export function Slip({ b, selecting, selected, onToggle }) {
  const st = billStatus(b);
  const open = () => (selecting ? onToggle(b.id) : go('bill', { id: b.id }));
  const items = (b.lines || []).map((l) => itemById(l.itemId)?.name || l.itemName).filter(Boolean);
  return (
    <button class={'slip ' + (b.type === 'K' ? 'slip-k' : 'slip-p') + (selected ? ' sel' : '')} onClick={open}>
      {selecting && <span class={'tick' + (selected ? ' on' : '')}><Icon n="check" s={16} /></span>}
      <span class="slip-no" aria-label={'Bill number ' + b.no}>{b.type === 'P' ? String(b.no).padStart(3, '0') : b.no}</span>
      <span class="slip-main">
        <span class="slip-party">{b.partyName || partyById(b.partyId)?.name || '—'}</span>
        <span class="slip-meta">{typeName(b.type)} · {dmy(b.date)} · {[...new Set(items)].join(', ')}</span>
      </span>
      <span class="slip-amt">
        <span class="slip-total">₹{money(st.total)}</span>
        <span class={'chip ' + st.key}>{st.key === 'paid' ? 'Paid' : st.key === 'part' ? `Due ₹${money(st.due)}` : 'Udhaar'}</span>
      </span>
    </button>
  );
}

// ---------------- list ----------------
export function BillsScreen() {
  const s = useStore();
  const [type, setType] = useState('all');
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [selecting, setSelecting] = useState(false);
  const [sel, setSel] = useState([]);
  const [sheet, setSheet] = useState(null);

  const list = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return s.bills
      .filter((b) => type === 'all' || b.type === type)
      .filter((b) => status === 'all' || (status === 'due' ? billStatus(b).key !== 'paid' : billStatus(b).key === 'paid'))
      .filter((b) => !qq || (b.partyName || '').toLowerCase().includes(qq) || String(b.no).includes(qq))
      .sort((a, b) => (a.date === b.date ? (b.createdAt || 0) - (a.createdAt || 0) : a.date < b.date ? 1 : -1));
  }, [s.bills, s.payments, type, status, q]);

  const toggle = (id) => setSel((x) => (x.includes(id) ? x.filter((i) => i !== id) : [...x, id]));
  const selBills = sel.map(billById).filter(Boolean);
  const sum = selBills.reduce((t, b) => t + billStatus(b).total, 0);

  return (
    <div class="screen">
      <TopBar title="Bills" sub={`${s.bills.length} bills`} onBack={false} right={
        <button class="text-btn" onClick={() => { setSelecting(!selecting); setSel([]); }}>{selecting ? 'Done' : 'Select'}</button>
      } />
      <div class="pad stack-s">
        <label class="search"><Icon n="search" s={18} /><input placeholder="Search party or bill no." value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
        <Seg value={type} onChange={setType} options={[['all', 'All'], ['K', 'Kachcha'], ['P', 'GST']]} />
        <Seg value={status} onChange={setStatus} options={[['all', 'Any status'], ['due', 'Udhaar / due'], ['paid', 'Paid']]} />
        {selecting && <p class="hint">Tap bills to pick them for a ledger or a combined PDF.</p>}
      </div>
      <div class="slips">
        {list.map((b) => <Slip b={b} selecting={selecting} selected={sel.includes(b.id)} onToggle={toggle} />)}
        {!list.length && <Empty text={s.bills.length ? 'No bills match this filter.' : 'No bills yet. Make the first one with the + button.'} />}
      </div>
      {selecting && sel.length > 0 && (
        <div class="action-bar">
          <div class="action-sum"><b>{sel.length} selected</b><span>₹{money(sum)}</span></div>
          <button class="btn ghost" onClick={() => setSheet('bills')}>Bills PDF</button>
          <button class="btn primary" onClick={() => setSheet('ledger')}><Icon n="ledger" s={18} />Ledger</button>
        </div>
      )}
      {sheet === 'ledger' && <LedgerSheet billIds={sel} onClose={() => setSheet(null)} />}
      {sheet === 'bills' && <BillsPdfSheet billIds={sel} onClose={() => setSheet(null)} />}
    </div>
  );
}

function BillsPdfSheet({ billIds, onClose }) {
  const bills = billIds.map(billById).filter(Boolean).sort((a, b) => (a.date < b.date ? -1 : 1));
  const run = async (mode) => {
    try {
      busy('Making PDF…');
      const b64 = await makePdf(<>{bills.map((b) => <Paper bill={b} />)}</>, (i, n) => busy(`Making PDF… page ${i} of ${n}`));
      const name = `Bills_${bills[0]?.partyName || 'party'}_${dmy(today())}.pdf`;
      const pids = [...new Set(bills.map((b) => b.partyId))];
      if (mode === 'wa') await whatsappFile(b64, name, 'application/pdf', `${bills.length} bills`, pids.length === 1 ? partyById(pids[0])?.mobile : '');
      else if (mode === 'share') await shareFile(b64, name, 'application/pdf');
      else toast('Saved to ' + (await saveFile(b64, name, 'application/pdf')));
      onClose();
    } catch (e) { toast(e.message || String(e), 'err'); } finally { busy(null); }
  };
  return (
    <Sheet title={`${bills.length} bills in one PDF`} onClose={onClose} footer={
      <div class="row gap"><button class="btn ghost" onClick={() => run('save')} aria-label="Save to phone"><Icon n="save" s={18} /></button><button class="btn ghost" onClick={() => run('share')} aria-label="Share to other apps"><Icon n="share" s={18} /></button><button class="btn whatsapp grow big" onClick={() => run('wa')}><Icon n="wa" s={20} />WhatsApp</button></div>
    }>
      <p class="hint">Each bill gets its own A4 page, oldest first.</p>
    </Sheet>
  );
}

export const Empty = ({ text, children }) => <div class="empty"><p>{text}</p>{children}</div>;

// ---------------- view ----------------
export function PaperPreview({ bill }) {
  const ref = useRef();
  const [scale, setScale] = useState(0.45);
  useEffect(() => {
    const el = ref.current;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / 794));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const inner = useRef();
  const [h, setH] = useState(1123);
  useEffect(() => { if (inner.current) setH(inner.current.offsetHeight); });
  return (
    <div class="preview" ref={ref} style={{ height: h * scale + 'px' }}>
      <div class="preview-inner" ref={inner} style={{ transform: `scale(${scale})` }}><Paper bill={bill} /></div>
    </div>
  );
}

export function BillView({ id }) {
  useStore();
  const b = billById(id);
  const [sheet, setSheet] = useState(null);
  if (!b) return <div class="screen"><TopBar title="Bill" /><Empty text="This bill was deleted." /></div>;
  const st = billStatus(b);
  const pays = state.payments.filter((p) => p.billId === b.id).sort((x, y) => (x.date < y.date ? -1 : 1));
  const fileName = `${b.type === 'P' ? 'Invoice' : 'Bill'}_${b.no}_${b.partyName || ''}.pdf`;

  const pdf = async (mode) => {
    try {
      busy('Making PDF…');
      const b64 = await makePdf(<Paper bill={b} />);
      const firm = state.settings.firm.name;
      const msg = `${b.type === 'P' ? firm + ' — Tax Invoice' : 'Bill'} No. ${b.no}, dated ${dmy(b.date)}\nAmount: ₹${money(st.total, b.type === 'P')}` + (st.due > 0 && st.paid > 0 ? `\nReceived: ₹${money(st.paid)}\nBalance: ₹${money(st.due)}` : '');
      if (mode === 'wa') await whatsappFile(b64, fileName, 'application/pdf', msg, partyById(b.partyId)?.mobile);
      else if (mode === 'share') await shareFile(b64, fileName, 'application/pdf', msg);
      else toast('Saved to ' + (await saveFile(b64, fileName, 'application/pdf')));
    } catch (e) { toast(e.message || String(e), 'err'); } finally { busy(null); }
  };
  const remove = async () => {
    const extra = pays.length ? ` Its ${pays.length} payment record(s) will stay in the party ledger as general payments.` : '';
    if (!(await confirm('Delete this bill?', `${typeName(b.type)} bill ${b.no} for ${b.partyName} will be removed.${extra}`, 'Delete bill', true))) return;
    for (const p of pays) await put('payments', { ...p, billId: null, note: [p.note, `was for bill ${b.no}`].filter(Boolean).join(' · ') });
    await del('bills', b.id);
    toast('Bill deleted');
    back();
  };

  return (
    <div class="screen has-bar">
      <TopBar title={`${typeName(b.type)} bill ${b.no}`} sub={`${b.partyName} · ${nice(b.date)}`} right={
        <button class="icon-btn" onClick={() => go('bill-edit', { id: b.id })} aria-label="Edit bill"><Icon n="edit" /></button>
      } />
      <div class="pad stack">
        <div class="status-card">
          <div><span class="lbl">Bill total</span><b class="big">₹{money(st.total, b.type === 'P')}</b></div>
          <div class="status-split">
            <div><span class="lbl">Received</span><b class="ok">₹{money(st.paid)}</b></div>
            <div><span class="lbl">Balance</span><b class={st.due > 0 ? 'due' : 'ok'}>₹{money(st.due)}</b></div>
          </div>
        </div>
        <PaperPreview bill={b} />

        <section class="card">
          <div class="card-head"><h3>Payments for this bill</h3><button class="text-btn" onClick={() => setSheet({ k: 'pay' })}>+ Add</button></div>
          {pays.length ? pays.map((p) => (
            <button class="row-btn" onClick={() => setSheet({ k: 'pay', p })}>
              <span><b>₹{money(p.amount)}</b><span class="muted"> · {p.mode || 'Cash'}{p.note ? ' · ' + p.note : ''}</span></span>
              <span class="muted">{dmy(p.date)}</span>
            </button>
          )) : <p class="hint">No payment recorded. If the party pays later or in instalments, add each payment here.</p>}
        </section>

        <div class="row gap wrap">
          <button class="btn ghost grow" onClick={() => pdf('save')}><Icon n="save" s={18} />Save PDF to phone</button>
          <button class="btn ghost grow" onClick={() => pdf('share')}><Icon n="share" s={18} />Other apps</button>
        </div>
        <div class="row gap wrap">
          <button class="btn ghost grow" onClick={() => go('bill-edit', { copyFrom: b.id })}><Icon n="copy" s={18} />Copy as new</button>
          <button class="btn ghost grow" onClick={() => go('party', { id: b.partyId })}><Icon n="users" s={18} />Party ledger</button>
          <button class="btn danger-ghost grow" onClick={remove}><Icon n="trash" s={18} />Delete</button>
        </div>
      </div>
      <div class="action-bar">
        <button class="btn ghost" onClick={() => setSheet({ k: 'pay' })}><Icon n="rupee" s={18} />Payment</button>
        <button class="btn ghost" onClick={() => pdf('share')} aria-label="Share PDF to other apps"><Icon n="share" s={18} /></button>
        <button class="btn whatsapp grow" onClick={() => pdf('wa')}><Icon n="wa" s={20} />WhatsApp</button>
      </div>
      {sheet?.k === 'pay' && <PaymentSheet partyId={b.partyId} billId={b.id} payment={sheet.p} onClose={() => setSheet(null)} />}
    </div>
  );
}

// ---------------- editor ----------------
const blankLine = () => ({ key: uid(), itemId: '', desc: '', lot: '', qty: '', rate: '', hsn: '' });

export function BillEdit({ id, type: newType, partyId, copyFrom }) {
  useStore();
  const existing = id ? billById(id) : null;
  const [b, setB] = useState(() => {
    if (existing) return JSON.parse(JSON.stringify(existing));
    const src = copyFrom ? billById(copyFrom) : null;
    const t = src?.type || newType || 'K';
    const p = partyById(src?.partyId || partyId);
    return {
      type: t,
      no: nextNo(t),
      date: today(),
      partyId: p?.id || '',
      partyName: p?.name || '',
      place: p?.place || '',
      gstin: p?.gstin || '',
      address: p?.address || '',
      lines: src ? src.lines.map((l) => ({ ...l, key: uid() })) : [blankLine()],
      cartage: src?.cartage || '',
      transport: src?.transport || '',
      gstRate: src?.gstRate ?? state.settings.gstRate,
      igst: src?.igst ?? isInterState(p?.gstin),
      terms: src?.terms || '',
      deliveryNote: '', supplierRef: '', otherRef: '', note: '',
    };
  });
  const [recv, setRecv] = useState({ amount: '', mode: 'Cash' });
  const [errs, setErrs] = useState({});
  const set = (patch) => setB((x) => ({ ...x, ...patch }));
  const setLine = (i, patch) => setB((x) => ({ ...x, lines: x.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));
  const t = totals(b);
  const isK = b.type === 'K';

  const switchType = (ty) => { if (ty === b.type) return; set({ type: ty, no: nextNo(ty), igst: isInterState(b.gstin) }); };

  const save = async () => {
    const e = {};
    if (!b.partyName.trim()) e.party = 'Enter the party name.';
    if (!t.lines.length || !t.lines.some((l) => num(l.qty) > 0)) e.lines = 'Add at least one item with a quantity.';
    if (!isK && b.gstin && !gstinOk(b.gstin)) e.gstin = 'This GSTIN does not look right (15 characters, like 23ABCDE1234F1Z5).';
    if (state.bills.some((x) => x.type === b.type && String(x.no) === String(b.no) && x.id !== b.id)) e.no = `${typeName(b.type)} bill ${b.no} already exists.`;
    setErrs(e);
    if (Object.keys(e).length) { toast(Object.values(e)[0], 'err'); return; }

    // party: link to existing or create
    let party = partyById(b.partyId);
    if (!party || party.name.trim().toLowerCase() !== b.partyName.trim().toLowerCase()) {
      party = state.parties.find((p) => p.name.trim().toLowerCase() === b.partyName.trim().toLowerCase());
    }
    if (!party) party = await put('parties', { name: b.partyName.trim(), place: b.place, gstin: (b.gstin || '').toUpperCase(), address: b.address, mobile: '', opening: 0 });
    else if ((!party.gstin && b.gstin) || (!party.place && b.place) || (!party.address && b.address)) {
      party = await put('parties', { ...party, gstin: party.gstin || b.gstin.toUpperCase(), place: party.place || b.place, address: party.address || b.address });
    }
    const lines = t.lines.map(({ key, ...l }) => {
      const it = itemById(l.itemId);
      return { ...l, itemName: it?.name || l.itemName || '', hsn: l.hsn || it?.hsn || '', per: l.per || it?.unit || state.settings.unit };
    });
    const rec = await put('bills', { ...b, partyId: party.id, partyName: party.name, gstin: (b.gstin || '').toUpperCase(), lines });
    // bump counters
    const key = b.type === 'K' ? 'nextK' : 'nextP';
    if (num(b.no) >= state.settings[key]) {
      await saveSettings({ [key]: num(b.no) + 1 });
    }
    if (!existing && num(recv.amount) > 0) {
      await put('payments', { partyId: party.id, billId: rec.id, date: b.date, amount: num(recv.amount), mode: recv.mode, note: 'Received with bill' });
    }
    toast(existing ? 'Bill updated' : 'Bill saved');
    if (existing) back(); else replace('bill', { id: rec.id });
  };

  return (
    <div class="screen has-bar editor">
      <TopBar title={existing ? `Edit bill ${b.no}` : 'New bill'} sub={isK ? 'Kachcha — yellow book' : 'Pakka — GST tax invoice'} />
      <div class="pad stack">
        {!existing && <Seg value={b.type} onChange={switchType} options={[['K', 'Kachcha bill'], ['P', 'GST bill']]} />}

        <section class={'card form ' + (isK ? 'tint-k' : 'tint-p')}>
          <div class="grid2">
            <Field label={isK ? 'S.No.' : 'Invoice No.'} hint={errs.no}><NumInput value={b.no} onInput={(v) => set({ no: v })} /></Field>
            <Field label="Date"><Input type="date" value={b.date} onInput={(v) => set({ date: v })} /></Field>
          </div>
          <PartyPicker b={b} set={set} err={errs.party} />
          {isK ? (
            <div class="grid2">
              <Field label="Place"><Input value={b.place} onInput={(v) => set({ place: v })} /></Field>
              <Field label="GSTIN (optional)"><Input value={b.gstin} onInput={(v) => set({ gstin: v.toUpperCase() })} autocapitalize="characters" /></Field>
            </div>
          ) : (
            <>
              <Field label="Buyer address"><Input value={b.address} onInput={(v) => set({ address: v })} placeholder="Town, district" /></Field>
              <Field label="Buyer GSTIN" hint={errs.gstin || stateHint(b.gstin)}>
                <Input value={b.gstin} onInput={(v) => { v = v.toUpperCase().trim(); set({ gstin: v, igst: isInterState(v) }); }} autocapitalize="characters" maxLength={15} placeholder="23ABCDE1234F1Z5" />
              </Field>
            </>
          )}
        </section>

        <section class="lines">
          <div class="card-head"><h3>Items</h3><span class="muted">{t.lines.length} line{t.lines.length === 1 ? '' : 's'} · {qty(t.qtySum)} kg</span></div>
          {errs.lines && <p class="err">{errs.lines}</p>}
          {b.lines.map((l, i) => (
            <LineCard l={l} i={i} bill={b} isK={isK} setLine={setLine}
              onRemove={b.lines.length > 1 ? () => set({ lines: b.lines.filter((_, j) => j !== i) }) : null} />
          ))}
          <button class="btn add-line" onClick={() => set({ lines: [...b.lines, { ...blankLine(), itemId: b.lines[b.lines.length - 1]?.itemId || '', rate: b.lines[b.lines.length - 1]?.rate || '' }] })}>
            <Icon n="plus" s={18} />Add another line
          </button>
        </section>

        <section class="card form">
          {isK ? (
            <>
              <div class="grid2">
                <Field label="Cartage / hammali ₹"><NumInput value={b.cartage} onInput={(v) => set({ cartage: v })} /></Field>
                <Field label="Transport by"><Input value={b.transport} onInput={(v) => set({ transport: v })} placeholder="Vehicle no." /></Field>
              </div>
              <Field label="Note on bill (optional)"><Input value={b.note} onInput={(v) => set({ note: v })} /></Field>
            </>
          ) : (
            <>
              <div class="grid2">
                <Field label="GST rate %"><NumInput value={b.gstRate} onInput={(v) => set({ gstRate: v })} /></Field>
                <Field label="Freight ₹ (taxable)"><NumInput value={b.cartage} onInput={(v) => set({ cartage: v })} /></Field>
              </div>
              <Toggle label="IGST (other state buyer)" hint={b.igst ? `IGST ${num(b.gstRate)}% will be charged` : `CGST ${num(b.gstRate) / 2}% + SGST ${num(b.gstRate) / 2}%`} checked={!!b.igst} onChange={(v) => set({ igst: v })} />
              <div class="grid2">
                <Field label="Mode / terms of payment"><Input value={b.terms} onInput={(v) => set({ terms: v })} placeholder="Credit 15 days" /></Field>
                <Field label="Delivery note"><Input value={b.deliveryNote} onInput={(v) => set({ deliveryNote: v })} /></Field>
                <Field label="Supplier's ref."><Input value={b.supplierRef} onInput={(v) => set({ supplierRef: v })} /></Field>
                <Field label="Other reference / vehicle"><Input value={b.otherRef} onInput={(v) => set({ otherRef: v })} /></Field>
              </div>
            </>
          )}
        </section>

        {!existing && (
          <section class="card form">
            <div class="card-head"><h3>Money received now</h3></div>
            <p class="hint">Leave empty for udhaar. Later payments can be added from the bill or the party.</p>
            <div class="grid2">
              <Field label="Amount ₹"><NumInput value={recv.amount} onInput={(v) => setRecv({ ...recv, amount: v })} /></Field>
              <Field label="Mode">
                <select class="input" value={recv.mode} onChange={(e) => setRecv({ ...recv, mode: e.currentTarget.value })}>
                  {['Cash', 'UPI', 'Bank transfer', 'Cheque'].map((m) => <option>{m}</option>)}
                </select>
              </Field>
            </div>
            {t.total > 0 && <button class="text-btn" onClick={() => setRecv({ ...recv, amount: String(t.total) })}>Full amount received (₹{money(t.total)})</button>}
          </section>
        )}

        <section class="card totals">
          {isK ? (
            <>
              <div class="tot-row"><span>Total</span><b>₹{money(t.sub)}</b></div>
              {t.cartage ? <div class="tot-row"><span>Cartage / hammali</span><b>₹{money(t.cartage)}</b></div> : null}
            </>
          ) : (
            <>
              <div class="tot-row"><span>Taxable value</span><b>₹{money2(t.taxable)}</b></div>
              {b.igst ? <div class="tot-row"><span>IGST {num(b.gstRate)}%</span><b>₹{money2(t.igst)}</b></div> : (
                <><div class="tot-row"><span>CGST {num(b.gstRate) / 2}%</span><b>₹{money2(t.cgst)}</b></div>
                  <div class="tot-row"><span>SGST {num(b.gstRate) / 2}%</span><b>₹{money2(t.sgst)}</b></div></>
              )}
              {t.roundOff ? <div class="tot-row"><span>Round off</span><b>₹{money2(t.roundOff)}</b></div> : null}
            </>
          )}
        </section>
      </div>
      <div class="action-bar">
        <div class="action-sum"><span>{isK ? 'G. Total' : 'Invoice total'}</span><b class="grand">₹{money(t.total, !isK)}</b></div>
        <button class="btn primary big" onClick={save}><Icon n="check" s={20} />Save bill</button>
      </div>
    </div>
  );
}

const isInterState = (g) => !!(g && g.length >= 2 && /^\d\d/.test(g) && g.slice(0, 2) !== state.settings.firm.stateCode);
const stateHint = (g) => {
  if (!g || g.length < 2) return 'Leave empty for an unregistered buyer.';
  const st = GST_STATES[g.slice(0, 2)];
  return st ? `${st}${isInterState(g) ? ' — other state, IGST applies' : ' — same state, CGST + SGST'}` : '';
};

function PartyPicker({ b, set, err }) {
  const s = useStore();
  const [open, setOpen] = useState(false);
  const q = b.partyName.trim().toLowerCase();
  const matches = s.parties.filter((p) => !q || p.name.toLowerCase().includes(q)).slice(0, 6);
  const exact = s.parties.some((p) => p.name.toLowerCase() === q);
  const pick = (p) => {
    set({ partyId: p.id, partyName: p.name, place: p.place || b.place, gstin: p.gstin || '', address: p.address || '', igst: isInterState(p.gstin) });
    setOpen(false);
  };
  return (
    <div class="picker">
      <Field label={b.type === 'K' ? 'M/s (party)' : 'Buyer'} hint={err || (q && !exact ? 'New party — will be added to your list.' : '')}>
        <Input value={b.partyName} onInput={(v) => { set({ partyName: v, partyId: '' }); setOpen(true); }}
          onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 180)} placeholder="Type or pick a party" autocomplete="off" />
      </Field>
      {open && matches.length > 0 && !exact && (
        <div class="picker-list">
          {matches.map((p) => (
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)}>
              <b>{p.name}</b><span class="muted">{[p.place, p.gstin].filter(Boolean).join(' · ')}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function LineCard({ l, i, bill, isK, setLine, onRemove }) {
  const s = useStore();
  const items = s.items.filter((x) => x.active !== false || x.id === l.itemId);
  const pickItem = (it) => setLine(i, { itemId: it.id, rate: l.rate || String(it.rate || ''), hsn: it.hsn || '' });
  const amt = lineAmount(bill, l);
  return (
    <div class="line">
      <div class="line-top">
        <span class="line-n">{i + 1}</span>
        <div class="chips wrap" role="radiogroup" aria-label="Item">
          {items.map((it) => (
            <button type="button" role="radio" aria-checked={l.itemId === it.id} class={'chip-btn' + (l.itemId === it.id ? ' on' : '')} onClick={() => pickItem(it)}>
              {it.name}{it.nameHi ? <span class="hi"> {it.nameHi}</span> : null}
            </button>
          ))}
        </div>
        {onRemove && <button class="icon-btn sm" onClick={onRemove} aria-label={`Remove line ${i + 1}`}><Icon n="x" s={18} /></button>}
      </div>
      <Field label="Size / gauge / detail"><Input value={l.desc} onInput={(v) => setLine(i, { desc: v })} placeholder={isK ? 'e.g. 900 ग्रा. 870' : 'e.g. G.P 800 gm'} /></Field>
      <div class={isK ? 'grid4' : 'grid3'}>
        {isK && <Field label="Lot No."><NumInput value={l.lot} onInput={(v) => setLine(i, { lot: v })} /></Field>}
        <Field label="Qty (kg)"><NumInput value={l.qty} onInput={(v) => setLine(i, { qty: v })} /></Field>
        <Field label="Rate ₹"><NumInput value={l.rate} onInput={(v) => setLine(i, { rate: v })} /></Field>
        <div class="field"><span class="field-label">Amount</span><span class="amt">₹{money(amt, !isK)}</span></div>
      </div>
      {!isK && (
        <div class="grid2">
          <Field label="HSN code"><Input value={l.hsn} onInput={(v) => setLine(i, { hsn: v })} inputMode="numeric" /></Field>
          <Field label="Per"><Input value={l.per || itemById(l.itemId)?.unit || state.settings.unit} onInput={(v) => setLine(i, { per: v })} /></Field>
        </div>
      )}
    </div>
  );
}
