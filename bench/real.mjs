import { readFileSync } from "node:fs";
import { createContext, Script } from "node:vm";
const text = (s) => Buffer.from(s, "base64").toString();
const box = createContext({});
const ask = new Script("try { new RegExp(p, f).test(t) ? '1' : '0' } catch { 'E' }");
const out = [];
for (const line of readFileSync(0, "utf8").split("\n").slice(0, -1)) {
  const [, flags, p, t] = line.split("\t");
  Object.assign(box, { p: text(p), f: flags, t: text(t) });
  try { out.push(ask.runInContext(box, { timeout: 2000 })); } catch { out.push("T"); }
}
console.log(out.join("\n"));
