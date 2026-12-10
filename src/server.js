#!/usr/bin/env node
// A read-only MCP server over one CSV of invoices.
// Every tool reads; none writes, deletes or calls out to the network.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";
import { loadInvoices, filterInvoices, summarize, dollars, STATUSES } from "./invoices.js";

const DEFAULT_CSV = resolve(dirname(fileURLToPath(import.meta.url)), "../data/invoices.csv");
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const month = z.string().regex(/^\d{4}-\d{2}$/, "Use YYYY-MM, for example 2026-10");

const text = (value) => ({ content: [{ type: "text", text: JSON.stringify(value, null, 2) }] });
const show = (inv) => ({ ...inv, amount: dollars(inv.amountCents), amountCents: undefined });

export function createServer({ csvPath = process.env.INVOICES_CSV || DEFAULT_CSV } = {}) {
  // Loaded once at start. Restart the server to pick up a new file.
  const invoices = loadInvoices(csvPath);
  const server = new McpServer({ name: "spreadsheet-starter", version: "0.1.0" });

  server.registerTool("list_invoices", {
    title: "List invoices",
    description: "List invoices, optionally filtered by status, month (YYYY-MM) or part of a customer name. Read-only.",
    inputSchema: {
      status: z.enum(STATUSES).optional(),
      month: month.optional(),
      customer: z.string().min(1).max(100).optional(),
      limit: z.number().int().min(1).max(200).default(50),
    },
    annotations: READ_ONLY,
  }, async ({ status, month, customer, limit }) => {
    const found = filterInvoices(invoices, { status, month, customer });
    return text({ matched: found.length, shown: Math.min(found.length, limit), invoices: found.slice(0, limit).map(show) });
  });

  server.registerTool("get_invoice", {
    title: "Get one invoice",
    description: "Look up one invoice by number, for example INV-1013. Read-only.",
    inputSchema: { invoice_number: z.string().min(1).max(40) },
    annotations: READ_ONLY,
  }, async ({ invoice_number }) => {
    const want = invoice_number.trim().toUpperCase();
    const inv = invoices.find((i) => i.invoiceNumber.toUpperCase() === want);
    if (!inv) return { isError: true, content: [{ type: "text", text: `No invoice ${want}. Try list_invoices to see the numbers that exist.` }] };
    return text(show(inv));
  });

  server.registerTool("summarize_totals", {
    title: "Summarize totals",
    description: "Count and total invoices by month, status or customer: billed, paid and still open. Optionally only one month or status. Read-only.",
    inputSchema: {
      group_by: z.enum(["month", "status", "customer"]).default("month"),
      month: month.optional(),
      status: z.enum(STATUSES).optional(),
    },
    annotations: READ_ONLY,
  }, async ({ group_by, month, status }) => {
    const s = summarize(filterInvoices(invoices, { month, status }), group_by);
    const fmt = (g) => ({ ...g, billed: dollars(g.billedCents), paid: dollars(g.paidCents), open: dollars(g.openCents),
      collected: g.billedCents ? `${((g.paidCents / g.billedCents) * 100).toFixed(1)}%` : "n/a",
      billedCents: undefined, paidCents: undefined, openCents: undefined });
    return text({ groupBy: s.groupBy, rows: s.rows.map(fmt), total: fmt(s.total) });
  });

  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createServer({ csvPath: process.argv[2] || undefined });
  await server.connect(new StdioServerTransport());
  // stdout carries the protocol, so the only log line goes to stderr.
  console.error("spreadsheet-starter: ready (read-only)");
}
