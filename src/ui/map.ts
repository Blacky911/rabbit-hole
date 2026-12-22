// Shared top-down map renderer for the minimap and the full map.
import type { MapFeature } from '../world/garden';
import { GARDEN_HALF } from '../world/garden';
import { t } from '../core/i18n';

/** Marker kinds – one colour (and shape) per kind, shared by the minimap, the big map and its legend. */
export const MARKER_KINDS = {
  goal: { color: '#ffcf4a', shape: 'dot', cs: 'Úkol / kam jít', en: 'Objective' },
  part: { color: '#ff4fd8', shape: 'diamond', cs: 'Díly a materiál ke sběru', en: 'Parts & materials to collect' },
  sleep: { color: '#ffffff', shape: 'dot', cs: 'Spánek', en: 'Sleep' },
  enemy: { color: '#ff3b30', shape: 'dot', cs: 'Mutant', en: 'Mutant' },
  max: { color: '#a0572a', shape: 'dot', cs: 'Max', en: 'Max' },
  junk: { color: '#9aa3a9', shape: 'square', cs: 'Haraburdí (šrot, hadry…)', en: 'Junk (scrap, rags…)' },
  pellets: { color: '#9c7b4a', shape: 'square', cs: 'Granule a seno', en: 'Pellets & hay' },
  water: { color: '#4aa3df', shape: 'square', cs: 'Voda', en: 'Water' },
  dandelion: { color: '#f2d23b', shape: 'dot', cs: 'Pampelišky', en: 'Dandelions' },
  carrot: { color: '#f07c1f', shape: 'dot', cs: 'Mrkev', en: 'Carrots' },
  kale: { color: '#2f9a45', shape: 'dot', cs: 'Kapusta', en: 'Kale' },
  turbo: { color: '#8de04a', shape: 'dot', cs: 'Podezřelé krmivo', en: 'Suspicious feed' },
  food: { color: '#d9545c', shape: 'square', cs: 'Kuchyň', en: 'Kitchen' },
  fish: { color: '#7fd4ff', shape: 'square', cs: 'Rybaření', en: 'Fishing' },
  ladder: { color: '#d9b27a', shape: 'square', cs: 'Žebřík na střechu', en: 'Ladder to the roof' },
  game: { color: '#e8a04a', shape: 'diamond', cs: 'Zvěř (lov)', en: 'Game (hunting)' },
  carcass: { color: '#b0302a', shape: 'square', cs: 'Úlovek ke zpracování', en: 'Kill to process' },
} as const;
export type MarkerKind = keyof typeof MARKER_KINDS;

export interface MapMarker {
  x: number;
  z: number;
  k: MarkerKind;
  big?: boolean;
}

export interface MapView {
  cx: number;
  cz: number;
  /** metres from centre to canvas edge */
  radius: number;
  labels: boolean;
  /** marker size multiplier (bigger on the full map) */
  markerScale: number;
}

export function drawMap(
  ctx: CanvasRenderingContext2D,
  size: number,
  view: MapView,
  features: MapFeature[],
  markers: MapMarker[],
  player: { x: number; z: number; yaw: number },
  time: number,
): void {
  const s = size / (view.radius * 2);
  const X = (x: number) => (x - view.cx) * s + size / 2;
  const Z = (z: number) => (z - view.cz) * s + size / 2;
  ctx.save();
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#2d4a2a';
  ctx.fillRect(0, 0, size, size);
  // lawn inside fence
  ctx.fillStyle = '#4c7a3f';
  ctx.fillRect(X(-GARDEN_HALF), Z(-GARDEN_HALF), GARDEN_HALF * 2 * s, GARDEN_HALF * 2 * s);
  ctx.strokeStyle = '#a87c4f';
  ctx.lineWidth = Math.max(1.5, s * 0.4);
  ctx.strokeRect(X(-GARDEN_HALF), Z(-GARDEN_HALF), GARDEN_HALF * 2 * s, GARDEN_HALF * 2 * s);
  // gate gap
  ctx.fillStyle = '#4c7a3f';
  ctx.fillRect(X(-1.8), Z(GARDEN_HALF) - 2, 3.6 * s, 4);
  // path
  ctx.strokeStyle = 'rgba(200,196,185,0.55)';
  ctx.lineWidth = Math.max(1, s * 0.9);
  ctx.beginPath();
  ctx.moveTo(X(0), Z(GARDEN_HALF));
  ctx.lineTo(X(0), Z(-25));
  ctx.stroke();

  for (const f of features) {
    ctx.fillStyle = f.color;
    if (f.kind === 'rect') ctx.fillRect(X(f.x - f.w! / 2), Z(f.z - f.d! / 2), f.w! * s, f.d! * s);
    else {
      ctx.beginPath();
      ctx.arc(X(f.x), Z(f.z), f.r! * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (view.labels) {
    ctx.font = `700 ${Math.max(10, Math.round(size / 48))}px Segoe UI, sans-serif`;
    ctx.textAlign = 'center';
    for (const f of features) {
      if (!f.label) continue;
      const ty = f.kind === 'rect' ? Z(f.z + f.d! / 2) + 13 : Z(f.z + f.r!) + 13;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillText(t(f.label), X(f.x) + 1, ty + 1);
      ctx.fillStyle = '#fff';
      ctx.fillText(t(f.label), X(f.x), ty);
    }
  }
  // markers
  const pulse = 0.5 + 0.5 * Math.sin(time * 5);
  for (const m of markers) {
    let mx = X(m.x);
    let my = Z(m.z);
    const edge = 7;
    const off = mx < edge || my < edge || mx > size - edge || my > size - edge;
    mx = Math.min(size - edge, Math.max(edge, mx));
    my = Math.min(size - edge, Math.max(edge, my));
    const kd = MARKER_KINDS[m.k];
    const r = ((m.big ? 6 : 4) + (kd.shape === 'dot' ? pulse * 1.5 : 0.5)) * view.markerScale;
    const shape = (rr: number) => {
      ctx.beginPath();
      if (kd.shape === 'diamond') {
        ctx.moveTo(mx, my - rr * 1.3);
        ctx.lineTo(mx + rr * 1.3, my);
        ctx.lineTo(mx, my + rr * 1.3);
        ctx.lineTo(mx - rr * 1.3, my);
        ctx.closePath();
      } else if (kd.shape === 'square') ctx.rect(mx - rr, my - rr, rr * 2, rr * 2);
      else ctx.arc(mx, my, rr, 0, Math.PI * 2);
    };
    shape(r + 2);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fill();
    shape(r);
    ctx.fillStyle = kd.color;
    ctx.globalAlpha = off ? 0.65 : 1;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  // player arrow
  drawPlayerArrow(ctx, X(player.x), Z(player.z), -player.yaw + Math.PI);
  ctx.restore();
}

/** the player's map arrow (shared by the map and its legend) */
export function drawPlayerArrow(ctx: CanvasRenderingContext2D, x: number, y: number, rot: number, scale = 1): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(6, 6);
  ctx.lineTo(0, 3);
  ctx.lineTo(-6, 6);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}
