// Dev preview for the procedural audio engine: one button per SFX / loop / music track.
import { audio, SFX_NAMES, MUSIC_TRACKS, LOOP_NAMES, renderSfxOffline, renderMusicOffline } from '../core/audio';
import type { LoopHandle, MusicTrack, SfxName } from '../core/audio';

const app = document.getElementById('app')!;
const h = (tag: string, text = '', parent: HTMLElement = app): HTMLElement => {
  const el = document.createElement(tag);
  el.textContent = text;
  parent.appendChild(el);
  return el;
};

h('h1', 'Rabbit Hole – audio preview');

const vols = h('div');
for (const k of ['master', 'music', 'sfx'] as const) {
  const lab = h('label', `${k} `, vols);
  const inp = document.createElement('input');
  inp.type = 'range';
  inp.min = '0';
  inp.max = '1';
  inp.step = '0.01';
  inp.value = String(audio.volumes[k]);
  inp.oninput = () => audio.setVolumes({ [k]: Number(inp.value) });
  lab.appendChild(inp);
}
const mute = h('button', 'mute', vols) as HTMLButtonElement;
mute.onclick = () => {
  audio.muted = !audio.muted;
  mute.classList.toggle('on', audio.muted);
};

h('h2', 'SFX');
const sfxBox = h('div');
for (const n of SFX_NAMES) {
  const b = h('button', n, sfxBox) as HTMLButtonElement;
  b.dataset.sfx = n;
  b.onclick = () => {
    audio.unlock();
    audio.play(n as SfxName, { pan: (Math.random() - 0.5) * 0.6 });
  };
}

h('h2', 'Loops');
const loopBox = h('div');
const loops = new Map<string, LoopHandle>();
for (const n of LOOP_NAMES) {
  const b = h('button', n, loopBox) as HTMLButtonElement;
  b.dataset.loop = n;
  b.onclick = () => {
    audio.unlock();
    const cur = loops.get(n);
    if (cur) {
      cur.stop();
      loops.delete(n);
    } else loops.set(n, audio.loop(n));
    b.classList.toggle('on', loops.has(n));
  };
}

h('h2', 'Music');
const musBox = h('div');
const musBtns: HTMLButtonElement[] = [];
for (const n of [...MUSIC_TRACKS, null] as Array<MusicTrack | null>) {
  const b = h('button', n ?? 'stop', musBox) as HTMLButtonElement;
  b.dataset.music = n ?? 'stop';
  musBtns.push(b);
  b.onclick = () => {
    audio.unlock();
    audio.music(n, 1.5);
    musBtns.forEach((x) => x.classList.toggle('on', x === b && n !== null));
  };
}

h('h2', 'Offline analysis');
const an = h('button', 'render all offline (peak / RMS)') as HTMLButtonElement;
an.id = 'analyze';
const log = h('div');
log.id = 'log';
async function analyze(): Promise<Record<string, { peak: number; rms: number }>> {
  const res: Record<string, { peak: number; rms: number }> = {};
  const lines: string[] = [];
  for (const n of SFX_NAMES) {
    const s = await renderSfxOffline(n);
    res[n] = s;
    lines.push(`${n.padEnd(16)} peak ${s.peak.toFixed(3)}  rms ${s.rms.toFixed(4)}`);
  }
  for (const t of MUSIC_TRACKS) {
    const s = await renderMusicOffline(t, 4);
    res['music:' + t] = s;
    lines.push(`music:${t.padEnd(10)} peak ${s.peak.toFixed(3)}  rms ${s.rms.toFixed(4)}`);
  }
  log.textContent = lines.join('\n');
  return res;
}
an.onclick = () => void analyze();
(window as unknown as { __analyze: typeof analyze }).__analyze = analyze;
