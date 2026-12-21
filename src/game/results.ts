// Final screen: the thesis defence – research results, grade and CSV export of the logbook.
import { L, num } from '../core/L';
import { getLang } from '../core/i18n';
import { endAge, refWeight, startAge } from '../data/breeds';
import { h, TORNADO_SVG } from '../ui/dom';
import { breedName, drawGrowthChart } from '../ui/raisingPanels';
import type { Game } from './game';

const css = `
.defence { width:min(1040px, 96vw); }
.defence .hdr { display:flex; gap:16px; align-items:center; margin-bottom:10px; }
.defence .hdr svg { width:70px; height:56px; flex:0 0 auto; }
.defence .ttl { font:900 24px var(--display); letter-spacing:1px; }
.defence .sub { color:var(--ink-dim); font-size:13px; }
.defence .grid { display:grid; grid-template-columns: 1fr 360px; gap:16px; }
.defence table { width:100%; border-collapse:collapse; font-size:13.5px; }
.defence th { text-align:right; font-size:10.5px; letter-spacing:.8px; text-transform:uppercase; color:var(--ink-dim); padding:5px; border-bottom:1px solid var(--line); }
.defence th:first-child, .defence td:first-child { text-align:left; }
.defence td { text-align:right; padding:5px; border-bottom:1px solid rgba(255,255,255,.05); }
.defence .grade { font:900 92px/1 var(--display); text-align:center; color:var(--accent); text-shadow:0 4px 0 #7a5a00; }
.defence .score { text-align:center; color:var(--ink-dim); font-size:13px; }
.defence .pts div { display:flex; justify-content:space-between; font-size:13px; padding:3px 0; border-bottom:1px solid rgba(255,255,255,.05); }
.defence .quote { margin-top:12px; font-style:italic; line-height:1.45; background:rgba(255,255,255,.05); border-radius:8px; padding:10px 12px; }
.defence .btns { display:flex; gap:8px; justify-content:flex-end; margin-top:14px; }
.defence .mut { margin-top:10px; padding:10px; border-radius:8px; background:rgba(196,22,28,.15); border:1px solid rgba(196,22,28,.4); font-size:14px; }
`;

export function showResults(g: Game): void {
  h('style', '', css, document.head);
  const R = g.research.raising!;
  const b = R.breed;
  const fin = g.finale;
  const acc = R.accuracy(true);
  const accPct = acc.total ? acc.correct / acc.total : 0;
  const refFinal = refWeight(b, endAge(b));
  const refGain = refFinal - refWeight(b, startAge(b));
  const rows = R.rabbits.map((r, i) => {
    const w0 = r.rows[0].weightTrue ?? r.weight;
    const gain = r.weight - w0;
    const days = endAge(b) - startAge(b);
    const sl = fin.results.find((x) => x.name === r.name);
    return { r, i, w0, gain, adg: gain / days, fcr: R.fcr(r), sl, mutant: i === fin.mutantIdx };
  });
  const avgGainRatio = rows.reduce((s, x) => s + x.gain / refGain, 0) / rows.length;
  const fcrs = rows.map((x) => x.fcr).filter((x) => Number.isFinite(x));
  const avgFcr = fcrs.length ? fcrs.reduce((a, c) => a + c, 0) / fcrs.length : 99;
  const dpAvg = fin.results.length ? fin.results.reduce((s, x) => s + x.dp, 0) / fin.results.length : 0;
  const pts = {
    log: Math.round(40 * accPct),
    growth: Math.round(20 * Math.max(0, Math.min(1, (avgGainRatio - 0.6) / 0.37))),
    fcr: Math.round(20 * Math.max(0, Math.min(1, (b.fcr * 1.6 - avgFcr) / (b.fcr * 0.6)))),
    dp: dpAvg ? Math.round(10 * Math.max(0, 1 - Math.abs(dpAvg - b.dp) / 4)) : 0,
    boss: Math.max(0, 10 - fin.deaths * 2),
  };
  const total = pts.log + pts.growth + pts.fcr + pts.dp + pts.boss;
  const grade = total >= 90 ? 'A' : total >= 80 ? 'B' : total >= 70 ? 'C' : total >= 60 ? 'D' : total >= 50 ? 'E' : 'F';
  const mutant = R.rabbits[fin.mutantIdx];
  const mutantKg = (mutant.weight * Math.pow(2.6, 3)) / 1000;
  const fightSec = fin.bossKilledAt && fin.bossStartAt ? Math.round((fin.bossKilledAt - fin.bossStartAt) / 1000) : 0;

  g.music('results');
  setTimeout(() => g.sfx('grade_fanfare'), 600);
  if (grade === 'A') setTimeout(() => g.achievements.unlock('grade1'), 2500);

  const render = (el: HTMLDivElement) => {
    el.classList.add('defence');
    const hdr = h('div', 'hdr', undefined, el);
    const logo = h('div', '', undefined, hdr);
    logo.innerHTML = TORNADO_SVG;
    const tt = h('div', '', undefined, hdr);
    h('div', 'ttl', L('Obhajoba bakalářské práce', 'Bachelor thesis defence'), tt);
    h(
      'div',
      'sub',
      `${g.state.playerName} · „${L(`Růst a jatečná výtěžnost králíků plemene ${b.nameCs} (a jejich mutantní potenciál)`, `Growth and dressing percentage of ${b.nameEn} rabbits (and their mutant potential)`)}“`,
      tt,
    );
    const grid = h('div', 'grid', undefined, el);
    const left = h('div', '', undefined, grid);
    const tb = h('table', '', undefined, left);
    const hr = h('tr', '', undefined, h('thead', '', undefined, tb));
    for (const c of [L('Králík', 'Rabbit'), L('Start (g)', 'Start (g)'), L('Konec (g)', 'Final (g)'), L('Přírůstek g/d', 'Gain g/d'), L('Krmivo (g)', 'Feed (g)'), L('Konverze', 'FCR'), L('Výtěžnost', 'Dressing')]) h('th', '', c, hr);
    const body = h('tbody', '', undefined, tb);
    for (const x of rows) {
      const tr = h('tr', '', undefined, body);
      h('td', '', x.r.name + (x.mutant ? ' ☢' : ''), tr);
      h('td', '', num(Math.round(x.w0)), tr);
      h('td', '', num(Math.round(x.r.weight)), tr);
      h('td', '', num(x.adg, 1), tr);
      h('td', '', num(x.r.totalFed), tr);
      h('td', '', Number.isFinite(x.fcr) ? num(x.fcr, 2) : '—', tr);
      h('td', '', x.sl ? `${num(x.sl.dp, 2)} %` : x.mutant ? L('mutant', 'mutant') : '—', tr);
    }
    const ref = h('tr', '', undefined, body);
    ref.style.color = 'var(--accent)';
    h('td', '', L('Reference (studie)', 'Reference (study)'), ref);
    h('td', '', num(refWeight(b, startAge(b))), ref);
    h('td', '', num(refFinal), ref);
    h('td', '', num(refGain / (endAge(b) - startAge(b)), 1), ref);
    h('td', '', '', ref);
    h('td', '', num(b.fcr, 2) + (b.fcrEstimate ? '*' : ''), ref);
    h('td', '', `${num(b.dp, 2)} %`, ref);
    const cv = h('canvas', '', undefined, left);
    cv.width = 620;
    cv.height = 230;
    cv.style.cssText = 'margin-top:10px;border-radius:8px;background:rgba(0,0,0,.25);max-width:100%';
    drawGrowthChart(cv, R, -1);
    const mut = h('div', 'mut', undefined, left);
    mut.innerHTML = `☢ <b>${L('Mutant', 'Mutant')} ${mutant.name}</b>: ${L('hmotnost', 'weight')} <b>${num(mutantKg, 1)} kg</b> · BunnyBoost™ ${num(mutant.mutagen * 100)} g · ${L('souboj', 'fight')} ${fightSec} s · ${L('pokusů', 'attempts')} ${fin.deaths + 1}`;

    const right = h('div', '', undefined, grid);
    h('div', 'grade', grade, right);
    h('div', 'score', `${total} / 100 ${L('bodů', 'points')}`, right);
    const p = h('div', 'pts', undefined, right);
    p.style.marginTop = '10px';
    const pr = (k: string, v: number, max: number) => {
      const d = h('div', '', undefined, p);
      h('span', '', k, d);
      h('b', '', `${v} / ${max}`, d);
    };
    pr(`${L('Přesnost deníku', 'Logbook accuracy')} (${acc.correct}/${acc.total})`, pts.log, 40);
    pr(L('Růst vs. reference', 'Growth vs reference'), pts.growth, 20);
    pr(L('Konverze krmiva', 'Feed conversion'), pts.fcr, 20);
    pr(L('Jatečná výtěžnost', 'Dressing percentage'), pts.dp, 10);
    pr(L('Přežití noci', 'Surviving the night'), pts.boss, 10);
    const quotes: Record<string, [string, string]> = {
      A: ['Komise je ohromena. Vzorná data, vzorná metodika a vzorně zlikvidovaný mutant. Výborně!', 'The committee is amazed. Exemplary data, exemplary method and an exemplarily disposed mutant. Excellent!'],
      B: ['Velmi dobrá práce. Pár drobností v deníku, ale ten souboj s mutantem to vynahradil.', 'Very good work. A few logbook slips, but the mutant fight made up for it.'],
      C: ['Dobrá práce. Data jsou použitelná, i když bych příště vážil pečlivěji.', 'Good work. The data are usable, though next time I would weigh more carefully.'],
      D: ['Uspokojivé. Komise má k deníku řadu otázek. Hlavně k tomu, proč je v něm krev.', 'Satisfactory. The committee has many questions about the logbook. Mainly why there is blood on it.'],
      E: ['Dostatečné. Těsně. Velmi těsně.', 'Sufficient. Barely. Very barely.'],
      F: ['Nevyhověla. Ale mutanta jste přežila, a to se taky počítá. Opravný termín je v září.', 'Failed. But you survived the mutant, which also counts. The resit is in September.'],
    };
    h('div', 'quote', `„${getLang() === 'en' ? quotes[grade][1] : quotes[grade][0]}“ — doc. Ing. Bohumil Ušák, Ph.D.`, right);
    h('div', 'small', `${L('Plemeno', 'Breed')}: ${breedName(b)} · ${L('Zdroj referencí', 'Reference source')}: ${b.source}`, right).style.cssText = 'margin-top:10px;font-size:11px;color:var(--ink-dim)';
    const btns = h('div', 'btns', undefined, el);
    const csv = h('button', '', L('Stáhnout data (CSV)', 'Download data (CSV)'), btns);
    csv.onclick = () => downloadCsv(g);
    const next = h('button', 'primary', L('Pokračovat ▶', 'Continue ▶'), btns);
    next.onclick = () => showCredits(g, grade, mutant.name);
  };
  g.hud.openCustom('', render, false);
}

function downloadCsv(g: Game): void {
  const R = g.research.raising!;
  const lines = ['rabbit;cycle;day;age_d;feed_given_g;feed_logged_g;weight_g;weight_logged_g'];
  for (const r of R.rabbits)
    for (const row of r.rows)
      lines.push([r.name, row.cycle, row.day, row.age, row.feedTrue ?? '', row.feedEntered ?? '', row.weightTrue ?? '', row.weightEntered ?? ''].join(';'));
  lines.push('');
  lines.push('rabbit;slaughter_weight_g;hot_carcass_g;dressing_pct;skin_g');
  for (const s of g.finale.results) lines.push([s.name, s.liveWeight, s.carcass, s.dp.toFixed(2), s.skin].join(';'));
  const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `rabbit-hole-${R.breed.id}-data.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}


function showCredits(g: Game, grade: string, mutantName: string): void {
  const R = g.research.raising!;
  const fin = g.finale;
  const survivors = R.rabbits.filter((_, i) => i !== fin.mutantIdx).map((r) => r.name).join(L(' a ', ' and '));
  g.music('menu');
  g.hud.openCustom(
    '',
    (el) => {
      el.style.cssText = 'text-align:center;max-width:640px;line-height:1.6';
      const logo = h('div', '', undefined, el);
      logo.innerHTML = TORNADO_SVG;
      logo.style.cssText = 'width:110px;margin:0 auto';
      h('h2', '', 'RABBIT HOLE', el).style.cssText = 'justify-content:center;font-size:34px';
      const lines: [string, string][] = [
        [`${g.state.playerName} obhájila bakalářskou práci za ${grade}. Komise doporučila publikaci.`, `${g.state.playerName} defended the thesis with grade ${grade}. The committee recommended publication.`],
        [`Firma GeneHop s.r.o. byla zrušena. BunnyBoost™ je zakázán v celé EU.`, 'GeneHop Ltd. was shut down. BunnyBoost™ is banned across the EU.'],
        [`Rotvajler Max dostal medaili „Strážce zahrady“ a doživotní zásobu buřtů.`, 'Max the rottweiler received the "Guardian of the Garden" medal and a lifetime supply of sausages.'],
        [`doc. Ušák napsal o případu tři články. ${survivors} jsou v nich uvedeni jako spoluautoři.`, `Prof. Ušák wrote three papers about the case. ${survivors} are listed as co-authors.`],
        [`${mutantName} … zůstane navždy v našich srdcích. A v kompostu.`, `${mutantName} … will stay in our hearts forever. And in the compost.`],
      ];
      for (const [cs, en] of lines) h('p', '', L(cs, en), el);
      h('p', 'small', L('Pro Pajonado ❤ · Vyrobeno s pomocí Claude', 'For Pajonado ❤ · Made with Claude'), el).style.cssText = 'margin-top:18px;color:var(--ink-dim)';
      const tease = h('p', '', '', el);
      tease.style.cssText = 'margin-top:14px;font-style:italic;color:#ff6b5e;opacity:0;transition:opacity 2s';
      tease.textContent = L('…mezitím v lese za plotem se ve tmě zablýskly dvě rudé oči.', '…meanwhile, in the woods behind the fence, two red eyes glinted in the dark.');
      setTimeout(() => (tease.style.opacity = '1'), 2500);
      const b = h('button', 'primary', L('Hrát znovu', 'Play again'), el);
      b.style.marginTop = '12px';
      b.onclick = () => location.reload();
      h('div', 'small', 'THE END', el).style.cssText = 'margin-top:10px;letter-spacing:6px;color:var(--ink-dim)';
    },
    false,
  );
}
