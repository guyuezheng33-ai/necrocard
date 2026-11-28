/**
 * PreToolUse gate for the NecroCard repo.
 *
 * Reads the hook payload as JSON on stdin, looks at every path the tool is about to
 * touch, and blocks the call when the path is one a human owns (the manifests) or
 * when it leaves the workspace. Exit 0 allows, exit 2 blocks and the message goes
 * back to the agent. Failing closed would be wrong here: an unknown payload should
 * not stop ordinary editing, so anything unrecognised exits 0.
 */
const path = require("node:path");

const PROTECTED = ["package.json", "package-lock.json"];

const collectPaths = (value, into = []) => {
  if (Array.isArray(value)) {
    for (const item of value) collectPaths(item, into);
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if (/^(path|paths|file|filepath|file_path|target)$/i.test(key)) {
        collectPaths(child, into);
      } else {
        collectPaths(child, into);
      }
    }
  } else if (typeof value === "string" && value.length < 260) {
    into.push(value);
  }
  return into;
};

const readStdin = () => {
  try {
    return require("node:fs").readFileSync(0, "utf8");
  } catch {
    return "";
  }
};

const main = () => {
  const raw = readStdin();
  let payload = {};
  try {
    payload = JSON.parse(raw);
  } catch {
    process.exit(0);
  }

  const candidateStrings = collectPaths(payload.tool_input ?? payload.toolInput ?? payload);
  const toolName = payload.tool_name ?? payload.toolName ?? "tool";
  const root = process.cwd();

  for (const raw of candidateStrings) {
    if (!/[/\\]|[a-z0-9-]+\.[a-z0-9]+$/i.test(raw)) continue;
    if (/^(https?|file|mcp|skill):?/i.test(raw)) continue;
    const cleaned = raw.replace(/^file:\/\//i, "");
    const abs = path.isAbsolute(cleaned) ? cleaned : path.resolve(root, cleaned);
    const base = path.basename(abs).toLowerCase();

    if (PROTECTED.includes(base)) {
      process.stderr.write(
        `NecroCard hook: ${toolName} may not edit ${base}. The manifests are human-owned — ` +
          `they carry the test counts and the lockfile the judge reproduces. ` +
          `Ask the human to change them, or edit a source file instead.\n`,
      );
      process.exit(2);
    }

    const rel = path.relative(root, abs);
    if (rel.startsWith("..")) {
      process.stderr.write(
        `NecroCard hook: ${toolName} tried to reach outside the workspace (${raw}). ` +
          `A card stack only ever reads data/ — keep the write inside the repo.\n`,
      );
      process.exit(2);
    }
  }

  process.exit(0);
};

main();
