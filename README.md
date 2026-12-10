# MCP spreadsheet starter

A small, read-only [Model Context Protocol](https://modelcontextprotocol.io)
server that lets Claude answer questions about a spreadsheet of invoices:
"what's still unpaid from October?", "how much did we collect last month?",
"show me everything for Lakeside Auto Body".

It is a starting point for the most common request I see: *let our AI read our
data, but don't let it change anything.*

## What it does

Three tools, all read-only:

| Tool | What it answers |
|---|---|
| `list_invoices` | Invoices filtered by status (Paid, Unpaid, Partial), month (`2026-10`) or part of a customer name, with a limit |
| `get_invoice` | One invoice by number (`INV-1013`, any capitalization) |
| `summarize_totals` | Count, billed, paid, open and collection rate by month, status or customer |

The sample data (`data/invoices.csv`) is 42 invented invoices, the cleaned
output of my invoice export cleanup demo (link to be added once that repo is public). Point it
at your own CSV with the same five columns (InvoiceNumber, InvoiceDate,
Customer, Amount, Status).

## Why read-only

Giving an AI write access is a separate decision from giving it read access,
and most teams should make the first one first. This server:

- has no tool that writes, deletes or sends anything;
- marks every tool `readOnlyHint: true`, so clients like Claude can skip the
  approval prompt for reads and still ask for anything else;
- makes no network calls and needs no API key;
- checks every input against a schema (a month must look like `2026-10`) and
  answers a miss with what to try instead;
- keeps money in whole cents, so totals never drift by a fraction.

Adding a write tool later (mark an invoice paid, for example) is a small change,
and it should come with a human approval step.

## Run it

Needs Node 20 or later.

```bash
npm install
npm test          # 9 tests, offline, no API key
npm start         # runs on stdio; Claude starts it for you normally
```

Use your own file: `node src/server.js /path/to/invoices.csv`, or set
`INVOICES_CSV`.

### Connect it to Claude Code

```bash
claude mcp add invoices -- node /full/path/to/mcp-spreadsheet-starter/src/server.js
```

Then ask: *"Using the invoices tools, what's still open from October?"*

### Connect it to Claude Desktop

Settings > Developer > Edit Config, then add:

```json
{
  "mcpServers": {
    "invoices": {
      "command": "node",
      "args": ["/full/path/to/mcp-spreadsheet-starter/src/server.js"]
    }
  }
}
```

Restart Claude Desktop. The tools appear under the connector icon.

### Poke at it without Claude

```bash
npx @modelcontextprotocol/inspector node src/server.js
```

## How it was checked

- `test/invoices.test.js`: the CSV reader (quotes, byte-order mark, line
  endings), cents math, and the known totals ($45,275.80 billed; Paid
  $35,000.00, Unpaid $9,940.65, Partial $335.15).
- `test/server.test.js`: talks to the real server through the official SDK
  client over an in-memory connection. Checks there are exactly three tools,
  all read-only; the monthly totals match the Excel workbook; filters, limits,
  a missed lookup and a malformed month.
- Run once over stdio with the SDK's stdio client, the way Claude Desktop
  launches it.

## Files

```
src/server.js     the MCP server (tools and schemas)
src/invoices.js   pure functions: read CSV, filter, summarize
data/invoices.csv invented sample data
test/             offline tests (node --test)
```

## License

MIT. All data is invented.
