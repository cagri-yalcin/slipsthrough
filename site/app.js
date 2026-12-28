import { WAYS, check } from "./slips.js";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

// The part that should not be there is red, and a line break is a sign you can see.
function shown(text, from) {
  const parts = [];
  let lead = 0, tail = 0;
  if (text.endsWith(from)) tail = from.length;
  else while (lead < from.length && text[lead] === from[lead]) lead++;
  while (tail < from.length - lead && text.at(-1 - tail) === from.at(-1 - tail)) tail++;
  const mark = (s) => s.replaceAll("\n", "↵").replaceAll("٣", "\u2066٣\u2069");
  if (lead) parts.push(mark(text.slice(0, lead)));
  parts.push(el("b", {}, mark(text.slice(lead, text.length - tail))));
  if (tail) parts.push(mark(text.slice(text.length - tail)));
  return parts;
}

function row(r, open) {
  const who = el("span", { className: "who" }, el("b", {}, r.lang), el("code", {}, r.call));
  if (r.state !== "slips") {
    const text = { tight: "Nothing found that slips through", refused: `This pattern does not work here: ${r.note}`, unread: `Not looked at: ${r.note} is not known to this tool`, misread: r.note, example: r.note }[r.state];
    return el("div", { className: "calm" }, who, el("span", { className: "gets" }, text));
  }
  const slip = (s) => el("span", { className: "slip" }, ...shown(s.text, s.from));
  const inside = el("div", { className: "inside" }, el("ul", {}, ...r.slips.map((s) => el("li", {}, el("strong", {}, s.title), el("p", {}, s.why)))));
  if (r.fix) {
    const copy = el("button", { type: "button" }, "Copy");
    copy.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(r.fix.code); copy.textContent = "Copied"; } catch { copy.textContent = "Select it by hand"; }
      setTimeout(() => { copy.textContent = "Copy"; }, 1600);
    });
    inside.append(el("p", {}, "This one takes only the whole text:"), el("div", { className: "fix" }, el("code", {}, r.fix.code), copy));
  } else inside.append(el("p", {}, "No stricter version could be written for this one."));
  return el("details", { open }, el("summary", {}, who, el("span", { className: "gets" }, ...r.slips.map(slip))), inside);
}

let opened = "py-match";
function draw() {
  const pattern = $("pattern").value, good = $("good").value || null;
  const flags = [...document.querySelectorAll("[type=checkbox]:checked")].map((c) => c.value).join("");
  $("list").replaceChildren(); $("note").replaceChildren(); $("more").textContent = "";
  $("sign").textContent = pattern || " ";
  if (!pattern) { $("answer").textContent = "Type a pattern."; return; }
  if (pattern.length > 500) { $("answer").textContent = "That is longer than 500 signs."; return; }
  const all = Object.keys(WAYS).map((way) => check(pattern, way, flags, good));
  const loose = all.filter((r) => r.state === "slips"), read = all.filter((r) => r.state === "slips" || r.state === "tight");
  const langs = (list) => new Set(list.map((r) => r.lang)).size;
  if (!read.length) $("answer").textContent = "This pattern could not be tested.";
  else if (!loose.length) $("answer").textContent = "Nothing found that slips through.";
  else $("answer").textContent = `Something slips through in ${langs(loose)} of ${langs(read)} languages.`;
  if (loose.length) {
    $("more").textContent = "Each white slip is a text that gets past the check. ↵ stands for a line break. Open a row to see why, and how to stop it.";
    const s = (loose.find((r) => r.way === opened) ?? loose[0]).slips[0];
    $("note").append(...shown(s.text, s.from));
  } else if (read.length) $("more").textContent = "It was tried with extra lines, extra text on both sides, odd digits and a few common slips of the pen. That is not a proof.";
  const first = loose.find((r) => r.way === opened) ?? loose[0];
  $("list").append(...all.map((r) => {
    const e = row(r, r === first);
    e.addEventListener("toggle", () => { if (e.open) opened = r.way; });
    return e;
  }));
}

for (const b of document.querySelectorAll("[data-p]")) b.addEventListener("click", () => { $("pattern").value = b.dataset.p; $("good").value = ""; draw(); });
$("ask").addEventListener("input", draw);
$("ask").addEventListener("submit", (e) => e.preventDefault());

const END = { js: "$", "py-match": "\\Z, or use re.fullmatch()", php: "\\z", perl: "\\z", ruby: "\\A and \\z", go: "$", "java-find": "\\z, or use matches()" };
for (const [way, end] of Object.entries(END)) {
  const slips = check("^[a-z]+$", way).slips ?? [];
  const has = (id) => slips.some((s) => s.id === id);
  const cell = (yes) => el("td", { className: yes ? "in" : "" }, yes ? "gets in" : "stopped");
  $("table").append(el("tr", {}, el("th", { scope: "row" }, WAYS[way].lang), cell(has("line-end") || has("line-after")), cell(has("line-after")), el("td", {}, el("code", {}, end))));
}
draw();
