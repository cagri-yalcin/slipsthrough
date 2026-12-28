#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { WAYS, check } from "../site/slips.js";

const NAMES = { js: ["js"], python: ["py-match", "py-search", "py-full"], php: ["php"], ruby: ["ruby"], perl: ["perl"], go: ["go"], java: ["java-find", "java-matches"] };
const HELP = `slipsthrough PATTERN…     what does this input check let in that it should not?

  slipsthrough '^[a-z]+$'                     in all seven languages
  slipsthrough '^[a-z]+$' --in python         in one: ${Object.keys(NAMES).join(", ")}
  slipsthrough --file patterns.txt            one pattern per line. Empty lines and lines with # in front are left out

  --flags ims    the flags you use with it (i, m, s, u)
  --good TEXT    a text the pattern should accept, if the tool finds none
  --json         print the result as JSON
  --help         show this

On Windows, keep patterns with ^ or | in a file: the Command Prompt changes them on the way.

Exit code: 0 nothing slips through, 1 something does, 2 could not run`;

const stop = (why) => { console.error(`slipsthrough: ${why}`); process.exit(2); };
const line = (s) => JSON.stringify(s).replace(/[\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));

let args;
try {
  args = parseArgs({ allowPositionals: true, options: { in: { type: "string" }, file: { type: "string" }, flags: { type: "string", default: "" }, good: { type: "string" }, json: { type: "boolean" }, help: { type: "boolean" } } });
} catch (e) { stop(e.message); }
const { values: o, positionals } = args;
if (o.help) { console.log(HELP); process.exit(0); }
if (o.in && !NAMES[o.in]) stop(`--in takes one of ${Object.keys(NAMES).join(", ")}`);
if (/[^imsu]/.test(o.flags)) stop("--flags takes i, m, s and u");
const patterns = [...positionals];
if (o.file) {
  try { patterns.push(...readFileSync(o.file, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l && !l.startsWith("#"))); } catch (e) { stop(`cannot read ${o.file}: ${e.code}`); }
}
if (!patterns.length) stop("no pattern given; --help shows how");

const ways = o.in ? NAMES[o.in] : Object.keys(WAYS);
const results = patterns.map((pattern) => ({ pattern, results: ways.map((w) => check(pattern, w, o.flags, o.good ?? null)) }));
const all = results.flatMap((r) => r.results);
if (o.json) console.log(JSON.stringify(results, null, 2));
else {
  for (const { pattern, results: list } of results) {
    console.log(`${line(pattern).slice(1, -1).replaceAll("\\\\", "\\")}${o.flags ? `   flags ${o.flags}` : ""}\n`);
    for (const r of list) {
      const who = `  ${`${r.lang} ${r.call}`.padEnd(22)}`;
      if (r.state !== "slips") { console.log(who + (r.state === "tight" ? "nothing found" : r.state === "unread" ? `not looked at: ${r.note}` : r.note)); continue; }
      r.slips.forEach((s, i) => console.log(`${i ? " ".repeat(24) : who}LETS IN ${line(s.text)}  ${s.title.toLowerCase()}`));
      if (r.fix) console.log(`${" ".repeat(24)}better  ${r.fix.code}`);
    }
    console.log("");
  }
}
process.exitCode = all.some((r) => r.state === "slips") ? 1 : all.every((r) => r.state !== "tight") ? 2 : 0;
