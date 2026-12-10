import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv, toCents, dollars, loadInvoices, filterInvoices, summarize } from "../src/invoices.js";

const csv = new URL("../data/invoices.csv", import.meta.url).pathname;

test("parseCsv handles quotes, doubled quotes, BOM and CRLF", () => {
  assert.deepEqual(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n'), [["a", "b"], ["x, y", 'say "hi"']]);
});

test("toCents is exact and rejects junk", () => {
  assert.equal(toCents("1741.70"), 174170);
  assert.equal(toCents("-29.7"), -2970);
  assert.throws(() => toCents("12O.00"));
  assert.equal(dollars(4527580), "$45,275.80");
});

test("the sample loads 42 invoices with the known totals", () => {
  const inv = loadInvoices(csv);
  assert.equal(inv.length, 42);
  const s = summarize(inv, "status");
  const by = Object.fromEntries(s.rows.map((r) => [r.key, r.billedCents]));
  assert.deepEqual(by, { Paid: 3500000, Partial: 33515, Unpaid: 994065 });
  assert.equal(s.total.billedCents, 4527580);
});

test("filters combine and are case-insensitive", () => {
  const inv = loadInvoices(csv);
  assert.equal(filterInvoices(inv, { month: "2026-09" }).length + filterInvoices(inv, { month: "2026-10" }).length
    + filterInvoices(inv, { month: "2026-11" }).length, 42);
  const r = filterInvoices(inv, { status: "paid", customer: "LAKESIDE" });
  assert.ok(r.length > 0 && r.every((i) => i.status === "Paid" && /lakeside/i.test(i.customer)));
});
