import './page.css';
import type { Featured } from '../shared';
import { esc, sleep, Term } from '../util';

/* ---------------- file tree ---------------- */
export type TreeData = { type: 'tree'; entries: { path: string; dir: boolean }[] };

export function mountTree(root: HTMLElement, data: TreeData, repo: string, url: string | null) {
  type Node = { name: string; path: string; dir: boolean; kids: Node[] };
  const top: Node = { name: repo, path: '', dir: true, kids: [] };
  const index: Record<string, Node> = { '': top };
  for (const e of [...data.entries].sort((a, b) => a.path.localeCompare(b.path))) {
    const parent = index[e.path.split('/').slice(0, -1).join('/')] || top;
    const n: Node = { name: e.path.split('/').pop()!, path: e.path, dir: e.dir, kids: [] };
    index[e.path] = n; parent.kids.push(n);
  }
  const sortKids = (n: Node) => { n.kids.sort((a, b) => +b.dir - +a.dir || a.name.localeCompare(b.name)); n.kids.forEach(sortKids); };
  sortKids(top);
  const icon = (n: Node) => n.dir ? '▸' : /\.(ya?ml|json|toml)$/.test(n.name) ? '⚙' : /\.(sh|py|go|ts|js|rs)$/.test(n.name) || n.name === 'lab' ? '›' : /Dockerfile|Containerfile|compose/.test(n.name) ? '▣' : /\.md$/.test(n.name) ? '¶' : '·';
  const render = (n: Node): string => n.kids.map((k) => k.dir
    ? `<details${k.path.split('/').length === 1 && n.kids.filter((x) => x.dir).length <= 4 ? ' open' : ''}><summary><span class="ti">${icon(k)}</span>${esc(k.name)}/</summary><div class="tree-kids">${render(k)}</div></details>`
    : `<div class="leaf">${url ? `<a href="${esc(url)}/blob/HEAD/${esc(k.path)}" target="_blank" rel="noopener">` : ''}<span class="ti">${icon(k)}</span>${esc(k.name)}${url ? '</a>' : ''}</div>`).join('');
  const exts: Record<string, number> = {};
  for (const e of data.entries) if (!e.dir) { const x = e.path.includes('.') ? e.path.split('.').pop()! : 'other'; exts[x] = (exts[x] || 0) + 1; }
  root.innerHTML = `<div class="tree">${render(top)}</div>
    <div class="tf-graph">${Object.entries(exts).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `<span class="chip">.${esc(k)} · ${v}</span>`).join('')}</div>
    <p class="demo-note">Live structure of <code>${esc(repo)}</code> at the last deploy. Click a file to open it on GitHub.</p>`;
}

/* ---------------- GPU health check ---------------- */
export type GpuData = { type: 'gpu'; addresses: string[] };

export function mountGpu(root: HTMLElement, data: GpuData) {
  const addrs = data.addresses.length ? data.addresses : ['18:00.0', '2a:00.0', '3a:00.0', '5d:00.0', '9a:00.0', 'ab:00.0', 'ba:00.0', 'db:00.0'];
  const gpus = addrs.slice(0, 8);
  const sw = addrs.slice(8, 12);
  const state: Record<string, 'ok' | 'missing' | 'ffff'> = Object.fromEntries(addrs.map((a) => [a, 'ok']));
  root.innerHTML = `
    <div class="gpu-board">
      <div class="gpu-row">${gpus.map((a, i) => `<button class="gpu" data-a="${a}"><b>GPU ${i}</b><span>${a}</span></button>`).join('')}</div>
      ${sw.length ? `<div class="gpu-row sw">${sw.map((a, i) => `<button class="gpu nvs" data-a="${a}"><b>NVSwitch ${i}</b><span>${a}</span></button>`).join('')}</div>` : ''}
    </div>
    <div class="demo-bar"><button class="btn run">▶ systemctl start gpu-healthcheck</button>
      <span class="muted small">Click a device to break it: once for missing, twice for a bus error (<code>ff:ff</code>).</span></div>
    <div class="term" aria-live="polite"><div class="ln dim"># gpu-healthcheck.timer: next run in 4min 12s</div></div>
    <p class="demo-note">The PCIe addresses come from <code>gpu-healthcheck.sh</code> in the repo. The fault injection is simulated.</p>`;
  const paint = () => root.querySelectorAll<HTMLElement>('.gpu').forEach((b) => { b.dataset.s = state[b.dataset.a!]; });
  root.querySelectorAll<HTMLElement>('.gpu').forEach((b) => b.addEventListener('click', () => {
    const a = b.dataset.a!; state[a] = state[a] === 'ok' ? 'missing' : state[a] === 'missing' ? 'ffff' : 'ok'; paint();
  }));
  paint();
  const term = new Term(root.querySelector('.term')!);
  root.querySelector<HTMLButtonElement>('.run')!.onclick = async () => {
    const L: (string | { html: string; delay?: number })[] = [{ html: '<span class="dim">$</span> systemctl start gpu-healthcheck.service', delay: 300 }];
    let bad = 0;
    for (const a of addrs) {
      const label = gpus.includes(a) ? `GPU ${gpus.indexOf(a)}` : `NVSwitch ${sw.indexOf(a)}`;
      const s = state[a];
      if (s === 'ok') L.push({ html: `[ <span class="ok">OK</span> ] ${label.padEnd(11)} ${a}  lspci -vvs: present, link up`, delay: 60 });
      else if (s === 'missing') { bad++; L.push({ html: `[<span class="err">FAIL</span>] ${label.padEnd(11)} ${a}  device not found on bus`, delay: 60 }); }
      else { bad++; L.push({ html: `[<span class="err">FAIL</span>] ${label.padEnd(11)} ${a}  config space reads ff:ff (fell off the bus)`, delay: 60 }); }
    }
    L.push('', bad
      ? { html: `<span class="err b">gpu-healthcheck: ${bad} device(s) unhealthy. Exit 1, node marked for drain</span>` }
      : { html: '<span class="ok b">gpu-healthcheck: all devices present. Exit 0</span>' },
      { html: `<span class="dim">gpu-healthcheck.service: Deactivated successfully.</span>` });
    await term.stream(L, 50);
  };
}

/* ---------------- OWASP ZAP quick scan ---------------- */
export type ZapData = { type: 'zap'; flags: string[] };
const ALERTS: [string, 'High' | 'Medium' | 'Low' | 'Informational'][] = [
  ['Content Security Policy (CSP) Header Not Set', 'Medium'], ['Missing Anti-clickjacking Header', 'Medium'],
  ['Cookie No HttpOnly Flag', 'Low'], ['Server Leaks Version Information via "Server" Header', 'Low'],
  ['X-Content-Type-Options Header Missing', 'Low'], ['Strict-Transport-Security Header Not Set', 'Low'],
  ['Cross-Domain JavaScript Source File Inclusion', 'Low'], ['Information Disclosure - Suspicious Comments', 'Informational'],
  ['Modern Web Application', 'Informational'], ['SQL Injection', 'High'], ['Cross Site Scripting (Reflected)', 'High'],
];

export function mountZap(root: HTMLElement, data: ZapData) {
  root.innerHTML = `
    <div class="demo-bar">
      <label class="sel grow">target <input class="url" value="http://juice-shop:3000" spellcheck="false" /></label>
      <label class="sel">service <input class="svc" value="JuiceShop" size="9" spellcheck="false" /></label>
      <button class="btn run">▶ Scan</button>
    </div>
    <div class="term" aria-live="polite"><div class="ln dim"># ./zap_scan.sh &lt;URL&gt; &lt;SERVICE NAME&gt; [emails...]</div></div>
    <div class="zap-summary"></div>
    <p class="demo-note">Simulated in your browser: no request leaves the page. The command line matches what
    <code>zap_scan.sh</code> builds (${data.flags.map((f) => `<code>${esc(f)}</code>`).join(' ')}). Alerts are typical findings against the lab targets in <code>zap-testing-env</code>.</p>`;
  const term = new Term(root.querySelector('.term')!);
  const sum = root.querySelector<HTMLElement>('.zap-summary')!;
  root.querySelector<HTMLButtonElement>('.run')!.onclick = async () => {
    const url = root.querySelector<HTMLInputElement>('.url')!.value.trim() || 'http://example.test';
    const svc = root.querySelector<HTMLInputElement>('.svc')!.value.trim().replace(/\W/g, '') || 'Service';
    const vuln = /juice|dvwa|vuln|test/i.test(url);
    const found = ALERTS.filter(([, sev], i) => (vuln ? true : sev !== 'High') && (i * 7 + url.length) % 3 !== 0);
    sum.innerHTML = '';
    const date = new Date().toISOString().slice(0, 10);
    const L: (string | { html: string; delay?: number })[] = [
      { html: `<span class="dim">$</span> ./zap_scan.sh ${esc(url)} ${esc(svc)}`, delay: 300 },
      { html: `<span class="dim">+ zap.sh -cmd -quickurl ${esc(url)} -quickprogress -quickout zap-reports/${esc(svc)}-${date}.html</span>`, delay: 400 },
      'Accessing URL', 'Using traditional spider',
    ];
    for (let p = 0; p <= 100; p += 20) L.push({ html: `Spidering   [${'#'.repeat(p / 5).padEnd(20, '.')}] ${p}%`, delay: 150 });
    L.push('Active scanning');
    for (let p = 0; p <= 100; p += 25) L.push({ html: `Scanning    [${'#'.repeat(p / 5).padEnd(20, '.')}] ${p}%`, delay: 220 });
    L.push(`Attack complete. Writing HTML report to zap-reports/${svc}-${date}.html`, `gzip zap-reports/${svc}-${date}.html`,
      { html: `<span class="dim">appended run to zap-reports/scan.log</span>` },
      { html: '<span class="ok">report emailed to the recipients (skipped in demo)</span>' });
    if (!(await term.stream(L, 60))) return;
    const by = (s: string) => found.filter(([, v]) => v === s);
    sum.innerHTML = `<div class="zap-counts">${(['High', 'Medium', 'Low', 'Informational'] as const).map((s) => `<span class="sev ${s}">${s} <b>${by(s).length}</b></span>`).join('')}</div>
      <ul>${found.map(([n, s]) => `<li><span class="sev ${s}">${s}</span> ${esc(n)}</li>`).join('')}</ul>`;
  };
}

/* ---------------- LLM ops agent walkthrough ---------------- */
type Step = { who: string; title: string; body: string; code?: string };
const SCENARIOS: Record<string, Step[]> = {
  'Memory leak / OOMKilled': [
    { who: 'alert', title: 'CloudWatch alarm → SNS', body: 'orders-api: 6 pods OOMKilled in 10 min · p95 latency 2.4s (threshold 800ms)' },
    { who: 'agent', title: 'Gathers context', body: 'Pulls the last 30 min of container metrics, kubectl events and the Argo CD sync history for <code>apps/orders-api</code>.' },
    { who: 'agent', title: 'Correlates', body: 'Memory climbs linearly after deploy <code>a41c9e2</code> (40 min ago), which bumped the JSON parser. Limits are unchanged at 512Mi.' },
    { who: 'agent', title: 'Proposes a remediation PR', body: 'Short term: raise the limit and add an HPA memory target. It also flags the dependency bump for a human to review.',
      code: `--- a/apps/orders-api/values.yaml\n+++ b/apps/orders-api/values.yaml\n resources:\n   limits:\n-    memory: 512Mi\n+    memory: 768Mi\n autoscaling:\n+  targetMemoryUtilizationPercentage: 75` },
    { who: 'ci', title: 'Pipeline checks', body: 'kubeconform ✓ · policy (OPA) ✓ · diff limited to the service\'s own values ✓' },
    { who: 'human', title: 'Engineer approves and merges', body: 'The agent can\'t merge. A human reviews the PR and the reasoning attached to it.' },
    { who: 'gitops', title: 'Argo CD syncs', body: 'Rolling update completes. 0 OOMKills in 30 min, p95 back to 310ms, and the alarm returns to OK.' },
  ],
  'Disk filling on node': [
    { who: 'alert', title: 'Prometheus → Alertmanager', body: 'NodeFilesystemAlmostFull: ip-10-x-x-x /var at 91% and rising 2%/h' },
    { who: 'agent', title: 'Gathers context', body: 'Lists the largest paths under /var via SSM, which points at container logs from <code>batch-exporter</code> (14 GB, no rotation).' },
    { who: 'agent', title: 'Proposes a remediation PR', body: 'Sets log rotation on the DaemonSet and reduces the exporter\'s log level.',
      code: `--- a/platform/logging/containerd.toml\n+++ b/platform/logging/containerd.toml\n+[plugins."io.containerd.grpc.v1.cri".containerd]\n+  max_container_log_line_size = 16384\n--- a/apps/batch-exporter/values.yaml\n-logLevel: debug\n+logLevel: info` },
    { who: 'ci', title: 'Pipeline checks', body: 'terraform plan: no infra change · kubeconform ✓' },
    { who: 'human', title: 'Engineer approves and merges', body: 'The fix is merged, and the agent opens a follow-up issue to alert on log volume.' },
    { who: 'gitops', title: 'Argo CD syncs', body: '/var drops to 54%. Alert resolved.' },
  ],
};

export function mountAgent(root: HTMLElement) {
  root.innerHTML = `
    <div class="demo-bar">
      <label class="sel">incident <select>${Object.keys(SCENARIOS).map((k) => `<option>${esc(k)}</option>`).join('')}</select></label>
      <button class="btn run">▶ Fire alert</button>
    </div>
    <ol class="agent-flow"></ol>
    <p class="demo-note">Concept walkthrough of the platform's alert → triage → PR loop. The repo is private and still in progress.
    These scenarios are illustrative, not production data.</p>`;
  const flow = root.querySelector<HTMLElement>('.agent-flow')!;
  const sel = root.querySelector('select')!;
  let run = 0;
  root.querySelector<HTMLButtonElement>('.run')!.onclick = async () => {
    const id = ++run;
    flow.innerHTML = '';
    for (const s of SCENARIOS[sel.value]) {
      if (id !== run) return;
      const li = document.createElement('li');
      li.className = `step ${s.who}`;
      li.innerHTML = `<span class="who">${esc(s.who)}</span><div><b>${esc(s.title)}</b><p>${s.body}</p>${s.code ? `<pre class="diff">${esc(s.code).split('\n').map((l) => `<span class="${l.startsWith('+') ? 'ok' : l.startsWith('-') ? 'err' : 'dim'}">${l}</span>`).join('\n')}</pre>` : ''}</div>`;
      flow.appendChild(li);
      requestAnimationFrame(() => li.classList.add('in'));
      await sleep(s.code ? 1600 : 1000);
    }
  };
}

/* ---------------- embedded app ---------------- */
const APP_NOTES: Record<string, string> = {
  'daily-keruv': 'Runs solo here. The shared-streak sync (Supabase) is off in the public build.',
  'moving-to-israel': 'Data is kept in your browser. The AI assistant is off in the public build because the API key stays in the Cloudflare Worker.',
  'war-tracker': 'Fetches live public sources. Some feeds block browser (CORS) requests and only load in the native app.',
  'edc-visualisation': 'Everything runs locally in your browser.',
};

export function mountApp(root: HTMLElement, repo: string, newTab = false) {
  const src = `${import.meta.env.BASE_URL}demos/${repo}/`;
  root.innerHTML = `
    <div class="phone"><div class="screen"><button class="btn launch">${newTab ? 'Open live app ↗' : '▶ Launch live app'}</button></div></div>
    <p class="demo-note">${esc(APP_NOTES[repo] || '')} Built for the web from the repo with <code>expo export</code>.</p>`;
  const screen = root.querySelector<HTMLElement>('.screen')!;
  root.querySelector<HTMLButtonElement>('.launch')!.onclick = async () => {
    const ok = await fetch(src, { method: 'HEAD' }).then((r) => r.ok && (r.headers.get('content-type') || '').includes('html')).catch(() => false);
    if (!ok) { screen.innerHTML = `<p class="muted pad">Live demo not available right now.</p>`; return; }
    // Apps that need cross-origin isolation (SQLite/wasm) can't run inside this page's iframe.
    if (newTab) { window.open(src, '_blank', 'noopener'); return; }
    screen.innerHTML = `<iframe src="${src}" title="${esc(repo)} live demo" allow="geolocation"></iframe>`;
  };
}

/** A web game hosted by its own repo, played inside a phone frame. It only loads when started. */
export function mountGame(root: HTMLElement, { repo, play, site, poster, board }: Featured) {
  const links = [
    `<a href="${esc(play)}" target="_blank" rel="noopener">Play full screen</a>`,
    site ? `<a href="${esc(site)}">Website</a>` : '',
    board ? `<a href="${esc(board)}" target="_blank" rel="noopener">Project board</a>` : '',
  ].filter(Boolean).join(' · ');
  root.innerHTML = `
    <div class="phone"><div class="screen"${poster ? ` style="background:url('${esc(poster)}') center / cover"` : ''}><button class="btn launch">▶ Play</button></div></div>
    <p class="demo-note">${links}</p>`;
  root.querySelector<HTMLButtonElement>('.launch')!.onclick = () => {
    root.querySelector('.screen')!.innerHTML = `<iframe src="${esc(play)}" title="${esc(repo)}" allow="fullscreen; autoplay; screen-wake-lock"></iframe>`;
  };
}

/** A project with a website of its own: a picture of it that opens it. */
export function mountPage(root: HTMLElement, { repo, site, poster, board }: Featured) {
  root.innerHTML = `
    <a class="page-shot" href="${esc(site)}"><img src="${esc(poster)}" alt="${esc(repo)} website" loading="lazy" width="1680" height="960" /><span class="btn">Open the replay</span></a>
    <p class="demo-note"><a href="${esc(site)}">Website</a>${board ? ` · <a href="${esc(board)}" target="_blank" rel="noopener">Project board</a>` : ''}</p>`;
}
