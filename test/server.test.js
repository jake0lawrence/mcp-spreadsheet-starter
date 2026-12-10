// Talks to the server through the SDK's own client over an in-memory pipe:
// no network, no API key, no model.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../src/server.js";

async function connect() {
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  await Promise.all([createServer().connect(a), client.connect(b)]);
  return client;
}
const json = (r) => JSON.parse(r.content[0].text);

test("lists exactly three tools, all marked read-only", async () => {
  const c = await connect();
  const { tools } = await c.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ["get_invoice", "list_invoices", "summarize_totals"]);
  for (const t of tools) {
    assert.equal(t.annotations.readOnlyHint, true, t.name);
    assert.equal(t.annotations.destructiveHint, false, t.name);
  }
});

test("summarize_totals by month matches the workbook", async () => {
  const c = await connect();
  const r = json(await c.callTool({ name: "summarize_totals", arguments: { group_by: "month" } }));
  assert.deepEqual(r.rows.map((x) => [x.key, x.count, x.billed]), [
    ["2026-09", 14, "$13,834.10"], ["2026-10", 14, "$13,711.55"], ["2026-11", 14, "$17,730.15"]]);
  assert.equal(r.total.billed, "$45,275.80");
  assert.equal(r.total.collected, "77.3%");
});

test("list_invoices filters and limits", async () => {
  const c = await connect();
  const r = json(await c.callTool({ name: "list_invoices", arguments: { status: "Unpaid", limit: 2 } }));
  assert.equal(r.shown, 2);
  assert.ok(r.matched >= 2);
  assert.ok(r.invoices.every((i) => i.status === "Unpaid" && i.amount.startsWith("$")));
});

test("get_invoice finds one and explains a miss", async () => {
  const c = await connect();
  const hit = json(await c.callTool({ name: "get_invoice", arguments: { invoice_number: "inv-1013" } }));
  assert.equal(hit.invoiceNumber, "INV-1013");
  const miss = await c.callTool({ name: "get_invoice", arguments: { invoice_number: "INV-9" } });
  assert.equal(miss.isError, true);
  assert.match(miss.content[0].text, /list_invoices/);
});

test("bad input is refused by the schema", async () => {
  const c = await connect();
  const r = await c.callTool({ name: "list_invoices", arguments: { month: "October" } });
  assert.equal(r.isError, true);
});
