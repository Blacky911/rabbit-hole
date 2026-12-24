// UI for the research phase: breed selection, hutch box panel, scale, logbook, sleep confirmation.
import { L, num } from '../core/L';
import { getLang } from '../core/i18n';
import type { Inventory } from '../core/state';
import { BREED_ORDER, BREEDS, endAge, refWeight, startAge, type BreedData, type BreedId } from '../data/breeds';
import { CYCLES, FEEDS, type FeedId, type Raising, type RabbitSim } from '../game/raising';
import { iconEl } from './icons';
import { h } from './dom';

const css = `
.breeds { display:grid; grid-template-columns: repeat(3, minmax(250px, 1fr)); gap:10px; }
.bcard { border:1px solid var(--line); border-radius:10px; padding:12px; background:rgba(255,255,255,0.04); cursor:pointer; position:relative; }
.bcard:hover { background:rgba(255,255,255,0.08); }
.bcard.sel { border-color:var(--accent); box-shadow:0 0 0 2px var(--accent) inset; }
.bcard .sw { width:34px; height:34px; border-radius:50%; float:right; border:2px solid rgba(255,255,255,0.5); }
.bcard h3 { margin:0 0 4px; font-size:16px; }
.bcard p { margin:0 0 8px; font-size:12.5px; color:var(--ink-dim); line-height:1.4; min-height:52px; }
.bcard table { width:100%; font-size:12.5px; border-collapse:collapse; }
.bcard td { padding:2px 0; } .bcard td:last-child { text-align:right; font-weight:700; }
.bcard .est { color:#ffb86b; font-weight:700; }
.bcard .src { font-size:10.5px; color:var(--ink-dim); margin-top:6px; line-height:1.3; }
.names { display:flex; gap:8px; margin-top:12px; align-items:center; flex-wrap:wrap; }
.names input { font:600 14px var(--font); padding:7px 9px; border-radius:7px; border:1px solid var(--line); background:rgba(0,0,0,0.35); color:var(--ink); width:150px; }
.foot { display:flex; justify-content:space-between; align-items:center; margin-top:14px; gap:12px; }
.small { font-size:12px; color:var(--ink-dim); }
.boxp { width:min(620px, 94vw); box-sizing:border-box; }
.boxp .feedrow { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); }
.boxp .feedbtn { min-width:0; height:48px; padding:5px 8px; text-align:left; }
.boxp .feedbtn .ic { flex:0 0 auto; }
.boxp .feedbtn .t { min-width:0; display:flex; flex-direction:column; line-height:1.15; }
.boxp .feedbtn .t b, .boxp .feedbtn .t small { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.boxp .feedbtn .t small { font-weight:600; font-size:11.5px; opacity:.8; }
.boxp .feedrow .warn { grid-column:1 / -1; }
.boxp .acts { display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); }
.boxp .acts button { min-width:0; height:48px; padding:4px 6px; font-size:13px; line-height:1.15; display:flex; flex-direction:column; align-items:center; justify-content:center; }
.boxp .acts button b, .boxp .acts button small { max-width:100%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.boxp .acts button small { font-weight:600; font-size:11.5px; opacity:.8; }
.boxp .stat { display:grid; grid-template-columns: 1fr auto; gap:4px 16px; font-size:14px; margin-bottom:12px; }
.boxp .stat b { text-align:right; }
.feedrow { display:flex; gap:8px; flex-wrap:wrap; margin:8px 0 12px; }
.feedbtn { display:flex; gap:8px; align-items:center; padding:7px 10px; }
.feedbtn .ic { width:30px; height:30px; border-radius:6px; background-size:120%; background-position:center; background-repeat:no-repeat; display:flex; align-items:center; justify-content:center; font-weight:900; }
.acts { display:flex; gap:8px; flex-wrap:wrap; }
.ok { color:var(--good); font-weight:700; } .warn { color:#ffb86b; font-weight:700; } .bad { color:var(--bad); font-weight:700; }
.bar { height:10px; border-radius:5px; background:rgba(255,255,255,0.1); overflow:hidden; margin:4px 0 2px; }
.bar i { display:block; height:100%; background:var(--good); }
.scale { text-align:center; width:400px; max-width:94vw; box-sizing:border-box; }
.scale .lcd { box-sizing:border-box; width:100%; white-space:nowrap; overflow:hidden; font:700 54px monospace; background:#9fd18b; color:#132013; border-radius:10px; padding:16px 24px; margin:10px 0; letter-spacing:2px; box-shadow: inset 0 3px 8px rgba(0,0,0,0.35); }
.log { width:min(980px, 96vw); }
.log .tabs { display:flex; gap:6px; margin-bottom:10px; }
.log table { width:100%; border-collapse:collapse; font-size:14px; }
.log th { text-align:left; font-size:11px; letter-spacing:1px; text-transform:uppercase; color:var(--ink-dim); padding:6px; border-bottom:1px solid var(--line); }
.log td { padding:4px 6px; border-bottom:1px solid rgba(255,255,255,0.05); }
.log tr.cur td { background:rgba(255,207,74,0.08); }
.log input { width:110px; font:600 14px var(--font); padding:5px 7px; border-radius:6px; border:1px solid var(--line); background:rgba(0,0,0,0.35); color:var(--ink); }
.log input:focus { border-color:var(--accent); outline:none; }
.log .wrap { display:flex; gap:16px; align-items:flex-start; flex-wrap:wrap; }
.log .tbl { flex: 1 1 520px; max-height:56vh; overflow:auto; }
.log canvas { border-radius:8px; background:rgba(0,0,0,0.25); }
`;
let cssDone = false;
function ensureCss(): void {
  if (cssDone) return;
  cssDone = true;
  h('style', '', css, document.head);
}

export function breedName(b: BreedData): string {
  return getLang() === 'en' ? b.nameEn : b.nameCs;
}

// ------------------------------------------------------------------ breed selection (on the phone)
const breedCss = `
.bsel { display:flex; gap:14px; height:100%; min-height:0; }
.bsel .breeds { flex:1 1 56%; display:grid; grid-template-columns:repeat(3, 1fr); grid-auto-rows:1fr; gap:8px; min-width:0; }
.bsel .bcard { padding:8px 10px; display:flex; flex-direction:column; justify-content:center; gap:2px; min-height:0; }
.bsel .bcard h3 { font-size:14px; margin:0; padding-right:30px; line-height:1.15; }
.bsel .bcard .sw { width:26px; height:26px; position:absolute; right:8px; top:8px; float:none; }
.bsel .bcard .kv { font-size:11.5px; color:var(--ink-dim); line-height:1.35; }
.bsel .bcard .kv b { color:var(--ink); }
.bsel .bdet { flex:1 1 44%; min-width:0; display:flex; flex-direction:column; gap:6px; overflow-y:auto; padding-right:4px; }
.bsel .bdet h3 { margin:0; font-size:17px; }
.bsel .bdet p { margin:0; font-size:12.5px; color:var(--ink-dim); line-height:1.4; }
.bsel .bdet table { width:100%; font-size:12.5px; border-collapse:collapse; }
.bsel .bdet td { padding:1px 0; } .bsel .bdet td:last-child { text-align:right; font-weight:700; }
.bsel .bdet .est { color:#ffb86b; font-weight:700; }
.bsel .bdet .src { font-size:10.5px; color:var(--ink-dim); line-height:1.3; }
.bsel .names { margin-top:2px; gap:6px; }
.bsel .names input { width:104px; font-size:13px; padding:5px 7px; }
.bsel .names button { padding:5px 9px; font-size:12px; }
.bsel .foot { margin-top:auto; padding-top:4px; }
.bsel .foot .small { font-size:11px; }
`;
let breedCssDone = false;

export function renderBreedSelect(
  el: HTMLDivElement,
  st: { sel: BreedId | null; names: string[] },
  swatches: Record<BreedId, string>,
  onConfirm: () => void,
  rerender: () => void,
): void {
  ensureCss();
  if (!breedCssDone) {
    breedCssDone = true;
    h('style', '', breedCss, document.head);
  }
  const wrap = h('div', 'bsel', undefined, el);
  const grid = h('div', 'breeds', undefined, wrap);
  const det = h('div', 'bdet', undefined, wrap);
  for (const id of BREED_ORDER) {
    const b = BREEDS[id];
    const card = h('div', `bcard ${st.sel === id ? 'sel' : ''}`, undefined, grid);
    const sw = h('div', 'sw', undefined, card);
    sw.style.background = swatches[id];
    if (id === 'cs') sw.style.background = `radial-gradient(circle at 30% 35%, #111 0 18%, transparent 19%), radial-gradient(circle at 70% 70%, #111 0 14%, transparent 15%), #f4f4f0`;
    if (id === 'cal') sw.style.background = `radial-gradient(circle at 50% 50%, #f4f4f0 0 55%, #2b2420 56%)`;
    h('h3', '', breedName(b), card);
    const a0 = startAge(b);
    const a1 = endAge(b);
    h('div', 'kv', undefined, card).innerHTML = `⚖ ${num(refWeight(b, a0))} → <b>${num(refWeight(b, a1))} g</b>`;
    h('div', 'kv', undefined, card).innerHTML = `🔪 ${L('výtěžnost', 'dressing')} <b>${num(b.dp, 1)} %</b>`;
    card.onclick = () => {
      st.sel = id;
      rerender();
    };
  }
  // detail of the picked breed
  if (!st.sel) {
    h('h3', '', L('Výběr plemene pro výzkum', 'Choose a breed for your research'), det);
    h('p', '', L('Klepni na dlaždici plemene nahoře – tady dole uvidíš data z odborných studií (přírůstky, spotřebu krmiva i jatečnou výtěžnost).', 'Tap a breed tile above – its data from scientific studies (gains, feed intake, dressing percentage) shows up down here.'), det);
  } else {
    const b = BREEDS[st.sel];
    h('h3', '', breedName(b), det);
    h('p', '', getLang() === 'en' ? b.descEn : b.descCs, det);
    const tb = h('table', '', undefined, det);
    const a0 = startAge(b);
    const a1 = endAge(b);
    const adg = (refWeight(b, a1) - refWeight(b, a0)) / (a1 - a0);
    const row = (k: string, v: string, est = false) => {
      const tr = h('tr', '', undefined, tb);
      h('td', '', k, tr);
      h('td', est ? 'est' : '', v + (est ? ' *' : ''), tr);
    };
    row(L('Výkrm', 'Fattening'), `${a0}–${a1} ${L('dní', 'days')}`);
    row(L('Hmotnost', 'Weight'), `${num(refWeight(b, a0))} → ${num(refWeight(b, a1))} g`);
    row(L('Prům. přírůstek', 'Avg daily gain'), `${num(adg, 1)} g/${L('den', 'day')}`);
    row(L('Spotřeba krmiva', 'Feed intake'), `${b.intake} g/${L('den', 'day')}`, b.intakeEstimate);
    row(L('Konverze krmiva', 'Feed conversion'), `${num(b.fcr, 2)} kg/kg`, b.fcrEstimate);
    row(L('Jatečná výtěžnost', 'Dressing %'), `${num(b.dp, 1)} %`);
    const src = h('div', 'src', `${L('Zdroj', 'Source')}: ${b.source}`, det);
    const range = getLang() === 'en' ? b.rangeEn : b.rangeCs;
    if (range) h('div', '', `⚠ ${range}`, src);
    if (b.dpNote) h('div', '', `ℹ ${getLang() === 'en' ? b.dpNote.en : b.dpNote.cs}`, src);
    if (b.intakeEstimate || b.fcrEstimate) h('div', '', L('* odhad – ve studii neuvedeno, dopočteno z přírůstku a typické konverze', '* estimate – not reported in the study, derived from gain and typical FCR'), src);
  }
  const names = h('div', 'names', undefined, det);
  h('span', 'small', L('Jména:', 'Names:'), names);
  st.names.forEach((n, i) => {
    const inp = h('input', '', undefined, names);
    inp.value = n;
    inp.maxLength = 14;
    inp.oninput = () => (st.names[i] = inp.value.trim() || n);
  });
  const dice = h('button', '', `🎲 ${L('Náhodná', 'Random')}`, names);
  dice.onclick = () => {
    st.names = randomNames(st.names.length);
    rerender();
  };
  const foot = h('div', 'foot', undefined, det);
  h('span', 'small', L(`Všichni tři budou stejného plemene, krmení a vážení ${CYCLES} období.`, `All three of one breed, fed and weighed over ${CYCLES} periods.`), foot);
  const ok = h('button', 'primary', st.sel ? `${L('Vybrat', 'Choose')}: ${breedName(BREEDS[st.sel])}` : L('Vyber plemeno', 'Pick a breed'), foot);
  ok.disabled = !st.sel;
  ok.style.opacity = st.sel ? '1' : '0.5';
  ok.onclick = () => st.sel && onConfirm();
}

/** `n` different random rabbit names (CZ / EN pool), avoiding `except` */
export function randomNames(n: number, except: string[] = []): string[] {
  const pool = (getLang() === 'en' ? NAMES_EN : NAMES_CS).filter((x) => !except.includes(x));
  const out: string[] = [];
  for (let i = 0; i < n && pool.length; i++) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return out;
}

const NAMES_CS = ['Bobek', 'Chlupáč', 'Hopsalka', 'Ušák', 'Mrkvička', 'Pecka', 'Kulička', 'Fousek', 'Skokan', 'Čumáček', 'Bambule', 'Dráček', 'Kapučíno', 'Pírko', 'Šmudla', 'Ťapka', 'Žolík', 'Ořech', 'Vločka', 'Bublina', 'Pepík', 'Žužu', 'Brambůrek', 'Rozárka', 'Sněhulka', 'Kokos', 'Karamel', 'Rambo', 'Hugo', 'Lupínek'];
const NAMES_EN = ['Bobby', 'Fluffy', 'Hoppy', 'Thumper', 'Clover', 'Peanut', 'Biscuit', 'Whiskers', 'Pepper', 'Nibbles', 'Cocoa', 'Bramble', 'Snowball', 'Toffee', 'Pumpkin', 'Mochi', 'Pickle', 'Waffles', 'Hazel', 'Rambo', 'Hugo', 'Juniper', 'Nugget', 'Pip'];

// ------------------------------------------------------------------ hutch box
export interface BoxActions {
  feed: (id: FeedId, n: number) => void;
  water: () => void;
  clean: () => void;
  log?: () => void;
  weigh: () => void;
  close: () => void;
}

const FEED_ORDER: FeedId[] = ['pellets', 'hay', 'carrot', 'dandelion', 'kale', 'turbo'];

export function feedName(id: FeedId): string {
  const n: Record<FeedId, [string, string]> = {
    pellets: ['Granule (KKS)', 'Pellets'],
    hay: ['Seno', 'Hay'],
    carrot: ['Mrkev', 'Carrot'],
    dandelion: ['Pampeliška', 'Dandelion'],
    kale: ['Kapusta', 'Kale'],
    turbo: ['BunnyBoost™', 'BunnyBoost™'],
  };
  return L(n[id][0], n[id][1]);
}

export function renderBoxPanel(el: HTMLDivElement, i: number, raising: Raising, r: RabbitSim, inv: Inventory, a: BoxActions): void {
  ensureCss();
  el.classList.add('boxp');
  const h2 = h('h2', '', undefined, el);
  h('span', '', `${L('Box', 'Box')} ${i + 1}: ${r.name}`, h2);
  h('small', '', `[Esc] ${L('Zavřít', 'Close')}`, h2);
  const stat = h('div', 'stat', undefined, el);
  const S = (k: string, v: string, cls = '') => {
    h('span', '', k, stat);
    h('b', cls, v, stat);
  };
  const last = [...r.rows].reverse().find((x) => x.weightTrue !== null);
  S(L('Plemeno', 'Breed'), breedName(raising.breed));
  S(L('Věk', 'Age'), `${Math.round(raising.age)} ${L('dní', 'days')}`);
  S(L('Poslední vážení', 'Last weighing'), last ? `${num(last.weightTrue!)} g (${L('den', 'day')} ${last.day})` : L('zatím nevážen', 'not weighed yet'));
  if (!raising.finished) {
    const rec = raising.recommended(r);
    const given = raising.fedGrams(r);
    S(L(`Doporučená dávka na období (${num(raising.interval, 1)} dne)`, `Recommended ration for the period (${num(raising.interval, 1)} days)`), `≈ ${num(rec)} g ${L('granulí', 'pellets')}`);
    S(L('Podáno v tomto období', 'Given this period'), `${num(given)} g`, given === 0 ? 'warn' : 'ok');
    const bar = h('div', 'bar', undefined, el);
    const eq = FEED_ORDER.reduce((s, k) => s + r.fed[k] * FEEDS[k].equiv, 0);
    const fill = h('i', '', undefined, bar);
    fill.style.width = `${Math.min(100, (eq / rec) * 100)}%`;
    if (eq / rec > 1.3) fill.style.background = '#ffb86b';
    h('div', 'small', `${L('Krmná hodnota', 'Feed value')}: ${Math.round((eq / rec) * 100)} % ${L('potřeby', 'of requirement')}${
      given ? ' · ' + FEED_ORDER.filter((k) => r.fed[k]).map((k) => `${feedName(k)} ${r.fed[k]} g`).join(', ') : ''
    }`, el);
    h('div', 'small', L('Krmit (1 kus z inventáře):', 'Feed (1 unit from inventory):'), el).style.marginTop = '10px';
    const fr = h('div', 'feedrow', undefined, el);
    for (const id of FEED_ORDER) {
      const n = inv.count(id);
      if (n === 0) continue;
      const b = h('button', 'feedbtn', undefined, fr);
      iconEl(id, b, 'span');
      const tx = h('span', 't', undefined, b);
      h('b', '', feedName(id), tx);
      h('small', '', `+${FEEDS[id].grams} g · ${n}×`, tx);
      b.title = `${feedName(id)} +${FEEDS[id].grams} g (${n}×)`;
      b.onclick = () => a.feed(id, 1);
    }
    if (!fr.children.length) h('span', 'warn', L('Nemáš žádné krmivo – sežeň ho (stodola, záhony, louka).', 'You have no feed – go get some (barn, beds, lawn).'), fr);
  }
  const acts = h('div', 'acts', undefined, el);
  if (!raising.finished) {
    // the final day is weighing only – no water / bedding buttons
    // two fixed lines per button (label / what it uses) – the window never changes its layout (round 19 #12)
    const two = (b: HTMLButtonElement, top: string, sub?: string) => {
      h('b', '', top, b);
      if (sub) h('small', '', sub, b);
      return b;
    };
    const bw = two(h('button', r.watered ? '' : 'primary', undefined, acts) as HTMLButtonElement, r.watered ? `✓ ${L('Napojeno', 'Watered')}` : L('Napojit', 'Give water'), r.watered ? undefined : `${inv.count('water')}× ${L('kbelík', 'bucket')}`);
    bw.disabled = r.watered;
    bw.onclick = a.water;
    // a fresh box can be mucked out too (once per period) – the old bedding is still good for the compost
    const clean = r.dirty === 0 && !!r.cleanedNow;
    const bc = two(h('button', '', undefined, acts) as HTMLButtonElement, clean ? `✓ ${L('Čisto', 'Clean')}` : L('Vyčistit box', 'Clean & bed'), clean ? undefined : `${inv.count('straw')}× ${L('sláma', 'straw')}`);
    bc.disabled = clean;
    bc.onclick = a.clean;
  }
  const bweigh = h('button', r.weighedThisSession ? '' : 'primary', r.weighedThisSession ? `✓ ${L('Zváženo', 'Weighed')}` : `⚖ ${L('Zvážit', 'Weigh')}`, acts);
  bweigh.disabled = r.weighedThisSession;
  bweigh.onclick = a.weigh;
  if (a.log) {
    const bl = h('button', r.weighedThisSession ? 'primary' : '', `📖 ${L('Deník', 'Logbook')} [J]`, acts);
    bl.onclick = a.log;
  }
  h(
    'div',
    'small',
    raising.finished
      ? L('Poslední den: jen zvaž a zapiš hmotnost do deníku [J].', 'Final day: just weigh and write the weight into the logbook [J].')
      : L('Nezapomeň vše zapsat do deníku [J]: hmotnost i celkové podané krmivo v gramech.', "Don't forget to write everything into the logbook [J]: the weight and the total feed given in grams."),
    el,
  ).style.marginTop = '12px';
}

// ------------------------------------------------------------------ scale
export function renderScale(el: HTMLDivElement, name: string, value: string, settled: boolean, onClose: () => void, onLog?: () => void): void {
  ensureCss();
  el.classList.add('scale');
  h('h2', '', L('Digitální váha', 'Digital scale'), el).style.justifyContent = 'center';
  h('div', 'small', name, el);
  h('div', 'lcd', value, el);
  h('div', 'small', settled ? L('Hodnota ustálena. Zapiš ji do deníku!', 'Reading stable. Write it in the logbook!') : L('Králík se vrtí…', 'The rabbit is wriggling…'), el);
  const row = h('div', 'btns', undefined, el);
  row.style.cssText = 'display:flex;gap:8px;justify-content:center;margin-top:12px;flex-wrap:wrap';
  // one click writes the settled reading into the (phone) logbook – typing it by hand still works
  if (onLog) {
    const lb = h('button', 'primary', `📖 ${L('Zapsat do deníku', 'Write to logbook')}`, row);
    lb.disabled = !settled;
    lb.onclick = onLog;
  }
  const b = h('button', onLog ? '' : 'primary', L('Hotovo', 'Done'), row);
  b.disabled = !settled;
  b.onclick = onClose;
}

// ------------------------------------------------------------------ logbook
export function renderLogbook(el: HTMLDivElement, raising: Raising, tab: { i: number }, rerender: () => void): void {
  ensureCss();
  el.classList.add('log');
  const h2 = h('h2', '', undefined, el);
  h('span', '', `${L('Laboratorní deník', 'Lab logbook')} – ${breedName(raising.breed)}`, h2);
  h('small', '', `[J] ${L('Zavřít', 'Close')}`, h2);
  const tabs = h('div', 'tabs', undefined, el);
  raising.rabbits.forEach((r, i) => {
    const b = h('button', i === tab.i ? 'on' : '', `${i + 1}. ${r.name}`, tabs);
    b.onclick = () => {
      tab.i = i;
      rerender();
    };
  });
  const r = raising.rabbits[tab.i];
  const wrap = h('div', 'wrap', undefined, el);
  const tw = h('div', 'tbl', undefined, wrap);
  const tb = h('table', '', undefined, tw);
  const hr = h('tr', '', undefined, h('thead', '', undefined, tb));
  for (const c of ['#', L('Den', 'Day'), L('Věk (d)', 'Age (d)'), L('Krmivo za období (g)', 'Feed in period (g)'), L('Hmotnost (g)', 'Weight (g)')]) h('th', '', c, hr);
  const body = h('tbody', '', undefined, tb);
  const { weightRow, feedRow } = raising.currentRows(r);
  r.rows.forEach((row) => {
    const tr = h('tr', row === weightRow || row === feedRow ? 'cur' : '', undefined, body);
    h('td', '', String(row.cycle), tr);
    h('td', '', String(row.day), tr);
    h('td', '', String(row.age), tr);
    // feed cell
    const fc = h('td', '', undefined, tr);
    if (row.cycle === 0) fc.textContent = '—';
    else if (row === feedRow) cellInput(fc, row.feedEntered, (v) => (row.feedEntered = v), L('celkem gramů', 'total grams'));
    else if (row.feedTrue !== null) cellResult(fc, row.feedEntered, row.feedTrue);
    else fc.textContent = '';
    // weight cell
    const wc = h('td', '', undefined, tr);
    if (row === weightRow && raising.session < r.rows.length) {
      if (row.weightTrue === null) {
        wc.textContent = L('nejdřív zvaž', 'weigh first');
        wc.className = 'small';
      } else cellInput(wc, row.weightEntered, (v) => (row.weightEntered = v), 'g');
    } else if (row.weightTrue !== null) cellResult(wc, row.weightEntered, row.weightTrue);
  });
  // chart
  const cv = h('canvas', '', undefined, wrap);
  cv.width = 340;
  cv.height = 260;
  drawGrowthChart(cv, raising, tab.i);
  const acc = raising.accuracy();
  h('div', 'small', `${L('Uzavřené záznamy', 'Closed entries')}: ${acc.correct}/${acc.total} ${L('správně', 'correct')}${acc.missing ? ` · ${acc.missing} ${L('chybí', 'missing')}` : ''} · ${L('Vážení', 'Weighing')} ${raising.session}/${CYCLES}`, el).style.marginTop = '8px';
}

function cellInput(td: HTMLElement, value: number | null, set: (v: number | null) => void, ph: string): void {
  const inp = h('input', '', undefined, td);
  inp.type = 'number';
  inp.inputMode = 'numeric';
  inp.placeholder = ph;
  if (value !== null) inp.value = String(value);
  inp.oninput = () => {
    const v = inp.value.trim() === '' ? null : Math.round(Number(inp.value));
    set(v !== null && Number.isFinite(v) ? v : null);
  };
}

function cellResult(td: HTMLElement, entered: number | null, truth: number): void {
  if (entered === null) {
    td.innerHTML = `<span class="bad">✗ ${L('chybí', 'missing')}</span> <span class="small">(${num(truth)})</span>`;
  } else if (Math.abs(entered - truth) <= 1) {
    td.innerHTML = `${num(entered)} <span class="ok">✓</span>`;
  } else {
    td.innerHTML = `${num(entered)} <span class="bad">✗</span> <span class="small">(${num(truth)})</span>`;
  }
}

export function drawGrowthChart(cv: HTMLCanvasElement, raising: Raising, highlight: number): void {
  const g = cv.getContext('2d')!;
  const W = cv.width;
  const H = cv.height;
  const pad = { l: 46, r: 10, t: 22, b: 30 };
  const b = raising.breed;
  const a0 = startAge(b);
  const a1 = endAge(b);
  const wMax = Math.max(refWeight(b, a1), ...raising.rabbits.flatMap((r) => r.rows.map((x) => x.weightTrue ?? 0))) * 1.1;
  const wMin = Math.min(refWeight(b, a0), ...raising.rabbits.map((r) => r.rows[0].weightTrue ?? refWeight(b, a0))) * 0.85;
  const X = (a: number) => pad.l + ((a - a0) / (a1 - a0)) * (W - pad.l - pad.r);
  const Y = (w: number) => H - pad.b - ((w - wMin) / (wMax - wMin)) * (H - pad.t - pad.b);
  g.clearRect(0, 0, W, H);
  g.font = '11px Segoe UI, sans-serif';
  g.fillStyle = '#c9c1b3';
  g.strokeStyle = 'rgba(255,255,255,0.1)';
  for (let i = 0; i <= 4; i++) {
    const w = wMin + ((wMax - wMin) * i) / 4;
    g.beginPath();
    g.moveTo(pad.l, Y(w));
    g.lineTo(W - pad.r, Y(w));
    g.stroke();
    g.textAlign = 'right';
    g.fillText(num(Math.round(w / 50) * 50), pad.l - 5, Y(w) + 4);
  }
  g.textAlign = 'center';
  for (let a = a0; a <= a1; a += 7) g.fillText(String(Math.round(a)), X(a), H - 12);
  g.fillText(L('věk (dny)', 'age (days)'), W / 2, H - 1);
  g.textAlign = 'left';
  g.fillText(L('hmotnost (g)', 'weight (g)'), 4, 12);
  // reference curve
  g.setLineDash([5, 4]);
  g.strokeStyle = '#ffcf4a';
  g.lineWidth = 2;
  g.beginPath();
  b.curve.forEach(([a, w], i) => (i ? g.lineTo(X(a), Y(w)) : g.moveTo(X(a), Y(w))));
  g.stroke();
  g.setLineDash([]);
  const cols = ['#7fe0ff', '#ff7bd5', '#9cff7b'];
  raising.rabbits.forEach((r, i) => {
    const pts = r.rows.filter((x) => x.weightTrue !== null);
    g.strokeStyle = cols[i];
    g.fillStyle = cols[i];
    g.globalAlpha = i === highlight ? 1 : 0.35;
    g.lineWidth = i === highlight ? 2.5 : 1.5;
    g.beginPath();
    pts.forEach((p, k) => (k ? g.lineTo(X(p.age), Y(p.weightTrue!)) : g.moveTo(X(p.age), Y(p.weightTrue!))));
    g.stroke();
    for (const p of pts) {
      g.beginPath();
      g.arc(X(p.age), Y(p.weightTrue!), 3, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  });
  g.fillStyle = '#ffcf4a';
  g.fillText(L('- - referenční křivka (studie)', '- - reference curve (study)'), pad.l + 4, pad.t + 2);
}

// ------------------------------------------------------------------ sleep
export function renderSleep(el: HTMLDivElement, warnings: string[], blocking: string | null, onSleep: () => void, onCancel: () => void): void {
  ensureCss();
  h('h2', '', L('Ukončit den?', 'End the day?'), el);
  if (blocking) h('p', 'bad', blocking, el);
  else if (warnings.length) {
    h('p', 'warn', L('Pozor, ještě není vše hotovo:', 'Careful, not everything is done:'), el);
    const ul = h('ul', '', undefined, el);
    for (const w of warnings) h('li', '', w, ul);
  } else h('p', 'ok', L('Vše je hotovo. Dobrou noc!', 'All done. Good night!'), el);
  const acts = h('div', 'acts', undefined, el);
  const b = h('button', 'primary', L('Jít spát', 'Go to sleep'), acts);
  b.disabled = !!blocking;
  b.onclick = onSleep;
  h('button', '', L('Zpět', 'Back'), acts).onclick = onCancel;
}
