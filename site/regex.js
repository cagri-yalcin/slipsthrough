// Answers one question: does this language accept this text with this pattern?
// It walks over sets of positions and never backtracks, so no pattern can hang it.

export const WAYS = {
  js: { lang: "JavaScript", call: "test()", flags: "imsu" },
  "py-match": { lang: "Python", call: "re.match()", flags: "ims", from: "start" },
  "py-search": { lang: "Python", call: "re.search()", flags: "ims" },
  "py-full": { lang: "Python", call: "re.fullmatch()", flags: "ims", from: "start", whole: true },
  php: { lang: "PHP", call: "preg_match()", flags: "imsu" },
  ruby: { lang: "Ruby", call: "match?", flags: "im" },
  perl: { lang: "Perl", call: "=~", flags: "ims" },
  go: { lang: "Go", call: "MatchString()", flags: "ims" },
  "java-find": { lang: "Java", call: "find()", flags: "ims" },
  "java-matches": { lang: "Java", call: "matches()", flags: "ims", from: "start", whole: true },
};

// Refused: the language itself rejects the pattern. Unread: this tool does not know the syntax.
export class Refused extends Error {}
export class Unread extends Error {}

const family = (way) => way.split("-")[0];
const LONG_S = 0x17f, KELVIN = 0x212a;
const between = (c, a, b) => c >= a && c <= b;
const asciiDigit = (c) => between(c, 48, 57);
const asciiWord = (c) => asciiDigit(c) || between(c, 65, 90) || between(c, 97, 122) || c === 95;
const uni = (re) => (c) => re.test(String.fromCodePoint(c));
const uniDigit = uni(/^\p{Nd}$/u);
const uniSpace = uni(/^[\t-\r \u0085\p{Z}]$/u);

function kinds(fam, flags) {
  const u = flags.includes("u");
  const space = (list) => (c) => list.includes(c);
  const six = space([9, 10, 11, 12, 13, 32]);
  const ascii = { d: asciiDigit, w: asciiWord, s: six, b: asciiWord };
  if (fam === "js") {
    const odd = u && flags.includes("i") ? (c) => asciiWord(c) || c === LONG_S || c === KELVIN : asciiWord;
    return { d: asciiDigit, w: odd, b: odd, s: uni(/^\s$/u) };
  }
  if (fam === "py") {
    const w = uni(/^[\p{L}\p{N}_]$/u);
    return { d: uniDigit, w, b: w, s: (c) => uniSpace(c) || between(c, 0x1c, 0x1f) };
  }
  if (fam === "perl") {
    const w = uni(/^[\p{Alphabetic}\p{M}\p{Nd}\p{Pc}\p{Join_Control}]$/u);
    return { d: uniDigit, w, b: w, s: uniSpace };
  }
  if (fam === "php" && u) {
    const w = uni(/^[\p{L}\p{N}_]$/u);
    return { d: uniDigit, w, b: w, s: uniSpace };
  }
  if (fam === "ruby") return { ...ascii, b: uni(/^[\p{Alphabetic}\p{M}\p{Nd}\p{Pc}]$/u) };
  if (fam === "go") {
    const w = flags.includes("i") ? (c) => asciiWord(c) || c === LONG_S || c === KELVIN : asciiWord;
    return { ...ascii, w, s: space([9, 10, 12, 13, 32]) };
  }
  return ascii;
}

function lineBreaks(fam) {
  if (fam === "js") return (c) => c === 10 || c === 13 || c === 0x2028 || c === 0x2029;
  if (fam === "java") return (c) => c === 10 || c === 13 || c === 0x85 || c === 0x2028 || c === 0x2029;
  return (c) => c === 10;
}

// The characters as the language sees them: bytes, UTF-16 units or whole characters.
export function units(text, fam, flags) {
  if (fam === "php" && !flags.includes("u")) return [...new TextEncoder().encode(text)];
  if (fam === "js" && !flags.includes("u")) return Array.from({ length: text.length }, (_, i) => text.charCodeAt(i));
  return [...text].map((c) => c.codePointAt(0));
}

const CONTROL = { n: 10, r: 13, t: 9, f: 12, v: 11 };
const code = (s) => s.charCodeAt(0);

export function parse(pattern, fam, flags) {
  const strict = fam === "js" && flags.includes("u");
  const src = units(pattern, fam, flags);
  let at = 0, depth = 0;
  const ch = (i = at) => (i < src.length ? String.fromCodePoint(src[i]) : "");
  const looking = (s) => [...s].every((c, i) => ch(at + i) === c);
  const eat = (s) => looking(s) && ((at += s.length), true);
  const refuse = (why) => { throw new Refused(why); };
  const unread = (why) => { throw new Unread(why); };

  const inline = /^\(\?([a-z]+)\)/.exec(pattern);
  if (inline) {
    if (fam === "js") refuse("JavaScript has no (?i) at the start of a pattern; the flags go after it");
    if (/[^ims]/.test(inline[1])) unread(`the setting ${inline[0]}`);
    if (fam === "ruby" && inline[1].includes("s")) refuse("Ruby has no s flag");
    flags += inline[1];
    at = inline[0].length;
  }

  function hex(n) {
    let s = "";
    while (s.length < n && /[0-9a-fA-F]/.test(ch())) { s += ch(); at++; }
    if (s.length < n) unread("an incomplete \\x or \\u");
    return parseInt(s, 16);
  }

  function escape(inClass) {
    const c = ch(at++);
    if (!c) refuse("the pattern ends in a lone \\");
    if ("dws".includes(c)) return { t: "kind", k: c, no: false };
    if ("DWS".includes(c)) return { t: "kind", k: c.toLowerCase(), no: true };
    if (c === "v" && (fam === "php" || fam === "perl" || fam === "java")) unread("\\v, which means any vertical space here");
    if (c in CONTROL) return { t: "ch", c: CONTROL[c] };
    if (c === "x") {
      const v = hex(2);
      if (v > 127) unread("\\x above 7f");
      return { t: "ch", c: v };
    }
    if (c === "u") {
      if (["php", "perl", "go"].includes(fam)) unread("\\u in this language");
      return { t: "ch", c: hex(4) };
    }
    if (!inClass && (c === "b" || c === "B")) return { t: "edge", no: c === "B" };
    if (!inClass && "AzZ".includes(c)) {
      if (fam === "js") {
        if (strict) refuse(`JavaScript has no \\${c}`);
        return { t: "ch", c: code(c), literalAnchor: true };
      }
      if (c === "Z" && fam === "go") refuse("Go has no \\Z; it is written \\z");
      if (c === "z" && fam === "py") refuse("Python before 3.14 has no \\z; it is written \\Z");
      return { t: c === "A" ? "start" : c === "z" || fam === "py" || fam === "plain" ? "end" : "endish" };
    }
    if (/[0-9A-Za-z]/.test(c)) unread(`\\${c}`);
    if (c.codePointAt(0) > 127) unread("an escaped letter outside a-z");
    if (strict && !"^$\\.*+?()[]{}|/".includes(c) && !(inClass && c === "-")) refuse(`with the u flag JavaScript does not allow \\${c}`);
    return { t: "ch", c: code(c) };
  }

  function set() {
    const no = eat("^");
    const items = [];
    if (ch() === "]") unread("a class that starts with ]");
    while (ch() !== "]") {
      if (at >= src.length) refuse("a [ is never closed");
      const one = member();
      if (ch() === "-" && ch(at + 1) !== "]" && at + 1 < src.length) {
        const dash = at++;
        if (ch() === "[" ) unread("a [ inside a class");
        const two = member();
        if (one.t === "kind" || two.t === "kind") {
          if (strict || fam === "py" || (fam === "go" && two.t === "kind") || (fam === "php" && one.t === "kind")) refuse("a range cannot start or end with \\w, \\d or \\s");
          if (["java", "ruby", "perl", "php"].includes(fam)) unread("a range that starts or ends with \\w, \\d or \\s");
          items.push(one, { t: "ch", c: 45 }, two);
          continue;
        }
        if (two.c < one.c) refuse("a range runs backwards");
        if (fam === "ruby" && two.c > 127 && flags.includes("i")) unread("a range outside a-z with the i flag");
        items.push({ t: "range", a: one.c, b: two.c, at: dash });
        continue;
      }
      items.push(one);
    }
    at++;
    return { t: "set", no, items };
  }

  function member() {
    const c = ch();
    if (c === "\\") { at++; if (ch() === "b") unread("\\b inside a class"); return escape(true); }
    if (c === "[" && (["java", "ruby"].includes(fam) || ":.=".includes(ch(at + 1)))) unread("a [ inside a class");
    if (["&&", "||", "--", "~~"].some(looking)) unread("a doubled sign inside a class");
    return { t: "ch", c: src[at++] };
  }

  function group() {
    if (++depth > 60) unread("more than 60 groups inside each other");
    let t = "group";
    if (eat("?")) {
      if (eat(":")) t = "group";
      else if (looking("=") || looking("!")) {
        t = ch(at++) === "=" ? "ahead" : "notahead";
        if (fam === "go") refuse(`Go has no (?${t === "ahead" ? "=" : "!"}…)`);
      } else {
        const rest = pattern.length === src.length ? pattern.slice(at) : "";
        const name = /^(P?)<([A-Za-z][A-Za-z0-9]*)>/.exec(rest);
        if (!name) unread("this kind of (?…) group");
        if (name[1] && ["js", "java", "ruby"].includes(fam)) refuse("(?P<name>…) is not known here; it is written (?<name>…)");
        if (!name[1] && fam === "py") refuse("Python writes a named group as (?P<name>…)");
        at += name[0].length;
      }
    } else if (looking("*")) unread("(*…)");
    const inner = either();
    if (!eat(")")) refuse("a ( is never closed");
    depth--;
    return { t, inner };
  }

  function atom() {
    const c = ch(), begin = at;
    if (c === "(") { at++; return group(); }
    if (c === "[") { at++; return set(); }
    if (c === "\\") { at++; return { ...escape(false), at: begin }; }
    if (c === ".") { at++; return { t: "dot", at: begin }; }
    if (c === "^") { at++; return { t: "caret", at: begin }; }
    if (c === "$") { at++; return { t: "dollar", at: begin }; }
    if ("*+?".includes(c)) refuse(`nothing stands before the ${c}`);
    if (c === "{" || c === "}" || c === "]") {
      if (strict) refuse(`with the u flag JavaScript does not allow a bare ${c}`);
      if (c === "{") unread("a bare {");
    }
    at++;
    return { t: "ch", c: src[begin], at: begin };
  }

  function braces() {
    let s = "", i = at;
    while (i < src.length && s.length < 14) { s += ch(i); if (ch(i++) === "}") break; }
    const m = /^\{(\d*)(,?)(\d*)\}$/.exec(s);
    if (!m || (!m[1] && !m[3])) return null;
    if (!m[1]) {
      if (fam === "java" || strict) refuse("{,n} is not allowed here; it is written {0,n}");
      if (fam === "php") unread("{,n}, which older and newer PHP read differently");
      if (["js", "go"].includes(fam)) return null; // plain text
    }
    at = i;
    const lo = Number(m[1] || 0), hi = m[2] ? (m[3] ? Number(m[3]) : Infinity) : lo;
    if (lo > 1000 || (hi !== Infinity && hi > 1000)) unread("a repeat of more than 1000");
    if (hi < lo) { if (fam === "ruby" || fam === "perl") unread("a repeat that runs backwards"); refuse("a repeat runs backwards"); }
    return { lo, hi, fixed: !m[2] };
  }

  function piece() {
    let node = atom();
    let r = null;
    if (eat("*")) r = { lo: 0, hi: Infinity };
    else if (eat("+")) r = { lo: 1, hi: Infinity };
    else if (eat("?")) r = { lo: 0, hi: 1 };
    else if (ch() === "{") {
      r = braces();
      if (!r) {
        if (!looking("{,")) unread("a bare {");
        return node;
      }
    }
    if (!r) return node;
    if (["caret", "dollar", "start", "end", "endish", "edge", "ahead", "notahead"].includes(node.t)) unread("a repeat after something that has no width");
    node = { t: "many", inner: node, lo: r.lo, hi: r.hi };
    if (eat("?") && r.fixed && fam === "ruby") node = { t: "many", inner: node, lo: 0, hi: 1 };
    if ("*+?".includes(ch()) && ch()) unread("a repeat after a repeat");
    if (ch() === "{" && !looking("{,")) unread("a repeat after a repeat");
    return node;
  }

  function either() {
    const options = [];
    do {
      const list = [];
      const begin = at;
      while (at < src.length && ch() !== "|" && ch() !== ")") {
        // {,5} as plain text
        if (looking("{,") && list.length && ["js", "go"].includes(fam) && !strict) { list.push({ t: "ch", c: src[at++], at: at - 1 }); continue; }
        list.push(piece());
        // Ruby gives odd answers here: "ab".match?(/\Z.*/m) is false
        if (fam === "ruby" && ["end", "endish"].includes(list.at(-2)?.t) && list.at(-1).t === "many") unread("a repeat after \\Z or \\z");
      }
      options.push({ t: "seq", list, begin, stop: at });
    } while (eat("|"));
    return { t: "or", options };
  }

  const tree = either();
  if (at < src.length) refuse("a ) has no (");
  return { tree, flags, src };
}

function relatives(c, fam, flags) {
  if (!flags.includes("i")) return [c];
  const narrow = fam === "java" || fam === "plain" || (fam === "php" && !flags.includes("u"));
  const out = new Set([c]);
  if (between(c, 65, 90)) out.add(c + 32);
  if (between(c, 97, 122)) out.add(c - 32);
  if (narrow) return [...out];
  const s = String.fromCodePoint(c);
  for (const o of [s.toLowerCase(), s.toUpperCase()]) if ([...o].length === 1 && (c > 127) === (o.codePointAt(0) > 127)) out.add(o.codePointAt(0));
  if (!(fam === "js" && !flags.includes("u"))) {
    if (c === 115 || c === 83 || c === LONG_S) [115, 83, LONG_S].forEach((x) => out.add(x));
    if (c === 107 || c === 75 || c === KELVIN) [107, 75, KELVIN].forEach((x) => out.add(x));
  }
  return [...out];
}

export function compile(pattern, way, flagText = "") {
  const fam = family(way);
  const { tree, flags } = parse(pattern, fam, flagText);
  const kind = kinds(fam, flags), isBreak = lineBreaks(fam);
  const dotAll = fam === "ruby" ? flags.includes("m") : flags.includes("s");
  const lines = fam === "ruby" || (flags.includes("m") && fam !== "plain");
  const how = WAYS[way] ?? { from: "start", whole: true };

  return function accepts(string) {
    const text = units(string, fam, flags), n = text.length;
    const kin = text.map((c) => relatives(c, fam, flags));

    const lastBreak = (p) => {
      if (p === n) return true;
      if (fam === "java") {
        if (p === n - 2 && text[p] === 13 && text[p + 1] === 10) return true;
        return p === n - 1 && isBreak(text[p]) && !(text[p] === 10 && p > 0 && text[p - 1] === 13);
      }
      return p === n - 1 && text[p] === 10;
    };
    const lineStart = (p) => {
      if (p === 0) return !(fam === "java" && n === 0);
      if (!isBreak(text[p - 1])) return false;
      if (["perl", "php", "ruby", "java"].includes(fam) && p === n) return false;
      return !(fam === "java" && text[p - 1] === 13 && text[p] === 10);
    };
    const lineEnd = (p) => {
      if (p === n) return true;
      if (!isBreak(text[p])) return false;
      return !(fam === "java" && text[p] === 10 && p > 0 && text[p - 1] === 13);
    };
    const word = (p) => p >= 0 && p < n && kind.b(text[p]);
    const has = (item, i) => {
      if (item.t === "kind") return kind[item.k](text[i]) !== item.no;
      if (item.t === "range") return kin[i].some((c) => between(c, item.a, item.b));
      return kin[i].includes(item.c);
    };

    function step(node, from) {
      const out = new Set();
      const keep = (test) => { for (const p of from) if (test(p)) out.add(p); return out; };
      const eat = (test) => { for (const p of from) if (p < n && test(p)) out.add(p + 1); return out; };
      switch (node.t) {
        case "ch": case "kind": case "range": return eat((p) => has(node, p));
        case "dot": return eat((p) => dotAll || !isBreak(text[p]));
        case "set": return eat((p) => node.items.some((x) => has(x, p)) !== node.no);
        case "start": return keep((p) => p === 0);
        case "end": return keep((p) => p === n);
        case "endish": return keep(lastBreak);
        case "caret": return keep(lines ? lineStart : (p) => p === 0);
        case "dollar": return keep(lines ? lineEnd : fam === "js" || fam === "go" || fam === "plain" ? (p) => p === n : lastBreak);
        case "edge": return keep((p) => (word(p - 1) !== word(p)) !== node.no && !(fam === "py" && node.no && n === 0));
        case "ahead": return keep((p) => step(node.inner, new Set([p])).size > 0);
        case "notahead": return keep((p) => step(node.inner, new Set([p])).size === 0);
        case "group": return step(node.inner, from);
        case "or": for (const o of node.options) for (const p of step(o, from)) out.add(p); return out;
        case "seq": { let now = from; for (const x of node.list) { if (!now.size) break; now = step(x, now); } return now; }
        case "many": {
          let now = from;
          for (let i = 0; i < node.lo && now.size; i++) now = step(node.inner, now);
          for (const p of now) out.add(p);
          for (let i = node.lo; i < node.hi && now.size; i++) {
            const next = new Set();
            for (const p of step(node.inner, now)) if (!out.has(p)) { out.add(p); next.add(p); }
            now = next;
          }
          return out;
        }
      }
      throw new Error(node.t);
    }

    const starts = how.from === "start" ? [0] : Array.from({ length: n + 1 }, (_, i) => i);
    const ends = step(tree, new Set(starts));
    return how.whole ? ends.has(n) : ends.size > 0;
  };
}
