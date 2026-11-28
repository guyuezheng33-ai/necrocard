#!/usr/bin/env node
/**
 * fill-submission — one command to close the four release-time placeholders.
 *
 * The gate treats a placeholder as a failure (`judge:check --full`), which is the point: an
 * unfilled link is a submitted entry that cannot be scored. This script exists so filling them
 * is a single reviewed edit, not four hand edits that can drift.
 *
 *   node tools/fill-submission.cjs                      # report what is still missing (exit 1)
 *   node tools/fill-submission.cjs --set \
 *        --repo=https://github.com/<owner>/necrocard \
 *        --app=https://<owner>.github.io/necrocard/ \
 *        --video=https://youtu.be/<id>                  # write the three links + the end card
 *   node tools/fill-submission.cjs --set ... --verify   # …and run judge:check --full
 *
 * The end card's `github.com/<owner>/<repo>` is derived from --repo, so it cannot disagree with
 * the repository link (that disagreement was the fourth placeholder the review caught).
 */
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = process.cwd();
const argv = process.argv.slice(2);
const set = argv.includes("--set");
const verify = argv.includes("--verify");
const flag = (name) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : null;
};

const SUB = "docs/submission.md";
const VIDEO = "docs/video-script.md";
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const SLOTS = [
  { key: "repo", file: SUB, label: "Repository", re: /(- Repository: `)([^`]*)(`)/, want: /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/, hint: "https://github.com/<owner>/<repo>" },
  { key: "app", file: SUB, label: "Offline snapshot", re: /(- Offline snapshot: `)([^`]*)(`)/, want: /^https:\/\/[^\s`]+$/, hint: "https://<owner>.github.io/<repo>/" },
  { key: "video", file: SUB, label: "Video", re: /(- Video: `)([^`]*)(`)/, want: /^https:\/\/(youtu\.be\/|(www\.)?youtube\.com\/)/, hint: "https://youtu.be/<id>" },
];

function report() {
  let missing = 0;
  for (const slot of SLOTS) {
    const m = read(slot.file).match(slot.re);
    if (!m) {
      console.log(`MISSING SLOT  ${slot.label} — no line matching ${slot.re} in ${slot.file}`);
      missing += 1;
      continue;
    }
    const value = m[2];
    const isPlaceholder = value.startsWith("<") || value.length === 0;
    if (isPlaceholder) {
      console.log(`EMPTY   ${slot.label.padEnd(16)} ${slot.file}  → want ${slot.hint}`);
      missing += 1;
    } else if (!slot.want.test(value)) {
      console.log(`BAD URL ${slot.label.padEnd(16)} ${value}  → want ${slot.hint}`);
      missing += 1;
    } else {
      console.log(`OK      ${slot.label.padEnd(16)} ${value}`);
    }
  }
  const endCard = read(VIDEO).match(/(github\.com\/)([^/`\s]+)(\/[^`\s]+)/);
  if (!endCard || endCard[2] === "<user>") {
    console.log(`EMPTY   End card         ${VIDEO}  → want github.com/<owner>/<repo>`);
    missing += 1;
  } else {
    console.log(`OK      End card         ${endCard[1]}${endCard[2]}${endCard[3]}`);
  }
  return missing;
}

if (!set) {
  const missing = report();
  console.log(missing === 0 ? "\nall four slots are filled — run: node tools/judge-check.cjs --full" : `\n${missing} slot(s) still open — nothing else in the entry can be scored until these are real URLs`);
  process.exit(missing === 0 ? 0 : 1);
}

const repo = flag("repo");
const app = flag("app");
const video = flag("video");
if (!repo || !app || !video) {
  console.error("--set needs --repo=… --app=… --video=… (see the header for shapes)");
  process.exit(2);
}
const bad = [];
if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(repo)) bad.push(`--repo must be https://github.com/<owner>/<repo>, got ${repo}`);
if (!/^https:\/\/[^\s`]+$/.test(app)) bad.push(`--app must be a public https URL, got ${app}`);
if (!/^https:\/\/(youtu\.be\/|(www\.)?youtube\.com\/)/.test(video)) bad.push(`--video must be a YouTube URL, got ${video}`);
if (bad.length) {
  for (const b of bad) console.error(b);
  process.exit(2);
}

const ownerRepo = repo.replace(/^https:\/\/github\.com\//, "");
const edits = [
  ...SLOTS.map((slot) => ({ file: slot.file, label: `${slot.label} → ${slot.key === "repo" ? repo : slot.key === "app" ? app : video}`, re: slot.re, value: slot.key === "repo" ? repo : slot.key === "app" ? app : video })),
  { file: VIDEO, label: `End card → github.com/${ownerRepo}`, re: /(github\.com\/)([^/`\s]+)(\/[^`\s]+)/, value: `github.com/${ownerRepo}`, whole: true },
];
// Apply every edit to the in-memory text of its own file in order, then write each file once.
// (Writing per-edit from the original text let a later edit silently undo an earlier one.)
const next = new Map();
for (const edit of edits) {
  const text = next.get(edit.file) ?? read(edit.file);
  if (!edit.re.test(text)) {
    console.error(`${edit.file}: no line to fill for "${edit.label}" — file shape changed`);
    process.exit(2);
  }
  next.set(edit.file, edit.whole ? text.replace(edit.re, edit.value) : text.replace(edit.re, `$1${edit.value}$3`));
}
for (const [file, text] of next) {
  fs.writeFileSync(path.join(root, file), text);
}
for (const edit of edits) console.log(`WROTE  ${edit.file}  ${edit.label}`);
console.log("\nnow: node tools/judge-check.cjs --full   (submission-urls and video-endcard must both pass)");

if (verify) {
  const r = spawnSync("node", ["tools/judge-check.cjs", "--full"], { cwd: root, stdio: "inherit" });
  process.exit(r.status ?? 1);
}