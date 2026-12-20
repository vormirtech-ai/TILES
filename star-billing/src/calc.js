import { num, r2 } from './util.js';
import { state } from './db.js';

/** Line amount: kachcha rounds to whole rupees (as in the yellow book), pakka keeps paise. */
export function lineAmount(bill, l) {
  if (l.amountOverride !== undefined && l.amountOverride !== '' && l.amountOverride !== null) return num(l.amountOverride);
  const a = num(l.qty) * num(l.rate);
  if (bill.type === 'K' && state.settings.roundKachcha) return Math.round(a);
  return r2(a);
}

export function totals(bill) {
  const lines = (bill.lines || []).filter((l) => num(l.qty) || num(l.rate) || l.itemId || l.desc);
  const sub = r2(lines.reduce((s, l) => s + lineAmount(bill, l), 0));
  const qtySum = r2(lines.reduce((s, l) => s + num(l.qty), 0));
  if (bill.type === 'K') {
    const cartage = num(bill.cartage);
    return { lines, sub, qtySum, cartage, total: r2(sub + cartage) };
  }
  const rate = num(bill.gstRate ?? state.settings.gstRate);
  const freight = num(bill.cartage);
  const taxable = r2(sub + freight);
  let cgst = 0, sgst = 0, igst = 0;
  if (bill.igst) igst = r2((taxable * rate) / 100);
  else { cgst = r2((taxable * rate) / 200); sgst = cgst; }
  // keep 3 decimals for half-rate the way the book does (3785.045)
  const cgstExact = bill.igst ? 0 : Math.round(((taxable * rate) / 200) * 1000) / 1000;
  const raw = bill.igst ? taxable + igst : taxable + cgstExact * 2;
  let total = r2(raw);
  let roundOff = 0;
  if (state.settings.roundPakka) { roundOff = r2(Math.round(raw) - raw); total = Math.round(raw); }
  return { lines, sub, qtySum, freight, taxable, rate, cgst: cgstExact || cgst, sgst: cgstExact || sgst, igst, tax: r2(raw - taxable), roundOff, total };
}

export const billTotal = (b) => totals(b).total;

export function paidFor(billId) {
  return r2(state.payments.filter((p) => p.billId === billId).reduce((s, p) => s + num(p.amount), 0));
}

export function billStatus(b) {
  const t = billTotal(b), p = paidFor(b.id);
  const due = r2(t - p);
  if (due <= 0.009) return { key: 'paid', label: 'Paid', due: 0, paid: p, total: t };
  if (p > 0) return { key: 'part', label: 'Part paid', due, paid: p, total: t };
  return { key: 'due', label: 'Udhaar', due, paid: p, total: t };
}

/** Party balance = opening + all bills − all payments. Positive = party owes us. */
export function partyBalance(partyId) {
  const p = state.parties.find((x) => x.id === partyId);
  const billed = state.bills.filter((b) => b.partyId === partyId).reduce((s, b) => s + billTotal(b), 0);
  const paid = state.payments.filter((x) => x.partyId === partyId).reduce((s, x) => s + num(x.amount), 0);
  return r2(num(p?.opening) + billed - paid);
}

/** Chronological ledger entries for a party. */
export function partyLedger(partyId, { billIds = null, paymentMode = 'all', from = null } = {}) {
  const party = state.parties.find((x) => x.id === partyId);
  let bills = state.bills.filter((b) => b.partyId === partyId);
  if (billIds) bills = bills.filter((b) => billIds.includes(b.id));
  let pays = state.payments.filter((x) => x.partyId === partyId);
  if (billIds) {
    if (paymentMode === 'against') pays = pays.filter((x) => billIds.includes(x.billId));
    else if (paymentMode === 'period') {
      const start = from || bills.map((b) => b.date).sort()[0] || '0000';
      pays = pays.filter((x) => billIds.includes(x.billId) || (!x.billId && x.date >= start));
    } else if (paymentMode === 'none') pays = [];
  }
  const rows = [
    ...bills.map((b) => ({ kind: 'bill', date: b.date, at: b.createdAt || 0, bill: b, debit: billTotal(b), credit: 0 })),
    ...pays.map((x) => ({ kind: 'pay', date: x.date, at: x.createdAt || 0, pay: x, debit: 0, credit: num(x.amount) })),
  ].sort((a, b) => (a.date === b.date ? a.at - b.at : a.date < b.date ? -1 : 1));
  const opening = billIds ? 0 : num(party?.opening);
  let bal = opening;
  for (const r of rows) { bal = r2(bal + r.debit - r.credit); r.balance = bal; }
  const debit = r2(rows.reduce((s, r) => s + r.debit, 0));
  const credit = r2(rows.reduce((s, r) => s + r.credit, 0));
  return { party, rows, opening, debit, credit, closing: bal };
}
