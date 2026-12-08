// Writes the "Today at a glance" cards into index.html as plain HTML (between <!--GLANCE--> and <!--/GLANCE-->),
// so search engines and AI answers read real forecast words instead of "Checking the forecast…".
// The page's own script still updates the headline line live for visitors.
// Run by .github/workflows/glance.yml; reads the Active site's published forecast files.
import {readFile, writeFile} from 'node:fs/promises';

const ACTIVE = 'https://active.islandsoutside.com/';
// One beach per island for the swim line (each has its own place page on the Active site).
const BEACH = {JM: 'hellshire-beach', KY: 'governor-s-beach', BB: 'carlisle-bay', TT: 'maracas-bay', GD: 'grand-anse-beach'};
const LINES = {
  am: {go: 'Great morning for an outdoor workout', caution: 'Morning workout is fine, take it easy', avoid: 'Tough morning outside, think indoors'},
  pm: {go: 'Looking good for an evening workout', caution: 'Evening is doable, with care', avoid: 'Think twice about outdoor plans this evening'},
  tam: {go: 'Set the alarm: tomorrow morning looks great', caution: 'Tomorrow morning is fine, with care', avoid: 'Tomorrow morning looks rough, plan indoors'},
};
const WORD = {go: 'go', caution: 'take care', avoid: 'skip it'};
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
// ACTIVE_LOCAL=<folder> reads a local build instead (for testing).
const getJson = async u => { if (process.env.ACTIVE_LOCAL) return JSON.parse(await readFile(process.env.ACTIVE_LOCAL + '/' + u.slice(ACTIVE.length), 'utf8'));
  const r = await fetch(u, {headers: {'cache-control': 'no-cache'}}); if (!r.ok) throw Error(`${u}: HTTP ${r.status}`); return r.json(); };
const localNow = tz => {
  const p = new Intl.DateTimeFormat('en-CA', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false}).formatToParts(new Date());
  const g = t => p.find(x => x.type === t).value;
  return {date: `${g('year')}-${g('month')}-${g('day')}`, hour: Number(g('hour')) % 24 + Number(g('minute')) / 60};
};
const sentence = s => { const a = String(s || '').trim().split(/\.\s/)[0].replace(/\.$/, ''); return a ? a.charAt(0).toLowerCase() + a.slice(1) : ''; };

const html = await readFile('index.html', 'utf8');
// The island list (names, flags, which cards carry alert lines) comes from the page itself, so the two never drift.
const lit = html.match(/const ISLANDS = (\[[\s\S]*?\n  \]);/);
if (!lit) throw Error('Could not find the island list in index.html');
const ISLANDS = new Function('return ' + lit[1])();   // our own page's literal, not outside data
if (ISLANDS.length < 5) throw Error('Could not read the island list from index.html');

const summary = await getJson(ACTIVE + 'data/summary.json');
const cards = [];
for (const i of ISLANDS) {
  const s = summary.islands.find(x => x.code === i.code);
  const tz = s?.tz || 'America/Jamaica', now = localNow(tz);
  const today = s?.days.find(d => d.date === now.date), tomorrow = s?.days.find(d => d.date > now.date);
  let pick = now.hour < 7 ? {d: today, k: 'am', kind: 'am', when: 'this morning'} : now.hour < 18.5 ? {d: today, k: 'pm', kind: 'pm', when: 'this evening'} : {d: tomorrow, k: 'am', kind: 'tam', when: 'tomorrow morning'};
  let w = pick.d && pick.d[pick.k];
  if (!w && tomorrow?.am) { pick = {d: tomorrow, k: 'am', kind: 'tam', when: 'tomorrow morning'}; w = tomorrow.am; }
  const band = w?.band || '';
  const line = w ? LINES[pick.kind][band] : 'Forecast coming soon';
  const sub = w ? `${s.place} · ${pick.when}, ${pick.k === 'am' ? '4:30–7:00 AM' : '4:30–6:30 PM'}` : '';
  // In words: today's two windows at the main place, tomorrow morning, and one beach.
  const part = (label, x) => x ? `${label} ${x.index}/10 (${WORD[x.band]}${x.band !== 'go' && x.advice ? ', ' + sentence(x.advice) : ''})` : '';
  const bits = [];
  if (today) bits.push(`${s.place} today: ` + [part('morning', today.am), part('evening', today.pm)].filter(Boolean).join(', ') + '.');
  if (tomorrow?.am) bits.push(`Tomorrow morning ${tomorrow.am.index}/10.`);
  let beachLink = '';
  try {
    const d = await getJson(ACTIVE + `data/${i.code.toLowerCase()}.json`);
    const b = d.locations.find(l => l.key === BEACH[i.code]);
    const bd = b?.days.find(x => x.date === now.date) || b?.days[0];
    const sw = bd?.windows.am?.scores?.swim, sea = bd?.windows.am?.sea;
    if (sw) { bits.push(`${b.name} swim: ${sw.index}/10 (${WORD[sw.index >= 7 ? "go" : sw.index >= 5 ? "caution" : "avoid"]}) ${bd.date === now.date ? 'this morning' : 'in the morning'}${sea?.waveM != null ? `, waves ${sea.waveM} m` : ''}.`);
      beachLink = ` · <a href="${ACTIVE}places/${b.key}/">${esc(b.name)}</a>`; }
  } catch (e) { console.log(`${i.code}: no swim line (${e.message})`); }
  const flag = i.flag.map(c => Array.isArray(c) ? `<i style="background:${c[0]};flex:${c[1]}"></i>` : `<i style="background:${c}"></i>`).join('');
  cards.push(`    <article class="island${band ? ' ' + band : ''}" id="isle-${i.code}">
      <div class="flag" aria-hidden="true">${flag}</div>
      <div class="island-body">
        <div class="isle-head"><img class="isle-flag" src="flags/${i.code.toLowerCase()}.svg" alt="" aria-hidden="true" width="30" height="20"><h3>${esc(i.name)}</h3><span class="badge" id="bd-${i.code}" aria-hidden="true">${w ? w.index : '–'}</span></div>
        <p class="glance" id="gl-${i.code}">${esc(line)}</p>
        <p class="glance-sub" id="gs-${i.code}">${esc(sub) || '&nbsp;'}</p>
        ${i.marine ? '<p class="alert" id="al-marine" hidden></p>' : ''}${i.code === 'JM' || i.code === 'TT' ? `<p class="alert" id="al-lightning-${i.code}" hidden></p>` : ''}
        ${bits.length ? `<p class="words">${esc(bits.join(' '))}</p>` : ''}
        <p class="isle-links"><a href="${ACTIVE}${i.path}">${esc(i.name)} forecast and every place</a>${beachLink}</p>
      </div>
    </article>`);
}
const stamp = new Intl.DateTimeFormat('en-GB', {timeZone: 'America/Jamaica', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true}).format(new Date(summary.generatedAt)).replace(' at ', ', ');
const block = `<!--GLANCE-->\n${cards.join('\n')}\n  <!--/GLANCE-->`;
const out = html.replace(/<!--GLANCE-->[\s\S]*?<!--\/GLANCE-->/, block)
  .replace(/(<p class="glance-when" id="glance-when">)[^<]*(<\/p>)/, `$1Forecast updated ${esc(stamp)} (Jamaica time).$2`);
if (out === html) { console.log('No change'); process.exit(0); }
await writeFile('index.html', out);
console.log(`Glance cards written (forecast from ${summary.generatedAt})`);
