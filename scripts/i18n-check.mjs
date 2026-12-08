#!/usr/bin/env node
// Lists UI text that is not translated yet (same rules as src/lib/i18n.test.ts), with file:line.
// usage: node scripts/i18n-check.mjs [path-prefix ...]   e.g. node scripts/i18n-check.mjs src/views/Sidebar.tsx
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const VI = /[ăâđêôơưĂÂĐÊÔƠƯÀ-ÖØ-öø-ÿẠ-ỹ]/;
const CALL = /\btk?\((['"`])((?:\\.|(?!\1).)*)\1/g;
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const isSrc = (f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.startsWith('src/test/') && !f.startsWith('src/lib/i18n/');
const keys = new Set();
for (const f of walk('src/lib/i18n/en')) for (const m of readFileSync(f, 'utf8').matchAll(/^\s*'((?:\\.|[^'])*)'\s*:/gm)) keys.add(m[1].replace(/\\'/g, "'"));
const only = process.argv.slice(2);
let n = 0;
for (const f of walk('src').filter(isSrc).filter((f) => !only.length || only.some((p) => f.startsWith(p)))) {
  readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    const s = line.trim();
    if (s.startsWith('//') || s.startsWith('*') || s.startsWith('/*') || line.includes('i18n-ignore')) return;
    const rest = line.replace(/\/\/.*$/, '').replace(CALL, 't()').replace(/\/\*.*?\*\//g, '');
    if (VI.test(rest)) console.log(`UNWRAPPED ${f}:${i + 1}  ${s.slice(0, 110)}`), n++;
    for (const [, , k] of line.matchAll(CALL)) if (VI.test(k) && !k.includes('${') && !keys.has(k.replace(/\\'/g, "'"))) console.log(`NO-EN     ${f}:${i + 1}  ${k}`), n++;
  });
}
console.log(n ? `${n} problem(s)` : 'i18n: all UI text translated');
process.exitCode = n ? 1 : 0;
