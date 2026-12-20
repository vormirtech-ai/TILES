// The printed bills. Same markup is used for on-screen preview and for the PDF.
import { totals, lineAmount, billStatus } from './calc.js';
import { state, itemById, partyById } from './db.js';
import { money, money2, qty, dmy, inWords, num, GST_STATES } from './util.js';

const itemLabel = (bill, l) => {
  const it = itemById(l.itemId);
  const useHi = bill.type === 'K' && state.settings.kachchaLang !== 'en';
  const base = it ? (useHi && it.nameHi ? it.nameHi : it.name) : (l.itemName || '');
  return [base, l.desc].filter(Boolean).join('  ');
};

export function Paper({ bill, copyLabel }) {
  return bill.type === 'K' ? <KachchaPaper bill={bill} /> : <PakkaPaper bill={bill} copyLabel={copyLabel} />;
}

export function KachchaPaper({ bill }) {
  const s = state.settings;
  const t = totals(bill);
  const party = partyById(bill.partyId);
  return (
    <div class={'paper k' + (s.kachchaYellow ? ' yellow' : '') + (t.lines.length > 10 ? ' dense' : '')}>
      {s.kachchaShowFirm && (
        <div class="k-firm">
          <div class="k-firm-name">{s.firm.name}</div>
          <div class="k-firm-sub">{s.firm.address}{s.firm.mobile ? ' · Mob. ' + s.firm.mobile : ''}</div>
        </div>
      )}
      <div class="k-doc">ESTIMATE</div>
      <div class="k-top">
        <div><span class="lbl">S.No.</span> <b class="k-no">{bill.no}</b></div>
        <div><span class="lbl">Date</span> <b class="hand">{dmy(bill.date)}</b></div>
      </div>
      <div class="k-field"><span class="lbl">M/s -</span><span class="hand kline">{bill.partyName || party?.name}</span></div>
      <div class="k-row2">
        <div class="k-field grow"><span class="lbl">Place -</span><span class="hand kline">{bill.place || party?.place}</span></div>
        <div class="k-field grow"><span class="lbl">GSTIN -</span><span class="hand kline">{bill.gstin || ''}</span></div>
      </div>

      <div class="k-table">
        <div class="k-cols k-head">
          <div class="pill">Description</div><div class="pill">Lot No.</div><div class="pill">Quantity</div><div class="pill">Rate</div><div class="pill">Amount</div>
        </div>
        <div class="k-cols k-body">
          <div class="box">{t.lines.map((l) => <div class="cell hand">{itemLabel(bill, l)}</div>)}</div>
          <div class="box c">{t.lines.map((l) => <div class="cell hand">{l.lot || ''}</div>)}</div>
          <div class="box c">{t.lines.map((l) => <div class="cell hand">{l.qty ? qty(l.qty) : ''}</div>)}</div>
          <div class="box c">{t.lines.map((l) => <div class="cell hand">{l.rate ? money(l.rate) : ''}</div>)}</div>
          <div class="box r">{t.lines.map((l) => <div class="cell hand">{money(lineAmount(bill, l))}</div>)}</div>
        </div>
      </div>

      <div class="k-foot">
        <div class="k-foot-l">
          <div class="k-field"><span class="lbl">In words -</span><span class="hand kline sm">{inWords(t.total)}</span></div>
          <div class="k-field"><span class="lbl">Transport By -</span><span class="hand kline">{bill.transport || ''}</span></div>
          {bill.note ? <div class="k-field"><span class="lbl">Note -</span><span class="hand kline sm">{bill.note}</span></div> : null}
        </div>
        <div class="k-foot-r">
          <div class="k-sum"><div class="pill">Total -</div><div class="pill v hand">{money(t.sub)}</div></div>
          <div class="k-sum"><div class="pill two">Cartage/<br />hammali</div><div class="pill v hand">{t.cartage ? money(t.cartage) : ''}</div></div>
          <div class="k-sum"><div class="pill">G. Total-</div><div class="pill v hand strong">{money(t.total)}</div></div>
        </div>
      </div>
      <div class="k-sign"><span>Customer Signature</span><span>Seal &amp; Signature</span></div>
    </div>
  );
}

export function PakkaPaper({ bill, copyLabel }) {
  const s = state.settings, f = s.firm;
  const t = totals(bill);
  const party = partyById(bill.partyId);
  const buyerState = (bill.gstin || '').slice(0, 2);
  return (
    <div class="paper p">
      <div class="p-frame">
        <div class="p-head">
          <div class="p-gstin">GSTIN- {f.gstin}</div>
          {copyLabel && <div class="p-copy">{copyLabel}</div>}
          {!copyLabel && <div class="p-copy">Original for Recipient</div>}
          <div class="p-title-tag">TAX INVOICE</div>
          <div class="p-name">{f.name}</div>
          <div class="p-addr">{f.address}</div>
          <div class="p-mob">Mob.- {f.mobile}   ·   State: {f.stateName || GST_STATES[f.stateCode]} ({f.stateCode})</div>
        </div>
        <div class="p-meta">
          <div class="p-buyer">
            <div class="lbl">Buyer -</div>
            <div class="p-buyer-name">{bill.partyName || party?.name}</div>
            {(bill.address || party?.address) && <div class="p-buyer-line">{bill.address || party?.address}</div>}
            {bill.gstin && <div class="p-buyer-line">G.S.T. <b>{bill.gstin}</b></div>}
            {(party?.mobile) && <div class="p-buyer-line">Mob. {party.mobile}</div>}
            <div class="p-buyer-line">Place of Supply: <b>{buyerState && GST_STATES[buyerState] ? `${GST_STATES[buyerState]} (${buyerState})` : `${f.stateName || GST_STATES[f.stateCode] || ''} (${f.stateCode})`}</b></div>
          </div>
          <div class="p-grid">
            <div><div class="lbl">Invoice No.</div><div class="p-inv">{String(bill.no).padStart(3, '0')}</div></div>
            <div><div class="lbl">Date</div><div class="p-val">{dmy(bill.date)}</div></div>
            <div><div class="lbl">Delivery Note</div><div class="p-val">{bill.deliveryNote || ''}</div></div>
            <div><div class="lbl">Mode/Terms of Payment</div><div class="p-val">{bill.terms || ''}</div></div>
            <div><div class="lbl">Supplier's Ref.</div><div class="p-val">{bill.supplierRef || ''}</div></div>
            <div><div class="lbl">Other Reference (S)</div><div class="p-val">{bill.otherRef || bill.transport || ''}</div></div>
          </div>
        </div>

        <div class="p-table">
          <div class="p-tr p-th">
            <div>S.No.</div><div>Description</div><div>HSN Code</div><div>Quantity</div><div>Rate</div><div>Per</div><div>Amount</div>
          </div>
          <div class="p-tbody">
            {t.lines.map((l, i) => {
              const it = itemById(l.itemId);
              return (
                <div class="p-tr">
                  <div class="c">{i + 1}</div>
                  <div class="desc">{it ? it.name : l.itemName}{l.desc ? <span class="spec">{l.desc}</span> : null}</div>
                  <div class="c">{l.hsn || it?.hsn || ''}</div>
                  <div class="r">{qty(l.qty)}</div>
                  <div class="r">{money2(l.rate)}</div>
                  <div class="c">{l.per || it?.unit || s.unit}</div>
                  <div class="r">{money2(lineAmount(bill, l))}</div>
                </div>
              );
            })}
            {t.freight ? (
              <div class="p-tr"><div /><div class="desc">Freight / Cartage</div><div /><div /><div /><div /><div class="r">{money2(t.freight)}</div></div>
            ) : null}
            <div class="p-tr p-filler"><div /><div /><div /><div /><div /><div /><div /></div>
          </div>
          <div class="p-tr p-taxable">
            <div /><div class="r">Taxable value</div><div /><div class="r">{qty(t.qtySum)}</div><div /><div /><div class="r">{money2(t.taxable)}</div>
          </div>
        </div>

        <div class="p-bottom">
          <div class="p-words">
            <div><span class="lbl">Amount (In Words) -</span> <b>{inWords(t.total)}</b></div>
            <div><span class="lbl">Tax Amount (In Words) -</span> {inWords(t.tax)}</div>
          </div>
          <div class="p-tax">
            {!bill.igst && <div class="p-tax-row"><span>CGST @ {t.rate / 2}%</span><b>{fmt3(t.cgst)}</b></div>}
            {!bill.igst && <div class="p-tax-row"><span>SGST @ {t.rate / 2}%</span><b>{fmt3(t.sgst)}</b></div>}
            <div class="p-tax-row"><span>IGST{bill.igst ? ` @ ${t.rate}%` : ''}</span><b>{bill.igst ? money2(t.igst) : ''}</b></div>
            {t.roundOff ? <div class="p-tax-row"><span>Round off</span><b>{money2(t.roundOff)}</b></div> : null}
            <div class="p-tax-row total"><span>Total -</span><b>{money2(t.total)}</b></div>
          </div>
        </div>

        <div class="p-end">
          <div class="p-decl">
            <div class="lbl">Declaration-</div>
            <div>We declare that this Bill shows the actual price of the goods described and that all particulars are true and correct.</div>
            <div class="p-bank">
              <b>{f.bankName}</b><br />IFSC Code- {f.ifsc}<br />A/c No.- {f.acNo}
            </div>
          </div>
          <div class="p-sign">
            <div>For- <b>{f.name}</b></div>
            <div class="p-sign-space" />
            <div class="p-sign-l">{f.signatory || 'Authorised Signatory'}</div>
            <div class="p-eoe">E. &amp; O.E.</div>
          </div>
        </div>
      </div>
      <div class="p-foot-note">This is a computer generated invoice.</div>
    </div>
  );
}

const fmt3 = (n) => {
  const v = Math.round(num(n) * 1000) / 1000;
  const s = v.toFixed(3);
  return s.endsWith('0') ? money2(v) : new Intl.NumberFormat('en-IN', { minimumFractionDigits: 3 }).format(v);
};

/** Ledger statement pages: rows are split so each page is a real A4. */
export function LedgerPages({ ledger, title, note, perPage = 22 }) {
  const s = state.settings, f = s.firm;
  const { party, rows } = ledger;
  const chunks = [];
  for (let i = 0; i < Math.max(rows.length, 1); i += perPage) chunks.push(rows.slice(i, i + perPage));
  const outstanding = ledger.outstanding;
  return chunks.map((chunk, pi) => (
    <div class="paper l">
      {pi === 0 && (
        <>
          {s.ledgerShowFirm ? (
            <div class="l-firm">
              <div class="l-firm-name">{f.name}</div>
              <div class="l-firm-sub">{f.address}</div>
              <div class="l-firm-sub">Mob. {f.mobile}{f.gstin ? <span style={{ marginLeft: '18px' }}>GSTIN {f.gstin}</span> : null}</div>
            </div>
          ) : null}
          <div class="l-title">{title || 'Account Statement'}</div>
          <div class="l-party">
            <div>
              <div class="lbl">Party</div>
              <div class="l-party-name">{party?.name}</div>
              <div class="l-sub">{[party?.place, party?.mobile && 'Mob. ' + party.mobile, party?.gstin && 'GSTIN ' + party.gstin].filter(Boolean).join('   ')}</div>
            </div>
            <div class="l-period">
              <div class="lbl">Statement date</div>
              <div>{dmy(ledger.printedOn)}</div>
              {ledger.range && <div class="l-sub">{ledger.range}</div>}
            </div>
          </div>
        </>
      )}
      {pi > 0 && <div class="l-cont">{party?.name} — statement continued (page {pi + 1})</div>}
      <table class="l-table">
        <thead><tr><th>Date</th><th>Particulars</th><th class="r">Debit (₹)</th><th class="r">Credit (₹)</th><th class="r">Balance (₹)</th></tr></thead>
        <tbody>
          {pi === 0 && ledger.opening ? (
            <tr class="muted"><td /><td>Opening balance</td><td /><td /><td class="r">{money2(ledger.opening)}</td></tr>
          ) : null}
          {chunk.map((r) => (
            <tr>
              <td>{dmy(r.date)}</td>
              <td>
                {r.kind === 'bill' ? (
                  <>
                    <b>{r.bill.type === 'P' ? 'GST Invoice' : 'Bill'} No. {r.bill.no}</b>
                    <span class="l-items">{totals(r.bill).lines.map((l) => (itemById(l.itemId)?.name || l.itemName) + ' ' + qty(l.qty)).join(', ')}</span>
                  </>
                ) : (
                  <>
                    <b>Payment received</b> <span class="l-items">{[r.pay.mode, r.pay.note, r.pay.billId ? 'against bill ' + (state.bills.find((b) => b.id === r.pay.billId)?.no ?? '') : ''].filter(Boolean).join(' · ')}</span>
                  </>
                )}
              </td>
              <td class="r">{r.debit ? money2(r.debit) : ''}</td>
              <td class="r">{r.credit ? money2(r.credit) : ''}</td>
              <td class="r b">{money2(r.balance)}</td>
            </tr>
          ))}
        </tbody>
        {pi === chunks.length - 1 && (
          <tfoot>
            <tr><td /><td class="r">Total</td><td class="r">{money2(ledger.debit)}</td><td class="r">{money2(ledger.credit)}</td><td class="r b">{money2(ledger.closing)}</td></tr>
          </tfoot>
        )}
      </table>
      {pi === chunks.length - 1 && (
        <div class="l-summary">
          <div class="l-box"><span>Balance in this statement</span><b>₹ {money2(ledger.closing)}</b></div>
          {outstanding !== undefined && outstanding !== ledger.closing && (
            <div class="l-box"><span>Total outstanding (all bills)</span><b>₹ {money2(outstanding)}</b></div>
          )}
          {note && <div class="l-note">{note}</div>}
          <div class="l-words">{inWords(ledger.closing)}</div>
        </div>
      )}
      <div class="l-pageno">Page {pi + 1} of {chunks.length}</div>
    </div>
  ));
}

export { billStatus };
