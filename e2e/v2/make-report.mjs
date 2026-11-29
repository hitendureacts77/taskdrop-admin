// Builds the tables of docs/admin-redesign/08-test-report.md from results/flows.json and results/render-*.json.
// Usage: node e2e/v2/make-report.mjs > tables.md   (the hand-written parts of the report are kept separately)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'results');
const flows = fs.existsSync(path.join(dir, 'flows.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'flows.json'), 'utf8')) : [];
const AREAS = ['money', 'disputes', 'people', 'dashboard', 'safety', 'crm', 'reports', 'settings', 'rules-audit', 'catalog-feedback-promotions', 'search-badges-signin'];
const esc = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');

const out = [];
const totals = {};
for (const area of AREAS) {
  const pages = fs.readdirSync(dir).filter((f) => f.startsWith(`render-${area}-`) && f.endsWith('.json') && ['admin', 'finance', 'support', 'sales', 'viewer'].includes(f.slice(`render-${area}-`.length, -5))).flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  const rows = flows.filter((f) => f.area === area);
  const t = (totals[area] = { PASS: 0, FAIL: 0, BLOCKED: 0 });
  out.push(`### ${area}\n`);
  out.push('| Feature | F-ID | Direction | Result | Evidence |');
  out.push('|---|---|---|---|---|');
  // (a) one row per role from the page matrix.
  const roles = [...new Set(pages.map((p) => p.role))];
  for (const role of roles) {
    const mine = pages.filter((p) => p.role === role);
    const bad = mine.filter((p) => p.problems.length);
    const verdict = bad.length ? 'FAIL' : 'PASS';
    t[verdict]++;
    const routes = [...new Set(mine.map((p) => p.route))].length;
    const ev = bad.length
      ? [...new Set(bad.map((p) => `${p.route} ${p.width}/${p.theme}: ${p.problems.join('; ')}`))].slice(0, 4).join('<br>')
      : `${routes} pages × ${mine.length / Math.max(routes, 1)} looks, no problem; e.g. \`${mine[0]?.shot ?? ''}\``;
    out.push(`| Pages render as ${role} | (a) | ${role === 'sales' || role === 'viewer' ? 'role' : 'admin'} | ${verdict} | ${esc(ev)} |`);
  }
  if (!roles.length) out.push('| Pages render (all roles) | (a) | admin | BLOCKED | page matrix not run |');
  for (const r of rows) {
    t[r.verdict]++;
    out.push(`| ${esc(r.feature)} | ${r.fid} | ${r.direction} | ${r.verdict} | ${esc(r.evidence)} |`);
  }
  out.push('');
}
const head = ['| Area | PASS | FAIL | BLOCKED |', '|---|---|---|---|', ...AREAS.map((a) => `| ${a} | ${totals[a].PASS} | ${totals[a].FAIL} | ${totals[a].BLOCKED} |`)];
const sum = Object.values(totals).reduce((s, x) => ({ PASS: s.PASS + x.PASS, FAIL: s.FAIL + x.FAIL, BLOCKED: s.BLOCKED + x.BLOCKED }), { PASS: 0, FAIL: 0, BLOCKED: 0 });
head.push(`| **All** | **${sum.PASS}** | **${sum.FAIL}** | **${sum.BLOCKED}** |`);
process.stdout.write(`${head.join('\n')}\n\n${out.join('\n')}`);
