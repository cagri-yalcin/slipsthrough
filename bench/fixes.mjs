// Every slip has to get through in the real language, and the rewritten code, run as it is printed, has to stop it.
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { WAYS, check } from "../site/slips.js";

const total = Number(process.argv[2] ?? 400);
let state = Number(process.argv[3] ?? 7);
const rnd = () => { state = (state + 0x6d2b79f5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
const pick = (l) => l[Math.floor(rnd() * l.length)];
const PARTS = ["[a-z]+", "[A-Z]{2}", "[A-z]+", "\\d+", "\\d{4}", "[\\d.]+", "\\w+", "[\\w.+-]+", "[^@\\s]+", "@", "@example.com", "-", "/", "\\/", "\\.", "www.site.org", "cat", "(jpg|png)", "(?:a|b)", "(red|blue)?", "https?://", "\\s?", "\\$", "#", "#{1,3}", "'", "\"", "\\\\", "[\"']", "[#@/]", "%", "~", "`", ".*", ".{3,}", "(?=.*\\d)", "\\bid\\b", "[^/]+", ",", "&", "<", "!"];
const pattern = () => {
  const side = () => Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => pick(PARTS)).join("");
  let p = Array.from({ length: rnd() < 0.2 ? 2 : 1 }, side).join("|");
  if (rnd() < 0.2) p = `(${p})`;
  return (rnd() < 0.85 ? pick(["^", "^", "\\A"]) : "") + p + (rnd() < 0.85 ? pick(["$", "$", "\\Z", "\\z"]) : "");
};

const here = dirname(fileURLToPath(import.meta.url));
const b64 = (s) => Buffer.from(s).toString("base64");
const jobs = [], seen = { slips: 0, tight: 0, nofix: 0 };
for (let i = 0; i < total; i++) {
  const p = pattern();
  for (const way in WAYS) {
    const flags = [...WAYS[way].flags.replace("u", "")].filter(() => rnd() < 0.15).join("");
    const r = check(p, way, flags);
    seen[r.state] = (seen[r.state] ?? 0) + 1;
    if (r.state !== "slips") continue;
    if (!r.fix) { seen.nofix++; if (process.env.SHOW) console.log("no rewrite", way, p, flags); }
    jobs.push({ way, flags, p, r, texts: [...r.good, ...r.slips.map((s) => s.text), ...r.slips.map((s) => s.from)] });
  }
}

// 1. the original pattern takes all of them
const rows = jobs.flatMap((j) => j.texts.map((t) => [j.way, j.flags, b64(j.p), b64(t)].join("\t")));
const run = spawnSync("python3", ["real.py"], { cwd: here, input: rows.join("\n") + "\n", maxBuffer: 1 << 28 });
const real = run.stdout.toString().trim().split("\n");
const missed = real.filter((x) => x !== "1").length;
if (real.length !== rows.length || missed) for (const [i, x] of real.entries()) if (x !== "1") console.log("does not get through", rows[i], x);

// 2. the printed code, run by the language itself
const dir = mkdtempSync(join(tmpdir(), "fixes-"));
const LANGS = {
  js: { file: "f.mjs", cmd: ["node"], head: "const b=(s)=>Buffer.from(s,'base64').toString();\n", row: (c, t) => `{const text=b('${t}');console.log(${c}?1:0)}` },
  py: { file: "f.py", cmd: ["python3", "-W", "ignore"], head: "import re, base64\n", row: (c, t) => `text = base64.b64decode('${t}').decode()\nprint(1 if ${c} else 0)` },
  php: { file: "f.php", cmd: ["php"], head: "<?php\n", row: (c, t) => `$text=base64_decode('${t}'); echo ${c}, "\\n";` },
  ruby: { file: "f.rb", cmd: ["ruby", "-W0"], head: "", row: (c, t) => `text='${t}'.unpack1('m').force_encoding('UTF-8'); puts((${c}) ? 1 : 0)` },
  perl: { file: "f.pl", cmd: ["perl"], head: "use strict; use MIME::Base64; use Encode; my $text;\n", row: (c, t) => `$text=decode('UTF-8',decode_base64('${t}')); print((${c}) ? "1\\n" : "0\\n");` },
  go: { file: "f.go", cmd: ["go", "run"], head: 'package main\nimport ("encoding/base64";"fmt";"regexp")\nfunc b(s string) string { x,_ := base64.StdEncoding.DecodeString(s); return string(x) }\nfunc say(x bool) { if x { fmt.Println(1) } else { fmt.Println(0) } }\nfunc main() {\n', row: (c, t) => `{ text := b("${t}"); say(${c}) }`, tail: "}\n" },
  java: { file: "F.java", cmd: ["java"], head: "import java.util.*; import java.util.regex.*;\npublic class F { static String b(String s) { return new String(Base64.getDecoder().decode(s), java.nio.charset.StandardCharsets.UTF_8); }\n", row: (c, t, i) => `static void m${i}() { String text = b("${t}"); System.out.println(${c} ? 1 : 0); }`, tail: (n) => `public static void main(String[] a) throws Exception { for (int i = 0; i < ${n}; i++) F.class.getDeclaredMethod("m" + i).invoke(null); } }\n` },
};
let bad = missed, codes = 0;
for (const [fam, l] of Object.entries(LANGS)) {
  const list = jobs.filter((j) => j.r.fix && j.way.split("-")[0] === fam).flatMap((j) => [...j.r.good.map((t) => [j, t, "1"]), ...j.r.slips.map((s) => [j, s.text, "0"])]);
  const file = join(dir, l.file);
  writeFileSync(file, l.head + list.map(([j, t], i) => l.row(j.r.fix.code, b64(t), i)).join("\n") + "\n" + (typeof l.tail === "function" ? l.tail(list.length) : l.tail ?? ""));
  const out = spawnSync(l.cmd[0], [...l.cmd.slice(1), file], { maxBuffer: 1 << 28 });
  const got = out.stdout.toString().trim().split("\n");
  if (got.length !== list.length) { console.log(fam, "did not run:", out.stderr.toString().slice(0, 900)); bad++; continue; }
  const wrong = list.filter((x, i) => got[i] !== x[2]);
  bad += wrong.length; codes += list.length;
  console.log(`${fam.padEnd(5)} rewritten code: ${list.length - wrong.length} of ${list.length} texts as promised`);
  for (const [j, t, w] of wrong.slice(0, 5)) console.log("   ", j.p, j.flags, JSON.stringify(t), "wanted", w, j.r.fix.code);
}
console.log(`${real.length - missed} of ${real.length} texts get through the original checks; ${codes} texts tried on the rewritten code`);
console.log(JSON.stringify(seen));
process.exit(bad ? 1 : 0);
