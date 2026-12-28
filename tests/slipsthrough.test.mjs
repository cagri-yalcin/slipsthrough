import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { compile, Refused, Unread } from "../site/regex.js";
import { check, WAYS } from "../site/slips.js";

const ids = (...a) => (check(...a).slips ?? []).map((s) => s.id);
const cli = (...a) => spawnSync(process.execPath, [fileURLToPath(new URL("../bin/slipsthrough.mjs", import.meta.url)), ...a], { encoding: "utf8" });

test("$ and a line break at the end", () => {
  const takes = Object.keys(WAYS).filter((w) => compile("^[a-z]+$", w)("abc\n"));
  assert.deepEqual(takes, ["py-match", "py-search", "php", "ruby", "perl", "java-find"]);
  assert.deepEqual(Object.keys(WAYS).filter((w) => compile("^[a-z]+$", w)("abc\nx")), ["ruby"]);
});

test("what slips through, and the stricter check", () => {
  assert.deepEqual(ids("^[a-z]+$", "js"), []);
  assert.deepEqual(ids("^[a-z]+$", "ruby"), ["line-before", "line-after"]);
  assert.deepEqual(ids("^cat|dog$", "go"), ["after", "before"]);
  assert.deepEqual(ids("^www.example.com$", "js"), ["dot"]);
  assert.deepEqual(ids("^[A-z]+$", "js"), ["range"]);
  assert.deepEqual(ids("^\\d+$", "py-full"), ["digits"]);
  assert.deepEqual(ids("^\\d+$", "js", "m"), ["line-before", "line-after"]);
  assert.equal(check("^cat|dog$", "php").fix.code, "preg_match('/\\A(?:cat|dog)\\z/', $text)");
  assert.equal(check("^\\d+$", "py-match").fix.code, 're.fullmatch(r"[0-9]+", text)');
  assert.equal(check("^a@b.co$", "perl").fix.code, "$text =~ /\\Aa\\@b\\.co\\z/");
});

test("it says what it cannot do", () => {
  assert.throws(() => compile("(?=a)", "go"), Refused);
  assert.throws(() => compile("(a", "js"), Refused);
  assert.throws(() => compile("(a)\\1", "js"), Unread);
  assert.equal(check("(a)\\1", "php").state, "unread");
  assert.equal(check("\\A[a-z]+\\z", "js").state, "misread");
  assert.equal(check("^[a-z]{,5}$", "js").state, "misread");
  assert.match(check("^[a-z]{,5}$", "php").note, /Older PHP/);
  assert.equal(check("^a$", "js", "", "b").state, "example");
});

test("no pattern hangs it", () => {
  const start = Date.now();
  assert.equal(compile("^(a+)+$", "js")("a".repeat(400) + "!"), false);
  check("^((a*)*)*b|((x+)+)+$", "ruby");
  check("(".repeat(5000), "js");
  assert.ok(Date.now() - start < 4000);
});

test("the command line", () => {
  let r = cli("^[a-z]+$", "--in", "python");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /LETS IN "abc\\n"/);
  assert.match(r.stdout, /re\.fullmatch\(r"\[a-z\]\+", text\)/);
  assert.equal(cli("^[a-z]+$", "--in", "js").status, 0);
  assert.equal(cli("(a", "--in", "js").status, 2);
  assert.equal(cli().status, 2);
  assert.equal(cli("--in", "cobol", "a").status, 2);
  const file = join(mkdtempSync(join(tmpdir(), "slips-")), "p.txt");
  writeFileSync(file, "# names\r\n^[a-z]+$\r\n\r\n^cat|dog$\r\n");
  r = cli("--file", file, "--json");
  assert.deepEqual(JSON.parse(r.stdout).map((x) => x.pattern), ["^[a-z]+$", "^cat|dog$"]);
});
