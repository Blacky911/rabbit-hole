export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = '',
  text?: string,
  parent?: HTMLElement,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  if (parent) parent.appendChild(el);
  return el;
}

export const TORNADO_SVG = `<svg viewBox="0 0 120 96" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="#7fe0ff" stroke-linecap="round">
${Array.from({ length: 8 }, (_, i) => {
  const t = i / 7;
  const w = 52 * (1 - t) + 6;
  const y = 10 + i * 11;
  const x = 60 + Math.sin(t * 3.2) * 10 * t;
  return `<path d="M ${x - w} ${y} A ${w} ${5 + 2 * (1 - t)} 0 1 0 ${x + w} ${y}" stroke-width="${5 - t * 2.4}" opacity="${0.95 - t * 0.2}"/>`;
}).join('')}
</svg>`;
