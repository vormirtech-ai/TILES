import { useMemo, useState } from 'preact/hooks';
import { state, useStore, put, del, saveSettings, exportData, importData } from '../db.js';
import { billStatus, partyBalance } from '../calc.js';
import { money, today, num, dmy, nice } from '../util.js';
import { TopBar, Icon, Field, Input, NumInput, Toggle, Seg, Sheet, go, tab, toast, confirm, busy } from '../ui.jsx';
import { Slip, Empty } from './bills.jsx';
import { shareFile, saveFile, textToB64, isNative } from '../native.js';

// ---------------- home ----------------
export function HomeScreen() {
  const s = useStore();
  const t = today();
  const month = t.slice(0, 7);
  const stats = useMemo(() => {
    let day = 0, mon = 0, dayK = 0, dayP = 0;
    for (const b of s.bills) {
      const tot = billStatus(b).total;
      if (b.date === t) { day += tot; b.type === 'K' ? dayK++ : dayP++; }
      if (b.date.startsWith(month)) mon += tot;
    }
    const recvToday = s.payments.filter((p) => p.date === t).reduce((x, p) => x + num(p.amount), 0);
    const udhaar = s.parties.reduce((x, p) => x + Math.max(0, partyBalance(p.id)), 0);
    return { day, mon, dayK, dayP, recvToday, udhaar };
  }, [s.bills, s.payments, s.parties]);
  const recent = [...s.bills].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 6);
  const topDue = s.parties.map((p) => ({ p, bal: partyBalance(p.id) })).filter((x) => x.bal > 0).sort((a, b) => b.bal - a.bal).slice(0, 4);

  return (
    <div class="screen">
      <header class="home-head">
        <div class="home-firm">{s.settings.firm.name}</div>
        <div class="home-date">{nice(t)}</div>
      </header>
      <div class="pad stack">
        <div class="new-bills">
          <button class="newbill k" onClick={() => go('bill-edit', { type: 'K' })}>
            <span class="newbill-title">Kachcha bill</span>
            <span class="newbill-sub">Yellow book · next S.No. {s.settings.nextK}</span>
            <span class="newbill-plus"><Icon n="plus" s={26} /></span>
          </button>
          <button class="newbill p" onClick={() => go('bill-edit', { type: 'P' })}>
            <span class="newbill-title">GST bill</span>
            <span class="newbill-sub">Tax invoice · next No. {String(s.settings.nextP).padStart(3, '0')}</span>
            <span class="newbill-plus"><Icon n="plus" s={26} /></span>
          </button>
        </div>

        <div class="today">
          <div class="today-main">
            <span class="lbl">Sales today</span>
            <b class="huge">₹{money(stats.day)}</b>
            <span class="muted">{stats.dayK} kachcha · {stats.dayP} GST · received ₹{money(stats.recvToday)}</span>
          </div>
          <div class="today-side">
            <button class="mini-stat" onClick={() => tab('parties')}><span class="lbl">Udhaar to collect</span><b class="due">₹{money(stats.udhaar)}</b></button>
            <div class="mini-stat"><span class="lbl">This month</span><b>₹{money(stats.mon)}</b></div>
          </div>
        </div>

        {topDue.length > 0 && (
          <section class="card flush">
            <div class="card-head pad-x"><h3>Biggest udhaar</h3><button class="text-btn" onClick={() => tab('parties')}>All parties</button></div>
            {topDue.map(({ p, bal }) => (
              <button class="party-row" onClick={() => go('party', { id: p.id })}>
                <span class="avatar" aria-hidden="true">{p.name.charAt(0).toUpperCase()}</span>
                <span class="grow"><b>{p.name}</b><span class="muted">{p.place || ' '}</span></span>
                <span class="bal due">₹{money(bal)}</span>
              </button>
            ))}
          </section>
        )}

        <section>
          <div class="card-head"><h3>Recent bills</h3>{s.bills.length > 0 && <button class="text-btn" onClick={() => tab('bills')}>All bills</button>}</div>
          <div class="slips flat">
            {recent.map((b) => <Slip b={b} />)}
            {!recent.length && <Empty text="Your bills will show here. Start with a Kachcha or GST bill above." />}
          </div>
        </section>
      </div>
    </div>
  );
}

// ---------------- items ----------------
export function ItemsScreen() {
  const s = useStore();
  const [edit, setEdit] = useState(null);
  return (
    <div class="screen">
      <TopBar title="Items" sub="What you manufacture and sell" onBack={false} right={<button class="text-btn" onClick={() => setEdit({})}>+ Add</button>} />
      <div class="list pad-top">
        {s.items.map((it) => {
          const used = s.bills.reduce((n, b) => n + b.lines.filter((l) => l.itemId === it.id).reduce((q, l) => q + num(l.qty), 0), 0);
          return (
            <button class={'item-row' + (it.active === false ? ' off' : '')} onClick={() => setEdit(it)}>
              <span class="grow"><b>{it.name}{it.nameHi ? <span class="hi"> {it.nameHi}</span> : null}</b>
                <span class="muted">HSN {it.hsn || '—'} · sold {money(used)} {it.unit || 'Kg'}{it.active === false ? ' · hidden' : ''}</span></span>
              <span class="item-rate"><b>₹{money(it.rate)}</b><span class="muted">per {it.unit || 'Kg'}</span></span>
            </button>
          );
        })}
        {!s.items.length && <Empty text="Add the items you make, like Bottom, Patti, Angle." />}
      </div>
      <p class="hint pad">Rates here fill in automatically on new bills. You can still change the rate on any bill.</p>
      {edit && <ItemSheet item={edit.id ? edit : null} onClose={() => setEdit(null)} />}
    </div>
  );
}

function ItemSheet({ item, onClose }) {
  const [it, setIt] = useState(() => item ? { ...item } : { name: '', nameHi: '', hsn: '', rate: '', unit: 'Kg', active: true });
  const set = (k) => (v) => setIt({ ...it, [k]: v });
  const save = async () => {
    if (!it.name.trim()) { toast('Enter the item name.', 'err'); return; }
    await put('items', { ...it, name: it.name.trim(), rate: num(it.rate) });
    toast(item ? 'Item updated' : 'Item added');
    onClose();
  };
  const remove = async () => {
    const used = state.bills.some((b) => b.lines.some((l) => l.itemId === item.id));
    if (used) { await put('items', { ...it, active: false }); toast('Item is used in bills, so it was hidden instead.'); onClose(); return; }
    if (!(await confirm('Delete item?', `${item.name} will be removed.`, 'Delete', true))) return;
    await del('items', item.id); onClose();
  };
  return (
    <Sheet title={item ? 'Edit item' : 'New item'} onClose={onClose} footer={
      <div class="row gap">
        {item && <button class="btn danger-ghost" onClick={remove} aria-label="Delete item"><Icon n="trash" s={18} /></button>}
        <button class="btn primary grow big" onClick={save}><Icon n="check" s={20} />Save item</button>
      </div>
    }>
      <div class="stack-s">
        <div class="grid2">
          <Field label="Name (English)" hint="Printed on GST bill"><Input value={it.name} onInput={set('name')} /></Field>
          <Field label="Name (Hindi)" hint="Printed on kachcha bill"><Input value={it.nameHi} onInput={set('nameHi')} /></Field>
        </div>
        <div class="grid3">
          <Field label="Rate ₹"><NumInput value={it.rate} onInput={set('rate')} /></Field>
          <Field label="Unit"><Input value={it.unit} onInput={set('unit')} /></Field>
          <Field label="HSN"><Input value={it.hsn} onInput={set('hsn')} inputMode="numeric" /></Field>
        </div>
        {item && <Toggle label="Show in new bills" checked={it.active !== false} onChange={(v) => setIt({ ...it, active: v })} />}
      </div>
    </Sheet>
  );
}

// ---------------- more / settings / backup ----------------
export function MoreScreen() {
  const s = useStore();
  const st = s.settings;
  const [firmOpen, setFirmOpen] = useState(false);
  const counts = `${s.bills.length} bills · ${s.parties.length} parties · ${s.payments.length} payments`;

  const backupName = () => `StarBilling_backup_${today()}_${new Date().toTimeString().slice(0, 5).replace(':', '')}.json`;
  const doSave = async () => {
    try { const loc = await saveFile(JSON.stringify(exportData()), backupName(), 'application/json', { text: true }); await saveSettings({ lastBackup: new Date().toISOString() }); toast('Backup saved: ' + loc); }
    catch (e) { toast('Could not save: ' + (e.message || e), 'err'); }
  };
  const doShare = async () => {
    try { await shareFile(textToB64(JSON.stringify(exportData())), backupName(), 'application/json', 'Star Billing backup'); await saveSettings({ lastBackup: new Date().toISOString() }); }
    catch (e) { toast(e.message || String(e), 'err'); }
  };
  const doRestore = async (file) => {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const n = `${data.bills?.length || 0} bills, ${data.parties?.length || 0} parties, ${data.payments?.length || 0} payments`;
      if (!(await confirm('Restore this backup?', `Everything now in the app will be replaced with the backup (${n}, saved ${data.exportedAt ? nice(data.exportedAt.slice(0, 10)) : 'unknown date'}).`, 'Replace and restore', true))) return;
      busy('Restoring…');
      await importData(data);
      toast('Backup restored');
    } catch (e) { toast(e instanceof SyntaxError ? 'This file is not a valid backup.' : (e.message || String(e)), 'err'); }
    finally { busy(null); }
  };

  return (
    <div class="screen">
      <TopBar title="More" sub="Firm, bill settings, backup" onBack={false} />
      <div class="pad stack">
        <section class="card">
          <div class="card-head"><h3>Firm details</h3><button class="text-btn" onClick={() => setFirmOpen(true)}>Edit</button></div>
          <div class="firm-card">
            <b>{st.firm.name}</b>
            <span>GSTIN {st.firm.gstin || '—'}</span>
            <span>{st.firm.address}</span>
            <span>Mob. {st.firm.mobile}</span>
            <span>{st.firm.bankName} · IFSC {st.firm.ifsc} · A/c {st.firm.acNo}</span>
          </div>
        </section>

        <section class="card form">
          <div class="card-head"><h3>Bill numbers and GST</h3></div>
          <div class="grid3">
            <Field label="Next kachcha S.No."><NumInput value={st.nextK} onInput={(v) => saveSettings({ nextK: num(v) })} /></Field>
            <Field label="Next GST invoice"><NumInput value={st.nextP} onInput={(v) => saveSettings({ nextP: num(v) })} /></Field>
            <Field label="GST %"><NumInput value={st.gstRate} onInput={(v) => saveSettings({ gstRate: num(v) })} /></Field>
          </div>
          <Toggle label="Round GST bill total to rupees" checked={st.roundPakka} onChange={(v) => saveSettings({ roundPakka: v })} />
        </section>

        <section class="card form">
          <div class="card-head"><h3>Kachcha bill look</h3></div>
          <Toggle label="Yellow paper colour" hint="Like the yellow bill book. Turn off to save printer ink." checked={st.kachchaYellow} onChange={(v) => saveSettings({ kachchaYellow: v })} />
          <Toggle label="Print firm name on kachcha bill" checked={st.kachchaShowFirm} onChange={(v) => saveSettings({ kachchaShowFirm: v })} />
          <Toggle label="Round each line to whole rupees" checked={st.roundKachcha} onChange={(v) => saveSettings({ roundKachcha: v })} />
          <div class="field"><span class="field-label">Item names on kachcha bill</span>
            <Seg value={st.kachchaLang === 'en' ? 'en' : 'hi'} onChange={(v) => saveSettings({ kachchaLang: v })} options={[['hi', 'Hindi (बॉटम)'], ['en', 'English (Bottom)']]} />
          </div>
          <Toggle label="Firm name on ledger PDF" checked={st.ledgerShowFirm} onChange={(v) => saveSettings({ ledgerShowFirm: v })} />
        </section>

        <section class="card form backup">
          <div class="card-head"><h3>Backup and restore</h3></div>
          <p class="hint">All data stays on this phone. {counts}.<br />
            Last backup: <b>{st.lastBackup ? `${nice(st.lastBackup.slice(0, 10))}, ${new Date(st.lastBackup).toTimeString().slice(0, 5)}` : 'never'}</b>
            {isNative() && <><br />An automatic copy is also kept at Documents/StarBilling/auto-backup.json and refreshed after every change.</>}
          </p>
          <button class="btn primary full" onClick={doSave}><Icon n="save" s={18} />Save backup to phone</button>
          <button class="btn ghost full" onClick={doShare}><Icon n="share" s={18} />Send backup to WhatsApp / Drive</button>
          <label class="btn ghost full file-btn">
            <Icon n="restore" s={18} />Restore from backup file
            <input type="file" accept="application/json,.json,*/*" onChange={(e) => { doRestore(e.currentTarget.files[0]); e.currentTarget.value = ''; }} />
          </label>
          <p class="hint">Before you uninstall the app or change phones, send a backup to yourself. Uninstalling deletes the app's data.</p>
        </section>
        <p class="hint center">Star Billing 1.0.1 · works fully offline</p>
      </div>
      {firmOpen && <FirmSheet onClose={() => setFirmOpen(false)} />}
    </div>
  );
}

function FirmSheet({ onClose }) {
  const [f, setF] = useState({ ...state.settings.firm });
  const set = (k) => (v) => setF({ ...f, [k]: v });
  const save = async () => {
    await saveSettings({ firm: { ...f, gstin: (f.gstin || '').toUpperCase(), stateCode: (f.gstin || '').slice(0, 2) || f.stateCode } });
    toast('Firm details saved'); onClose();
  };
  return (
    <Sheet title="Firm details" onClose={onClose} footer={<button class="btn primary big full" onClick={save}><Icon n="check" s={20} />Save details</button>}>
      <div class="stack-s">
        <Field label="Firm name"><Input value={f.name} onInput={set('name')} /></Field>
        <Field label="GSTIN" hint="The first 2 digits decide CGST+SGST vs IGST."><Input value={f.gstin} onInput={(v) => set('gstin')(v.toUpperCase())} maxLength={15} /></Field>
        <Field label="Address"><textarea class="input" rows={3} value={f.address} onInput={(e) => set('address')(e.currentTarget.value)} /></Field>
        <Field label="Mobile numbers"><Input value={f.mobile} onInput={set('mobile')} /></Field>
        <Field label="Bank name"><Input value={f.bankName} onInput={set('bankName')} /></Field>
        <div class="grid2">
          <Field label="IFSC"><Input value={f.ifsc} onInput={(v) => set('ifsc')(v.toUpperCase())} /></Field>
          <Field label="Account no."><Input value={f.acNo} onInput={set('acNo')} inputMode="numeric" /></Field>
        </div>
        <Field label="Signatory line"><Input value={f.signatory} onInput={set('signatory')} /></Field>
      </div>
    </Sheet>
  );
}
