// Shared top-down map renderer for the minimap and the full map.
import type { MapFeature } from '../world/garden';
import { GARDEN_HALF } from '../world/garden';
import { t } from '../core/i18n';

export interface MapMarker {
  x: number;
  z: number;
  color: string;
  big?: boolean;
}

export interface MapView {
  cx: number;
  cz: number;
  /** metres from centre to canvas edge */
  radius: number;
  labels: boolean;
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
    const r = (m.big ? 6 : 4) + pulse * 1.5;
    ctx.beginPath();
    ctx.arc(mx, my, r + 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(mx, my, r, 0, Math.PI * 2);
    ctx.fillStyle = m.color;
    ctx.globalAlpha = off ? 0.65 : 1;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  // player arrow
  const px = X(player.x);
  const pz = Z(player.z);
  ctx.translate(px, pz);
  ctx.rotate(-player.yaw + Math.PI);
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
