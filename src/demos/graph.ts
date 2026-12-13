import { esc, highlight } from '../util';

/** Node in the environment graph. Columns go left to right; edges point from parent to child. */
export type GNode = { id: string; label: string; sub?: string; col: number; kind: string; parent?: string[] };

const COL_X = [16, 236, 486];
const COL_W = [150, 190, 210];
const ROW = 26;

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/**
 * Lays nodes out in up to three columns. Column 2 nodes stack in order; column 1 nodes centre on
 * their children; column 0 centres on everything. Returns an SVG string and the node positions.
 */
export function drawGraph(nodes: GNode[], opts: { width?: number } = {}) {
  const W = opts.width ?? 710;
  const pos = new Map<string, { x: number; y: number; w: number; h: number }>();
  const cols = [0, 1, 2].map((c) => nodes.filter((n) => n.col === c));
  let y = 10;
  // Place leaves (col 2) grouped under their parents' order, then parents centred on them.
  for (const p of cols[1]) {
    const kids = cols[2].filter((k) => k.parent?.includes(p.id) && !pos.has(k.id));
    const start = y;
    for (const k of kids) { pos.set(k.id, { x: COL_X[2], y, w: COL_W[2], h: ROW - 6 }); y += ROW; }
    const h = p.sub ? 36 : ROW - 6;
    const mid = kids.length ? (start + y - 6) / 2 : y + h / 2;
    if (!kids.length) y += h + 6;
    pos.set(p.id, { x: COL_X[1], y: mid - h / 2, w: COL_W[1], h });
    y += 10;
  }
  for (const k of cols[2]) if (!pos.has(k.id)) { pos.set(k.id, { x: COL_X[2], y, w: COL_W[2], h: ROW - 6 }); y += ROW; }
  const H = Math.max(y, 90);
  const rootIds = cols[0].map((n) => n.id);
  cols[0].forEach((n, i) => {
    const h = n.sub ? 40 : 28;
    pos.set(n.id, { x: COL_X[0], y: (H / (cols[0].length + 1)) * (i + 1) - h / 2, w: COL_W[0], h });
  });

  const edges: string[] = [];
  for (const n of nodes) {
    const parents = n.parent ?? (n.col === 1 ? rootIds : []);
    for (const pid of parents) {
      const a = pos.get(pid), b = pos.get(n.id);
      if (!a || !b) continue;
      const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2, mx = (x1 + x2) / 2;
      edges.push(`<path class="edge" data-from="${esc(pid)}" data-to="${esc(n.id)}" d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}"/>`);
    }
  }
  const shapes = nodes.map((n) => {
    const p = pos.get(n.id)!;
    const max = n.col === 0 ? 20 : n.col === 1 ? 24 : 27;
    return `<g class="gn ${esc(n.kind)}" data-id="${esc(n.id)}" transform="translate(${p.x},${p.y})">
      <title>${esc(n.label)}${n.sub ? ` (${esc(n.sub)})` : ''}</title>
      <rect width="${p.w}" height="${p.h}" rx="6"/>
      <circle class="st" cx="11" cy="${p.h / 2}" r="3.5"/>
      <text x="21" y="${n.sub ? 15 : p.h / 2 + 4}">${esc(clip(n.label, max))}</text>
      ${n.sub ? `<text class="sub" x="21" y="${p.h - 8}">${esc(clip(n.sub, max + 4))}</text>` : ''}
    </g>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:${Math.min(H, 460)}px" role="img" aria-label="Environment graph">
    ${edges.join('')}${shapes}</svg>`;
}

/** Controls node/edge state classes on a rendered graph. */
export class GraphView {
  constructor(public el: HTMLElement) {}
  node(id: string) { return this.el.querySelector<SVGGElement>(`.gn[data-id="${CSS.escape(id)}"]`); }
  set(id: string, state: string) {
    const n = this.node(id);
    if (!n) return;
    n.classList.remove('run', 'ok', 'chg', 'skip', 'fail', 'active', 'done', 'plan');
    if (state) n.classList.add(state);
  }
  reset() {
    this.el.querySelectorAll('.gn').forEach((n) => n.classList.remove('run', 'ok', 'chg', 'skip', 'fail', 'active', 'done', 'plan'));
    this.el.querySelectorAll('.edge').forEach((e) => e.classList.remove('active', 'done'));
  }
  edges(to: string[], on: boolean, cls = 'active') {
    for (const id of to) this.el.querySelectorAll(`.edge[data-to="${CSS.escape(id)}"]`).forEach((e) => e.classList.toggle(cls, on));
  }
  edgesFrom(from: string, on: boolean, cls = 'active') {
    this.el.querySelectorAll(`.edge[data-from="${CSS.escape(from)}"]`).forEach((e) => e.classList.toggle(cls, on));
  }
}

/** Code panel: a file path header and a highlighted snippet, with one line marked as executing. */
export class CodeView {
  constructor(public el: HTMLElement) {}
  show(file: string, src: string, lang: 'yaml' | 'hcl', opts: { hot?: RegExp; startLine?: number; caption?: string } = {}) {
    const lines = highlight(src || '# (source not available)', lang).split('\n');
    const raw = (src || '').split('\n');
    const hot = opts.hot ? raw.findIndex((l) => opts.hot!.test(l)) : -1;
    const start = opts.startLine ?? 1;
    this.el.innerHTML = `<div class="code-head"><span>${esc(file)}</span>${opts.caption ? `<span class="muted">${esc(opts.caption)}</span>` : ''}</div>
      <pre class="code-body">${lines.map((l, i) => `<span class="cl${i === hot ? ' hot' : ''}" data-n="${start + i}">${l || ' '}</span>`).join('')}</pre>`;
    this.el.querySelector('.hot')?.scrollIntoView({ block: 'nearest' });
  }
}

/** Layered left-to-right DAG: each node sits one column right of its deepest dependency. */
export function drawDag(nodes: { id: string; label: string; sub?: string; deps: string[] }[]) {
  const level = new Map<string, number>();
  const lv = (id: string, seen = new Set<string>()): number => {
    if (level.has(id)) return level.get(id)!;
    if (seen.has(id)) return 0;
    seen.add(id);
    const n = nodes.find((x) => x.id === id);
    const l = n && n.deps.length ? 1 + Math.max(...n.deps.map((d) => lv(d, seen))) : 0;
    level.set(id, l);
    return l;
  };
  nodes.forEach((n) => lv(n.id));
  const levels = Math.max(0, ...level.values()) + 1;
  const CW = 184, NW = 160, NH = 34, GAP = 10;
  const cols: string[][] = Array.from({ length: levels }, () => []);
  nodes.forEach((n) => cols[level.get(n.id)!].push(n.id));
  const H = Math.max(...cols.map((c) => c.length)) * (NH + GAP) + GAP;
  const pos = new Map<string, { x: number; y: number }>();
  cols.forEach((c, i) => {
    const top = (H - c.length * (NH + GAP)) / 2 + GAP / 2;
    c.forEach((id, j) => pos.set(id, { x: 8 + i * CW, y: top + j * (NH + GAP) }));
  });
  const W = 16 + (levels - 1) * CW + NW;
  // Transitive reduction: skip an edge when the dependency is already reached through another one.
  const reach = (from: string, to: string, seen = new Set<string>()): boolean => {
    if (from === to) return true;
    if (seen.has(from)) return false;
    seen.add(from);
    return (nodes.find((x) => x.id === from)?.deps || []).some((d) => reach(d, to, seen));
  };
  const direct = (n: { deps: string[] }) => n.deps.filter((d) => !n.deps.some((o) => o !== d && reach(o, d)));
  const edges = nodes.flatMap((n) => direct(n).map((d) => {
    const a = pos.get(d)!, b = pos.get(n.id)!;
    if (!a || !b) return '';
    const x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b.x, y2 = b.y + NH / 2, mx = (x1 + x2) / 2;
    return `<path class="edge" data-from="${esc(d)}" data-to="${esc(n.id)}" d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}"/>`;
  })).join('');
  const shapes = nodes.map((n) => {
    const p = pos.get(n.id)!;
    return `<g class="gn res" data-id="${esc(n.id)}" transform="translate(${p.x},${p.y})">
      <title>${esc(n.id)}</title><rect width="${NW}" height="${NH}" rx="6"/><circle class="st" cx="11" cy="${NH / 2}" r="3.5"/>
      <text x="21" y="14">${esc(clip(n.label, 21))}</text>${n.sub ? `<text class="sub" x="21" y="27">${esc(clip(n.sub, 24))}</text>` : ''}</g>`;
  }).join('');
  return { svg: `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:${Math.min(H * 1.4, 440)}px" role="img" aria-label="Resource dependency graph">${edges}${shapes}</svg>`, level, levels };
}
