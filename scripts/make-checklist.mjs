// Generates docs/CLIENT_CONTENT_CHECKLIST.md from the central data files so the
// questionnaire always matches the field keys. Run: npm run checklist
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContent, collectFields } from '../src/lib/content.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { business, hire, menu } = loadContent();
const row = (key, q, fmt = '') => `| \`${key}\` | ${q} | ${fmt} | |`;
const head = '| Field key | Question | Expected format | Your answer |\n| --- | --- | --- | --- |';
const L = [];
L.push('# Amica Café – client content checklist', '',
  'Please answer what you can. Anything left blank stays as a clearly marked placeholder on the preview site.',
  'You do not need to edit any code: send the answers back and they will be added for you to review.', '',
  'Only questions that are still open are listed; everything already answered is on the site.', '');

L.push('## 1. The café', '', head);
for (const { path: p, field } of collectFields(business, 'business'))
  if (field.status === 'pending' && !p.includes('hours.opening')) L.push(row(p.replace(/^business\./, ''), field.question || field.placeholder));
if (business.hours.opening.some((d) => d.status === 'pending')) {
  L.push('', '## 2. Opening hours', '', '| Day | Opens | Closes | Notes |', '| --- | --- | --- | --- |');
  for (const d of business.hours.opening.filter((d) => d.status === 'pending')) L.push(`| ${d.day} | | | |`);
}
L.push('', '## 3. Facilities (Yes / No / details)', '', '| Field key | Facility | Yes or No | Details |', '| --- | --- | --- | --- |');
for (const f of business.facilities.filter((f) => f.available === null)) L.push(`| \`facilities.${f.key}\` | ${f.label} | | |`);
L.push('', '## 4. Menu', '', head,
  row('menu.clientApprovedCurrent', `Is the supplied menu PDF (${menu.source.file}) the latest version, with current prices?`, 'Yes / No'),
  row('menu.currency', 'Prices are printed without a £ sign. Please confirm all prices are in pounds.', 'Yes / No'),
  row('menu.softDrinks', 'Do you sell juices or soft drinks (one photo shows orange juice)? If so, which, and at what price?', 'List'),
  row('menu.serviceCharge', 'Is there any service charge or other note that should appear with the menu?', 'Text'));
L.push('', '## 5. Private hire and groups');
for (const s of hire.sections) {
  const open = s.fields.filter((f) => f.status === 'pending');
  if (!open.length) continue;
  L.push('', `### ${s.title}`, '', head);
  for (const f of open) L.push(row(f.key, f.question, f.format));
}
L.push('', '## 6. Photographs', '',
  '- [ ] Photograph of Anna and Anita (the site currently shows an empty placeholder)',
  '- [ ] Interior photographs of the café',
  '- [ ] Exterior / shopfront photograph',
  '- [ ] More photographs of the space set up for a celebration or group (two received so far)',
  '- [ ] Logo as a vector file (SVG, AI, EPS or PDF) if you have one',
  '- [ ] Confirmation that you own or have permission to publish the supplied food photographs (several carry a small camera-icon mark in the corner)',
  '- [ ] Do the smoothies, latte and orange juice in the photographs represent drinks you sell?', '');
fs.writeFileSync(path.join(root, 'docs/CLIENT_CONTENT_CHECKLIST.md'), L.join('\n'));
console.log('Wrote docs/CLIENT_CONTENT_CHECKLIST.md');
