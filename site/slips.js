// Finds texts that a check accepts although its writer did not mean to, and writes a stricter one.
import { WAYS, compile, parse, Refused, Unread } from "./regex.js";

const EXTRA = "anything";
const WIDTHLESS = ["caret", "dollar", "start", "end", "endish"];

const allNodes = (node, out = []) => {
  out.push(node);
  for (const x of node.options ?? node.list ?? (node.inner ? [node.inner] : [])) allNodes(x, out);
  return out;
};

function fits(c, item) {
  const s = String.fromCodePoint(c);
  if (item.t === "kind") return { d: /[0-9]/, w: /[A-Za-z0-9_]/, s: /\s/ }[item.k].test(s) !== item.no;
  if (item.t === "range") return c >= item.a && c <= item.b;
  return c === item.c;
}
const ORDER = [..."abcxyzABC1230_-.@ /:+"].map((c) => c.charCodeAt(0));

// A short text that the pattern was written for. `turn` varies it.
function sample(node, turn) {
  switch (node.t) {
    case "ch": return String.fromCodePoint(node.c);
    case "dot": return "aB1!c2"[turn() % 6];
    case "kind": case "set": {
      const ok = node.t === "kind" ? (c) => fits(c, node) : (c) => node.items.some((x) => fits(c, x)) !== node.no;
      const all = [...ORDER, ...Array.from({ length: 95 }, (_, i) => i + 32)].filter(ok);
      if (all.length) return String.fromCodePoint(all[turn() % Math.min(all.length, 40)]);
      const first = node.items?.find((x) => x.t !== "kind");
      return first ? String.fromCodePoint(first.a ?? first.c) : "";
    }
    case "group": return sample(node.inner, turn);
    case "or": return sample(node.options[turn() % node.options.length], turn);
    case "seq": return node.list.map((x, i) => (looseDot(node.list, i) ? "." : sample(x, turn))).join("");
    case "many": {
      const times = Math.min(node.hi, turn.tidy ? Math.max(node.lo, 3) : Math.max(node.lo, 1) + (turn() % 3));
      let s = "";
      for (let i = 0; i < times; i++) s += sample(node.inner, turn.tidy ? tidy(i) : turn);
      return s;
    }
  }
  return "";
}

// The first try reads well (abc, 1230), the later ones are mixed.
const tidy = (i) => Object.assign(() => i, { tidy: true });
function turner(seed) {
  let s = seed;
  return seed === 0 ? tidy(0) : () => (s = (s * 1103515245 + 12345) & 0x7fffffff) >>> 8;
}

// Example texts, one for each side of a top-level "|".
export function examples(pattern, flags = "") {
  const plain = flags.replace(/[mu]/g, "");
  const { tree } = parse(pattern, "plain", plain);
  const meant = compile(pattern, "plain", plain);
  return tree.options.map((o) => {
    for (let seed = 0; seed < 400; seed++) {
      const s = sample(o, turner(seed));
      if (s && s.length < 80 && meant(s)) return s;
    }
    return null;
  }).filter((s, i, all) => s !== null && all.indexOf(s) === i);
}

const plainText = (n) => n?.t === "ch" && /[A-Za-z0-9_-]/.test(String.fromCodePoint(n.c));
// example.com: a single dot between two plain letters was meant as a dot
const looseDot = (list, i) => list[i].t === "dot" && plainText(list[i - 1]) && plainText(list[i + 1]);
const looseDots = (tree) => allNodes(tree).filter((n) => n.t === "seq").flatMap(({ list }) => list.filter((_, i) => looseDot(list, i)));

const LANGUAGE = (way) => way.split("-")[0];

// The pattern without the anchors around it, each "|" side on its own.
function bare(pattern, fam, flags) {
  const { tree, src } = parse(pattern, fam, flags);
  if (src.length !== pattern.length) return null;
  const sides = tree.options.map((o) => {
    let list = o.list.slice(), begin = o.begin, stop = o.stop;
    while (list.length && WIDTHLESS.includes(list[0].t)) { const x = list.shift(); begin = x.at + (["caret", "dollar"].includes(x.t) ? 1 : 2); }
    while (list.length && WIDTHLESS.includes(list.at(-1).t)) stop = list.pop().at;
    return begin <= stop ? pattern.slice(begin, stop) : "";
  });
  return { text: sides.join("|"), many: sides.length > 1 };
}

function plainDigits(text) {
  let out = "", inside = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "\\") { const two = text.slice(i, i + 2); out += two === "\\d" ? (inside ? "0-9" : "[0-9]") : two; i++; continue; }
    if (c === "[") inside = true; else if (c === "]") inside = false;
    out += c;
  }
  return out;
}

// inside '…' PHP turns \\ into \, so every pair is doubled
const phpText = (s) => s.replaceAll("\\\\", "\\\\\\\\").replaceAll("'", "\\'");
// Perl and Ruby fill in variables inside /…/
const bareSign = (s, sign) => s.replace(/\\.|./gs, (x) => (x === sign ? "\\" + x : x));

function written(way, body, group, flags) {
  const g = group ? `(?:${body})` : body;
  const f = flags.replace("m", LANGUAGE(way) === "ruby" ? "m" : "");
  const slash = (s) => s.replace(/\\.|\//gs, (x) => (x === "/" ? "\\/" : x));
  const py = [...f].map((x) => `, re.${x.toUpperCase()}`).join(" |").replaceAll("|,", "|");
  const java = [...f].map((x) => ({ i: "Pattern.CASE_INSENSITIVE", s: "Pattern.DOTALL" })[x]).join(" | ");
  const jstr = body.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
  switch (LANGUAGE(way)) {
    case "js": return { way, pattern: `^${g}$`, flags: f, code: `/^${slash(g)}$/${f}.test(text)` };
    case "py": return body.includes('"') && body.includes("'") ? { way: "py-full", pattern: body, flags: f, code: `re.fullmatch(r"""${body}""", text${py})`, spoiled: body.endsWith('"') }
      : { way: "py-full", pattern: body, flags: f, code: `re.fullmatch(r${body.includes('"') ? `'${body}'` : `"${body}"`}, text${py})` };
    case "php": return { way, pattern: `\\A${g}\\z`, flags: f, code: `preg_match('/\\A${phpText(slash(g))}\\z/${f}', $text)` };
    case "ruby": return { way, pattern: `\\A${g}\\z`, flags: f, code: `text.match?(/\\A${bareSign(slash(g), "#")}\\z/${f})` };
    case "perl": return { way, pattern: `\\A${g}\\z`, flags: f, code: `$text =~ /\\A${bareSign(slash(g), "@")}\\z/${f}`, spoiled: /\$/.test(g.replace(/\\./gs, "")) };
    case "go": return { way, pattern: `^${g}$`, flags: f, code: `regexp.MustCompile(\`${f ? `(?${f})` : ""}^${g}$\`).MatchString(text)`, spoiled: body.includes("`") };
    case "java": return { way: "java-matches", pattern: body, flags: f, code: `Pattern.compile("${jstr}"${java ? ", " + java : ""}).matcher(text).matches()` };
  }
}

const TITLES = {
  "line-end": "A line break at the end",
  "line-before": "Another line above it",
  "line-after": "Another line below it",
  before: "Anything in front of it",
  after: "Anything behind it",
  dot: "Any character in place of a dot",
  range: "Signs that stand between Z and a",
  digits: "Digits of another alphabet",
};
const WHY = {
  "line-end": (l) => `In ${l}, $ also matches just before a line break that ends the text.`,
  "line-before": (l, fam) => (fam === "ruby" ? "In Ruby, ^ always means the start of a line, not of the text." : "With the m flag, ^ means the start of a line, not of the text."),
  "line-after": (l, fam) => (fam === "ruby" ? "In Ruby, $ always means the end of a line, not of the text." : "With the m flag, $ means the end of a line, not of the text."),
  before: (l, fam, split) => (split ? "The | splits the whole pattern, so ^ holds for the first side only." : "Nothing ties the pattern to the start of the text. Fine if you only search."),
  after: (l, fam, split) => (split ? "The | splits the whole pattern, so $ holds for the last side only." : "Nothing ties the pattern to the end of the text. Fine if you only check how it begins."),
  dot: () => "An unescaped . stands for any character. A real dot is written \\.",
  range: () => "[A-z] also holds [ \\ ] ^ _ and `. Letters are written [A-Za-z].",
  digits: (l) => `In ${l}, \\d takes the digits of every alphabet here. [0-9] takes ten.`,
};

export function check(pattern, way, flagText = "", goodText = null) {
  const fam = LANGUAGE(way), { lang, flags: known } = WAYS[way];
  const flags = [...flagText].filter((f) => known.includes(f)).join("");
  const base = { way, lang, call: WAYS[way].call, flags };
  let accepts, meant, good, tree;
  const noStart = /\{,\d+\}/.test(pattern.replace(/\\./gs, ""));
  if (fam === "php" && noStart) return { ...base, state: "misread", note: "Older PHP reads {,n} as plain text, newer PHP as a repeat (from PCRE2 10.43 on). Write {0,n}." };
  try {
    accepts = compile(pattern, way, flags);
    const all = parse(pattern, fam, flags).flags;
    if (/^\(\?[a-z]+\)/.test(pattern)) return { ...base, state: "unread", note: "settings such as (?i) at the start; tick the flags instead" };
    if (parse(pattern, fam, flags).src.length !== pattern.length) return { ...base, state: "unread", note: "letters outside a-z in the pattern" };
    const calm = all.replace(/[mu]/g, "") + (fam === "ruby" && all.includes("m") ? "s" : "");
    tree = parse(pattern, "plain", calm).tree;
    meant = compile(pattern, "plain", calm);
    good = goodText !== null ? [goodText] : examples(pattern, calm);
  } catch (e) {
    if (e instanceof Refused) return { ...base, state: "refused", note: e.message };
    if (e instanceof Unread) return { ...base, state: "unread", note: e.message };
    throw e;
  }
  if (goodText !== null && !accepts(goodText)) return { ...base, state: "example", note: "This pattern turns your own example down." };
  const own = allNodes(parse(pattern, fam, flags).tree);
  if (own.some((n) => n.literalAnchor)) return { ...base, state: "misread", note: "JavaScript reads \\A, \\Z and \\z as plain letters. Use ^ and $." };
  if (["js", "go"].includes(fam) && noStart && !good.some(accepts)) return { ...base, state: "misread", note: `${lang} reads {,n} as plain text. Write {0,n}.` };
  good = good.filter(accepts);
  if (!good.length) return { ...base, state: "example", note: "No text found that this pattern takes. Give one of your own." };

  const nodes = allNodes(tree);
  const dots = looseDots(tree);
  const wide = nodes.some((n) => n.t === "set" && !n.no && n.items.some((x) => x.t === "range" && x.a >= 65 && x.a <= 90 && x.b >= 97 && x.b <= 122));
  const split = tree.options.length > 1;

  const slips = [];
  const found = (id, text, from) => slips.some((s) => s.id === id) || slips.push({ id, title: TITLES[id], why: WHY[id](lang, fam, split && anchored(tree)), text, from });
  const slipsBy = (text) => !meant(text) && accepts(text);
  for (const g of good) {
    if (slipsBy(EXTRA + " " + g)) found("before", EXTRA + " " + g, g);
    if (slipsBy(g + " " + EXTRA)) found("after", g + " " + EXTRA, g);
  }
  const has = (id) => slips.some((s) => s.id === id);
  for (const g of good) {
    if (!has("before") && slipsBy(EXTRA + "\n" + g)) found("line-before", EXTRA + "\n" + g, g);
    if (!has("after") && slipsBy(g + "\n" + EXTRA)) found("line-after", g + "\n" + EXTRA, g);
    if (!has("after") && !has("line-after") && slipsBy(g + "\n")) found("line-end", g + "\n", g);
    const digit = g.search(/[0-9]/);
    if (nodes.some((n) => (n.t === "kind" && n.k === "d" && !n.no) || n.items?.some((x) => x.t === "kind" && x.k === "d" && !x.no) && !n.no)) {
      for (let i = digit; i >= 0 && i < g.length && !has("digits"); i++) {
        if (!/[0-9]/.test(g[i])) continue;
        const t = g.slice(0, i) + "٣" + g.slice(i + 1);
        if (slipsBy(t)) found("digits", t, g);
      }
    }
  }
  for (const g of good) {
    for (let i = 0; i < g.length; i++) {
      if (dots.length && g[i] === "." && !has("dot")) {
        const t = g.slice(0, i) + "x" + g.slice(i + 1), tight = compileTight(pattern, dots, flags);
        if (tight(g) && !tight(t) && accepts(t)) found("dot", t, g);
      }
      if (wide && /[A-Za-z]/.test(g[i]) && !has("range")) {
        const t = g.slice(0, i) + "^" + g.slice(i + 1);
        if (accepts(t) && !compileLetters(pattern, flags)(t)) found("range", t, g);
      }
    }
  }
  return { ...base, state: slips.length ? "slips" : "tight", good, slips, fix: slips.length ? repair(pattern, way, flags, good, slips) : null };
}

const anchored = (tree) => tree.options.some((o) => WIDTHLESS.includes(o.list[0]?.t) || WIDTHLESS.includes(o.list.at(-1)?.t));

const escapeDots = (pattern, dots) => [...dots].sort((a, b) => b.at - a.at).reduce((s, d) => s.slice(0, d.at) + "\\" + s.slice(d.at), pattern);
const letters = (pattern) => pattern.replace(/\\.|A-z/gs, (x) => (x === "A-z" ? "A-Za-z" : x));
const safe = (p, flags) => { try { return compile(p, "plain", flags.replace(/[mu]/g, "")); } catch { return () => true; } };
const compileTight = (pattern, dots, flags) => safe(escapeDots(pattern, dots), flags);
const compileLetters = (pattern, flags) => safe(letters(pattern), flags);

// Rewrites the check, then tries it: every example must pass and every slip must stop.
function repair(pattern, way, flags, good, slips) {
  const fam = LANGUAGE(way), ids = slips.map((s) => s.id);
  let p = pattern;
  if (ids.includes("dot")) {
p = escapeDots(p, looseDots(parse(p, "plain", "").tree));
  }
  if (ids.includes("range")) p = letters(p);
  const b = bare(p, fam, flags);
  if (!b) return null;
  const body = ids.includes("digits") ? plainDigits(b.text) : b.text;
  const fix = written(way, body, b.many, flags);
  if (fix.spoiled || /[\n\r]/.test(body)) return null;
  try {
    const now = compile(fix.pattern, fix.way, fix.flags);
    return good.every((g) => now(g)) && !slips.some((s) => now(s.text)) ? fix : null;
  } catch { return null; }
}

export { WAYS };
