#!/usr/bin/env node
/**
 * Regenerate data/hdb-resale-bedok.csv from the live data.gov.sg datastore.
 *
 * Source: "Resale flat prices based on registration date from Jan-2017 onwards" (HDB),
 * resource d_8b84c4ee58e3cfc0ece0d773c8ca6abc, Singapore Open Data Licence v1.0.
 * The committed CSV is a frozen slice (100 most recent BEDOK registrations at access time);
 * this script exists so a reviewer can verify the provenance query, not to keep the demo live.
 *
 * Usage: node tools/fetch-hdb-slice.cjs [--out data/hdb-resale-bedok.csv]
 *
 * Numeric columns are written as bare numbers so the engine's CSV reader (P23) types them
 * as numbers; the API itself returns every cell as a string. Text cells are quoted verbatim.
 */
const fs = require("node:fs");
const path = require("node:path");

const RESOURCE = "d_8b84c4ee58e3cfc0ece0d773c8ca6abc";
const QUERY =
  `https://data.gov.sg/api/action/datastore_search?resource_id=${RESOURCE}` +
  `&filters=${encodeURIComponent('{"town":"BEDOK"}')}&limit=100&sort=${encodeURIComponent("month desc")}`;
const COLS = ["month", "town", "flat_type", "block", "street_name", "storey_range", "floor_area_sqm", "flat_model", "lease_commence_date", "resale_price"];
const NUMERIC = new Set(["floor_area_sqm", "lease_commence_date", "resale_price"]);

async function main() {
  const outArg = process.argv.indexOf("--out");
  const out = path.resolve(outArg >= 0 ? process.argv[outArg + 1] : "data/hdb-resale-bedok.csv");
  const res = await fetch(QUERY, { headers: { "User-Agent": "necrocard-slice/0.1 (provenance check)" } });
  if (!res.ok) {
    console.error(`datastore_search returned ${res.status}`);
    process.exit(1);
  }
  const body = await res.json();
  if (!body.success || !Array.isArray(body.result?.records)) {
    console.error("unexpected payload: " + JSON.stringify(body).slice(0, 300));
    process.exit(1);
  }
  const records = body.result.records;
  const quote = (v) => '"' + String(v).replace(/"/g, '""') + '"';
  const lines = [COLS.join(",")];
  for (const r of records) {
    lines.push(COLS.map((c) => (NUMERIC.has(c) ? String(Number(r[c])) : quote(r[c]))).join(","));
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, lines.join("\n") + "\n");
  const prices = records.map((r) => Number(r.resale_price));
  console.log(`wrote ${out} (${records.length} rows, ${fs.statSync(out).size} bytes)`);
  console.log(`months: ${[...new Set(records.map((r) => r.month))].join(", ")}`);
  console.log(`price range: ${Math.min(...prices)} .. ${Math.max(...prices)} (SGD)`);
  console.log("attribution: Contains information from Resale flat prices based on registration date from Jan-2017 onwards");
  console.log(`accessed on ${new Date().toISOString().slice(0, 10)} from data.gov.sg, Singapore Open Data Licence v1.0`);
}

main().catch((e) => {
  console.error(String(e));
  process.exit(1);
});