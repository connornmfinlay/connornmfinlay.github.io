export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function ago(iso: string | null | undefined): string {
  if (!iso) return '';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  const units: [number, string][] = [[31536000, 'y'], [2592000, 'mo'], [604800, 'w'], [86400, 'd'], [3600, 'h'], [60, 'm']];
  for (const [n, u] of units) if (s >= n) return `${Math.floor(s / n)}${u} ago`;
  return 'just now';
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Small deterministic PRNG so a "run" looks the same every replay. */
export function rng(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
    return ((h >>> 0) % 10000) / 10000;
  };
}

/** A line of output, or a callback run at that point of the stream (to drive the graph and code panels). */
export type Line = string | { html: string; delay?: number } | (() => void);

/** A terminal-like output panel that streams lines and can be cancelled. */
export class Term {
  el: HTMLElement;
  private run = 0;
  constructor(el: HTMLElement) { this.el = el; }
  clear() { this.el.innerHTML = ''; }
  cancel() { this.run++; }
  /** Returns false when the run was cancelled. */
  async stream(lines: Line[], delay = 45): Promise<boolean> {
    const id = ++this.run;
    this.clear();
    for (const l of lines) {
      if (id !== this.run) return false;
      if (typeof l === 'function') { l(); continue; }
      const div = document.createElement('div');
      div.className = 'ln';
      div.innerHTML = typeof l === 'string' ? esc(l) || '&nbsp;' : l.html || '&nbsp;';
      this.el.appendChild(div);
      this.el.scrollTop = this.el.scrollHeight;
      await sleep(typeof l === 'string' ? delay : (l.delay ?? delay));
    }
    return id === this.run;
  }
}

export const LANG_COLORS: Record<string, string> = {
  TypeScript: '#3178c6', JavaScript: '#f1e05a', Python: '#3572A5', Shell: '#89e051', Go: '#00ADD8',
  HCL: '#844FBA', Jinja: '#a52a22', 'C++': '#f34b7d', C: '#555555', Lua: '#000080', Rust: '#dea584',
  HTML: '#e34c26', Dockerfile: '#384d54', Makefile: '#427819', PowerShell: '#012456', Zig: '#ec915c',
  CSS: '#563d7c', Markdown: '#083fa1',
};

/** Minimal YAML / HCL highlighter for the code panel. Input is plain text; output is escaped HTML. */
export function highlight(src: string, lang: 'yaml' | 'hcl'): string {
  return src.split('\n').map((line) => {
    let h = esc(line);
    h = h.replace(/(\{\{.*?\}\}|\$\{.*?\})/g, '<span class="hl-tpl">$1</span>');
    if (lang === 'yaml') {
      h = h.replace(/^(\s*-?\s*)([\w.\/-]+)(:)(?=\s|$)/, '$1<span class="hl-key">$2</span>$3');
      h = h.replace(/(#.*)$/, '<span class="hl-com">$1</span>');
    } else {
      h = h.replace(/^(\s*)(resource|data|module|variable|dynamic|lifecycle|content)\b/, '$1<span class="hl-kw">$2</span>');
      h = h.replace(/^(\s*)([\w-]+)(\s*=)/, '$1<span class="hl-key">$2</span>$3');
      h = h.replace(/(&quot;[^&]*?&quot;)/g, '<span class="hl-str">$1</span>');
      h = h.replace(/(#.*|\/\/.*)$/, '<span class="hl-com">$1</span>');
    }
    return h;
  }).join('\n');
}
