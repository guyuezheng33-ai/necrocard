#!/usr/bin/env node
// Prints the id of the newest run record in runs/, or nothing if there is none.
const fs = require("node:fs");
const path = require("node:path");

const dir = process.argv[2] || "runs";
if (!fs.existsSync(dir)) {
  process.exit(0);
}
const files = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .map((f) => ({ f, m: fs.statSync(path.join(dir, f)).mtimeMs }))
  .sort((a, b) => a.m - b.m);
if (files.length === 0) process.exit(0);
process.stdout.write(files[files.length - 1].f.replace(/\.json$/, ""));
