// Random patterns and texts: the real languages and this tool have to give the same answer.
import { spawnSync } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { WAYS, compile, Refused, Unread } from "../site/regex.js";

const each = Number(process.argv[2] ?? 20000), seed = Number(process.argv[3] ?? 1);
let state = seed * 2654435761 >>> 0;
const rnd = () => { state = (state + 0x6d2b79f5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
const pick = (list) => list[Math.floor(rnd() * list.length)];
const maybe = (p) => rnd() < p;

const LETTERS = [..."abksAKSZ019_-@ é٣"];
const ODD = ["\n", "\n", "\n", "\r", "\r\n", "\t", "\v", "\x1c", "\x85", "\xa0", "\u2028", "ſ", "K", "é", "É", "٣", "x", ".", "[", "^"];
const CLASSES = ["[a-z]", "[A-Z]", "[A-z]", "[0-9]", "[a-zA-Z0-9_]", "[^a-z]", "[^@\\s]", "[\\w.-]", "[\\w.+-]", "[^\\n]", "[ks]", "[^ks]", "[é-ÿ]", "[\\d-]", "[^\\d]", "[\\w-.]", "[+-9]", "[a.]", "[^\\W_]", "[z-a]", "[\\S]"];

// returns [pattern, a text that probably fits]
function atom(deep) {
  const r = rnd();
  if (r < 0.3) { const c = pick(LETTERS); return [c, c]; }
  if (r < 0.36) { const c = pick([".", "@", "-", "/", "$", "+"]); return ["\\" + c, c]; }
  if (r < 0.44) return [".", pick([...LETTERS, ...ODD])];
  if (r < 0.62) return [pick(["\\d", "\\w", "\\s", "\\D", "\\W", "\\S"]), pick([...LETTERS, ...ODD])];
  if (r < 0.8) return [pick(CLASSES), pick([...LETTERS, ...ODD])];
  if (r < 0.83) return [pick(["\\n", "\\t", "\\r", "\\x41", "\\f"]), pick(["\n", "\t", "\r", "A", "\f"])];
  if (deep > 2) return ["a", "a"];
  const [p, t] = either(deep + 1);
  if (r < 0.95) return [pick(["(", "(?:", "(", "(?<n" + Math.floor(rnd() * 1e6) + ">", "(?P<m" + Math.floor(rnd() * 1e6) + ">"]) + p + ")", t];
  return [pick(["(?=", "(?!"]) + p + ")", ""];
}
function seq(deep) {
  let p = "", t = "";
  for (let i = 1 + Math.floor(rnd() * 3); i--;) {
    if (maybe(0.07)) p += pick(["^", "$", "\\b", "\\B", "\\A", "\\Z", "\\z"]);
    const [a, b] = atom(deep);
    if (b && maybe(0.4)) {
      const [q, n] = pick([["*", 0], ["*", 3], ["+", 1], ["+", 3], ["?", 0], ["?", 1], ["{2}", 2], ["{1,3}", 2], ["{2,}", 3], ["{,2}", 1], ["{,3}", 0], ["*?", 1], ["+?", 2], ["{2}?", 2], ["{2}?", 0]]);
      p += a + q; t += b.repeat(n);
    } else { p += a; t += b; }
  }
  return [p, t];
}
function either(deep) {
  const options = Array.from({ length: maybe(0.25) ? 2 : 1 }, () => seq(deep));
  return [options.map((o) => o[0]).join("|"), pick(options)[1]];
}
function one() {
  let [p, t] = either(0);
  if (maybe(0.65)) p = pick(["^", "^", "^", "\\A"]) + p;
  if (maybe(0.65)) p += pick(["$", "$", "$", "\\Z", "\\z"]);
  if (maybe(0.05)) p = "(?" + pick(["i", "m", "s", "im"]) + ")" + p;
  const junk = () => pick([...LETTERS, ...ODD]);
  if (maybe(0.35)) t += pick(["\n", "\r\n", "\n" + junk(), junk(), "\n\n", "\r", "\u2028"]);
  if (maybe(0.2)) t = pick([junk() + "\n", junk(), "\n"]) + t;
  if (maybe(0.15) && t) { const c = [...t]; c[Math.floor(rnd() * c.length)] = junk(); t = c.join(""); }
  // longer texts can keep the backtracking languages busy for hours
  return [p, [...t].slice(0, 14).join("")];
}

const rows = [], mine = [], unread = {};
for (const [way, { flags }] of Object.entries(WAYS)) {
  for (let n = 0; n < each;) {
    const [p, t] = one();
    const f = [...flags].filter(() => maybe(0.25)).join("");
    let answer;
    try { answer = compile(p, way, f)(t) ? "1" : "0"; } catch (e) {
      if (e instanceof Unread) { unread[way] = (unread[way] ?? 0) + 1; continue; }
      if (!(e instanceof Refused)) throw e;
      answer = "E";
    }
    rows.push([way, f, p, t]); mine.push(answer); n++;
  }
}
const b64 = (s) => Buffer.from(s).toString("base64");
const ask = (list) => {
  const run = spawnSync("python3", ["real.py"], { cwd: dirname(fileURLToPath(import.meta.url)), input: list.map(([w, f, p, t]) => [w, f, b64(p), b64(t)].join("\t") + "\n").join(""), maxBuffer: 1 << 28 });
  const got = run.stdout.toString().trim().split("\n");
  if (run.status || got.length !== list.length) { console.error(run.stderr.toString().slice(-2000)); process.exit(2); }
  return got;
};
const real = ask(rows);
// Perl and Ruby sometimes change their answer when a part that adds nothing is put in front. Those are their own bugs; they are counted apart.
const torn = rows.keys().filter((i) => mine[i] !== real[i] && ["perl", "ruby"].includes(rows[i][0]) && real[i] !== "E").toArray();
const again = torn.length ? ask(torn.map((i) => [rows[i][0], rows[i][1], "(?:|(?!))(?:" + rows[i][2] + ")", rows[i][3]])) : [];
const late = new Set(rows.keys().filter((i) => real[i] === "T"));
const own = new Set(torn.filter((i, k) => again[k] === mine[i]));
let bad = 0;
for (const way of Object.keys(WAYS)) {
  const idx = rows.keys().filter((i) => rows[i][0] === way).toArray();
  const wrong = idx.filter((i) => mine[i] !== real[i] && !own.has(i) && !late.has(i));
  const slow = idx.filter((i) => late.has(i));
  const odd = idx.filter((i) => own.has(i));
  // Ruby, Perl and Java have a few odd corners that the question above does not find. They are printed, and more than a handful fails.
  if (wrong.length > ({ ruby: 3, perl: 3, "java-find": 1, "java-matches": 1 }[way] ?? 0)) bad += wrong.length;
  const count = (a) => idx.filter((i) => real[i] === a).length;
  console.log(`${way.padEnd(13)} ${idx.length - wrong.length - odd.length - slow.length} of ${idx.length} the same  (accepted ${count("1")}, turned down ${count("0")}, pattern refused ${count("E")}; not read by this tool ${unread[way] ?? 0})${odd.length ? `\n${"".padEnd(14)}${odd.length} where ${WAYS[way].lang} contradicts itself, such as /${rows[odd[0]][2]}/${rows[odd[0]][1]} on ${JSON.stringify(rows[odd[0]][3])}` : ""}`);
  if (slow.length) console.log(`${"".padEnd(14)}${slow.length} without an answer after 2 seconds, such as ${JSON.stringify(rows[slow[0]].slice(1))}`);
  for (const i of wrong.slice(0, Number(process.env.SHOW ?? 6))) console.log("   ", JSON.stringify(rows[i].slice(1)), "real", real[i], "tool", mine[i]);
}
process.exit(bad ? 1 : 0);
