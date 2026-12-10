// Pure functions over the invoice table. No network, no writes.
import { readFileSync } from "node:fs";

export const STATUSES = ["Paid", "Unpaid", "Partial"];

// A small RFC 4180 reader: quoted fields, doubled quotes, CRLF or LF.
export function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((v) => v !== ""));
}

// Amounts are kept as whole cents so totals never drift by a fraction.
export function toCents(text) {
  if (!/^-?\d+(\.\d{1,2})?$/.test(text)) throw new Error(`Not an amount: ${text}`);
  const [whole, frac = ""] = text.replace("-", "").split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return text.startsWith("-") ? -cents : cents;
}

export const dollars = (cents) =>
  (cents < 0 ? "-" : "") + "$" + (Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function loadInvoices(path) {
  const [header, ...rows] = parseCsv(readFileSync(path, "utf8"));
  const need = ["InvoiceNumber", "InvoiceDate", "Customer", "Amount", "Status"];
  const missing = need.filter((h) => !header.includes(h));
  if (missing.length) throw new Error(`${path} is missing columns: ${missing.join(", ")}`);
  const at = Object.fromEntries(header.map((h, i) => [h, i]));
  return rows.map((r) => ({
    invoiceNumber: r[at.InvoiceNumber],
    date: r[at.InvoiceDate],
    customer: r[at.Customer],
    amountCents: toCents(r[at.Amount]),
    status: r[at.Status],
  }));
}

export function filterInvoices(invoices, { status, month, customer } = {}) {
  const needle = customer?.trim().toLowerCase();
  return invoices.filter((inv) =>
    (!status || inv.status.toLowerCase() === status.toLowerCase()) &&
    (!month || inv.date.startsWith(month)) &&
    (!needle || inv.customer.toLowerCase().includes(needle)));
}

export function summarize(invoices, groupBy = "month") {
  const keyOf = { month: (i) => i.date.slice(0, 7), status: (i) => i.status, customer: (i) => i.customer }[groupBy];
  if (!keyOf) throw new Error(`group_by must be month, status or customer`);
  const groups = new Map();
  for (const inv of invoices) {
    const k = keyOf(inv);
    const g = groups.get(k) ?? { key: k, count: 0, billedCents: 0, paidCents: 0, openCents: 0 };
    g.count++;
    g.billedCents += inv.amountCents;
    if (inv.status === "Paid") g.paidCents += inv.amountCents; else g.openCents += inv.amountCents;
    groups.set(k, g);
  }
  const rows = [...groups.values()].sort((a, b) => a.key.localeCompare(b.key));
  const total = rows.reduce((t, g) => ({
    count: t.count + g.count, billedCents: t.billedCents + g.billedCents,
    paidCents: t.paidCents + g.paidCents, openCents: t.openCents + g.openCents,
  }), { count: 0, billedCents: 0, paidCents: 0, openCents: 0 });
  return { groupBy, rows, total };
}
