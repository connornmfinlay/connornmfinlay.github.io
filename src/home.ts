import './style.css';
import './home.css';
import { contactButtons, D, footer, hasDemo, nav, P, url } from './shared';
import { esc, sleep } from './util';

// Old links pointed at /#<repo> or /#s-<section> when the projects lived on the home page.
{
  const h = decodeURIComponent(location.hash.slice(1));
  if (h && (h === 'all' || h.startsWith('s-') || D.featured.some((f) => f.repo === h))) location.replace(url('projects', `#${h}`));
}

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const live = D.featured.filter(hasDemo);
const skills = P.skills || [];
const allTags = (g: string) => skills.find((s) => s.group.toLowerCase().startsWith(g))?.items || [];

/* ---------- ASCII banner (ANSI Shadow style, drawn by hand) ---------- */
const GLYPHS: Record<string, string[]> = {
  C: [' ██████╗', '██╔════╝', '██║     ', '██║     ', '╚██████╗', ' ╚═════╝'],
  O: [' ██████╗ ', '██╔═══██╗', '██║   ██║', '██║   ██║', '╚██████╔╝', ' ╚═════╝ '],
  N: ['███╗   ██╗', '████╗  ██║', '██╔██╗ ██║', '██║╚██╗██║', '██║ ╚████║', '╚═╝  ╚═══╝'],
  R: ['██████╗ ', '██╔══██╗', '██████╔╝', '██╔══██╗', '██║  ██║', '╚═╝  ╚═╝'],
  F: ['███████╗', '██╔════╝', '█████╗  ', '██╔══╝  ', '██║     ', '╚═╝     '],
  I: ['██╗', '██║', '██║', '██║', '██║', '╚═╝'],
  L: ['██╗     ', '██║     ', '██║     ', '██║     ', '███████╗', '╚══════╝'],
  A: [' █████╗ ', '██╔══██╗', '███████║', '██╔══██║', '██║  ██║', '╚═╝  ╚═╝'],
  Y: ['██╗   ██╗', '╚██╗ ██╔╝', ' ╚████╔╝ ', '  ╚██╔╝  ', '   ██║   ', '   ╚═╝   '],
};
const bannerWord = (w: string) => GLYPHS.C.map((_, row) => [...w].map((ch) => GLYPHS[ch]?.[row] ?? '').join(''));
const nameParts = P.name.toUpperCase().split(/\s+/).filter((w) => [...w].every((c) => GLYPHS[c]));
const banner = () => `<pre class="banner" aria-label="${esc(P.name)}">${nameParts.map((w) => bannerWord(w).join('\n')).join('\n')}</pre>`;

/* ---------- page ---------- */
document.querySelector('#app')!.innerHTML = `
  ${nav('home')}
  <main class="home-main">
    <section class="home-hero">
      <div class="home-intro">
        ${P.availability ? `<p class="avail"><span class="pulse"></span>${esc(P.availability)}</p>` : ''}
        <p class="kicker">${esc(P.role)}</p>
        <h1 class="glitch" data-text="${esc(P.name)}">${esc(P.name)}</h1>
        <p class="headline">${esc(P.headline || '')}</p>
        <p class="home-sub">${live.length} live demos built from real repos: Ansible runs, Terraform plans and apps you can use. Have a look around, or poke the terminal.</p>
        <div class="ctas"><a class="cta primary" href="${url('projects')}">View projects →</a><a class="cta" href="${url('about')}">About me</a>${contactButtons(false, false)}</div>
        <p class="hint">tip: try <kbd>help</kbd>, <kbd>neofetch</kbd>, <kbd>projects</kbd> or <kbd>sudo hire-me</kbd></p>
      </div>
      <div class="term-win" role="region" aria-label="Interactive terminal">
        <div class="term-title"><span class="tdots"><i></i><i></i><i></i></span><span>${esc(P.owner)}@portfolio: ~</span><span class="dim">zsh</span></div>
        <div class="term-body" id="tb">
          <div id="tout" aria-live="polite"></div>
          <form id="tform" class="tline" autocomplete="off" hidden>
            <label for="tin" class="prompt">${promptHtml()}</label>
            <input id="tin" spellcheck="false" autocapitalize="off" aria-label="Terminal command" />
          </form>
        </div>
      </div>
    </section>

    <section class="home-tiles">
      <a class="tile" href="${url('projects')}"><span class="tile-cmd">$ cd ~/projects</span><b>${D.featured.length} projects</b><span>${live.length} live demos, GPU fleets, SIEM clusters, edge networks and apps.</span></a>
      <a class="tile" href="${url('about')}"><span class="tile-cmd">$ cat about.txt</span><b>About me</b><span>What I work on, how I work, and the stack I use.</span></a>
      <a class="tile" href="${url('about', '#contact')}"><span class="tile-cmd">$ ./contact.sh</span><b>Get in touch</b><span>${esc(P.availability || 'Say hello')}.</span></a>
    </section>

    <section class="home-demos">
      <h2><span class="hash">#</span> Run something</h2>
      <div class="demo-strip">${live.slice(0, 4).map((f) => `<a class="ds" href="${url('projects', `#${esc(f.repo)}`)}">
        <code>${esc(f.repo)}</code><span>${esc(f.blurb.split(/(?<=\.)\s/)[0])}</span><small>▶ ${esc(f.demo === 'ansible' ? 'replay the playbook' : f.demo === 'agent' ? 'fire an alert' : f.demo === 'app' ? 'launch the app' : 'explore the repo')}</small></a>`).join('')}</div>
    </section>
  </main>
  ${footer()}`;

function promptHtml() {
  return `<span class="p-user">${esc(P.owner)}</span><span class="dim">@</span><span class="p-host">portfolio</span><span class="dim">:</span><span class="p-dir">~</span><span class="dim">$</span>`;
}

/* ---------- terminal ---------- */
const out = document.querySelector<HTMLElement>('#tout')!;
const body = document.querySelector<HTMLElement>('#tb')!;
const form = document.querySelector<HTMLFormElement>('#tform')!;
const input = document.querySelector<HTMLInputElement>('#tin')!;
const history: string[] = [];
let hIdx = 0;
let busy = false;

const print = (html = '&nbsp;', cls = '') => {
  const d = document.createElement('div');
  d.className = `tl ${cls}`;
  d.innerHTML = html;
  out.appendChild(d);
  body.scrollTop = body.scrollHeight;
};
const echoCmd = (cmd: string) => print(`${promptHtml()} <span class="cmd">${esc(cmd)}</span>`);
const link = (href: string, text: string, ext = false) => `<a href="${esc(href)}"${ext ? ' target="_blank" rel="noopener"' : ''}>${esc(text)}</a>`;
const pad = (s: string, n: number) => s + ' '.repeat(Math.max(1, n - s.length));

const FILES: Record<string, () => string[]> = {
  'about.txt': () => [
    `${esc(P.name)}: ${esc(P.role)}.`,
    esc(P.headline || ''),
    '',
    ...(P.highlights || []).map((h) => `<span class="ok">▸</span> <b>${esc(h.title)}</b>: ${esc(h.text)}`),
    '',
    `More: ${link(url('about'), 'the about page')}`,
  ],
  'skills.txt': () => skills.map((g) => `<span class="p-dir">${esc(pad(g.group, 26))}</span>${esc(g.items.join(', '))}`),
  'contact.txt': () => contactLines(),
};

function contactLines() {
  const L = P.links;
  return [
    L.email ? `<span class="dim">email    </span>${link(`mailto:${L.email}`, L.email)}` : '',
    L.linkedin ? `<span class="dim">linkedin </span>${link(L.linkedin, 'linkedin.com/in/' + L.linkedin.split('/in/')[1]?.replace(/\/$/, ''), true)}` : '',
    `<span class="dim">github   </span>${link(L.github, L.github.replace('https://', ''), true)}`,
  ].filter(Boolean);
}

function neofetch() {
  const logo = GLYPHS.C.map((r, i) => `${r} ${GLYPHS.F[i]}`);
  const info: [string, string][] = [
    ['Role', P.role],
    ['Status', P.availability || ''],
    ['Automation', allTags('automation').join(' · ')],
    ['Platforms', allTags('platforms').join(' · ')],
    ['Sec & obs', allTags('observability').join(' · ')],
    ['Languages', allTags('languages').join(' · ')],
    ['Editor', 'Neovim'],
    ['Homelab', 'Fedora + Podman, Raspberry Pi cluster'],
    ['Repos', `${D.stats.totalRepos} (${D.featured.length} featured, ${live.length} live demos)`],
    ['Commits', `${D.stats.featuredCommits} in featured repos`],
  ];
  const head = `<span class="p-user">${esc(P.owner)}</span>@<span class="p-host">portfolio</span>`;
  const lines = [head, '<span class="dim">' + '─'.repeat(P.owner.length + 10) + '</span>',
    ...info.filter(([, v]) => v).map(([k, v]) => `<span class="p-host b">${esc(k)}</span><span class="dim">:</span> ${esc(v)}`),
    '', ['#ff7b72', '#e3b341', '#7ee787', '#79c0ff', '#d2a8ff', '#56d4dd', '#e6edf3'].map((c) => `<span class="swatch" style="background:${c}"></span>`).join('')];
  print(`<div class="nf"><pre class="nf-logo">${esc(logo.join('\n'))}</pre><div class="nf-info">${lines.map((l) => `<div>${l || '&nbsp;'}</div>`).join('')}</div></div>`);
}

let rainBoost: (on: boolean) => void = () => {};

type Cmd = { desc?: string; run: (args: string[]) => void | Promise<void> };
const go = (href: string) => { print(`<span class="dim">→ opening ${esc(href)}</span>`); setTimeout(() => { location.href = href; }, 350); };

const CMDS: Record<string, Cmd> = {
  help: { desc: 'list commands', run: () => {
    for (const [k, c] of Object.entries(CMDS)) if (c.desc) print(`<span class="ok">${esc(pad(k, 12))}</span><span class="muted">${esc(c.desc)}</span>`);
    print('<span class="dim">↑/↓ history · tab completes · ctrl+l clears</span>');
  } },
  whoami: { desc: 'who is this?', run: () => { print(`<b>${esc(P.name)}</b>: ${esc(P.role)}`); print(`<span class="muted">${esc(P.headline || '')}</span>`); } },
  neofetch: { desc: 'system info, but for a person', run: neofetch },
  projects: { desc: 'list projects (projects <filter>)', run: ([q]) => {
    const term = (q || '').toLowerCase();
    for (const s of P.sections) {
      const items = D.featured.filter((f) => f.section === s.id && (!term || [f.repo, f.blurb, ...f.tags].join(' ').toLowerCase().includes(term)));
      if (!items.length) continue;
      print(`<span class="p-dir b">${esc(s.title)}/</span>`);
      for (const f of items) print(`  ${hasDemo(f) ? '<span class="ok">▶</span>' : '<span class="dim">·</span>'} ${link(url('projects', `#${f.repo}`), f.repo)}  <span class="muted">${esc(f.tags.join(', '))}</span>`);
    }
    print(`<span class="dim">▶ = live demo · open &lt;name&gt; to jump to one</span>`);
  } },
  open: { desc: 'open <project>', run: ([r]) => {
    const f = D.featured.find((x) => x.repo === r);
    if (!r) return print('usage: open &lt;project&gt;   (tab completes)', 'err');
    if (!f) return print(`open: ${esc(r)}: no such project`, 'err');
    go(url('projects', `#${f.repo}`));
  } },
  ls: { desc: 'list files', run: ([d]) => {
    if (d && d.replace(/\/$/, '') === 'projects') return CMDS.projects.run([]);
    print(`<span class="p-dir b">projects/</span>  ${Object.keys(FILES).join('  ')}  <span class="ok">hire-me.sh*</span>`);
  } },
  cat: { desc: 'cat <file>', run: ([f]) => {
    if (!f) return print('usage: cat &lt;file&gt;', 'err');
    if (f.replace(/\/$/, '') === 'projects') return print('cat: projects: Is a directory', 'err');
    if (f === 'hire-me.sh') return print('#!/bin/sh\nexec sudo hire-me "$@"'.replace('\n', '<br>'));
    const file = FILES[f];
    if (!file) return print(`cat: ${esc(f)}: No such file or directory`, 'err');
    file().forEach((l) => print(l || '&nbsp;'));
  } },
  cd: { run: ([d = '~']) => {
    const t = d.replace(/^~\//, '').replace(/\/$/, '');
    if (t === 'projects') return go(url('projects'));
    if (t === 'about') return go(url('about'));
    if (t === '~' || t === '' || t === '.') return;
    print(`cd: no such file or directory: ${esc(d)}`, 'err');
  } },
  skills: { desc: 'the stack', run: () => FILES['skills.txt']().forEach((l) => print(l)) },
  about: { desc: 'go to the about page', run: () => go(url('about')) },
  contact: { desc: 'how to reach me', run: () => contactLines().forEach((l) => print(l)) },
  sudo: { desc: 'sudo hire-me', run: async (args) => {
    if (args[0] !== 'hire-me' && args.join(' ') !== './hire-me.sh') return print(`${esc(P.owner)} is not in the sudoers file. This incident will be reported.`, 'err');
    print('<span class="dim">[sudo] password for recruiter: ••••••••</span>');
    await sleep(500);
    for (const s of ['checking references', 'compiling experience', 'verifying uptime']) {
      print(`<span class="dim">${s}…</span> <span class="ok">ok</span>`);
      await sleep(260);
    }
    print('<span class="ok b">Access granted.</span> The best next step is a message:');
    contactLines().forEach((l) => print('  ' + l));
  } },
  'hire-me': { run: () => CMDS.sudo.run(['hire-me']) },
  './hire-me.sh': { run: () => CMDS.sudo.run(['hire-me']) },
  history: { desc: 'command history', run: () => history.forEach((h, i) => print(`<span class="dim">${String(i + 1).padStart(4)}</span>  ${esc(h)}`)) },
  matrix: { desc: 'wake up…', run: () => { rainBoost(true); print('<span class="ok">follow the white rabbit.</span>'); setTimeout(() => rainBoost(false), 6000); } },
  date: { run: () => print(esc(new Date().toString())) },
  echo: { run: (a) => print(esc(a.join(' '))) },
  pwd: { run: () => print(`/home/${esc(P.owner)}`) },
  uname: { run: () => print('Linux portfolio 6.12.0-cnf x86_64 GNU/Linux') },
  clear: { desc: 'clear the screen', run: () => { out.innerHTML = ''; } },
  exit: { run: () => go(url('projects')) },
  rm: { run: (a) => print(a.includes('-rf') ? 'nice try. this box is managed by Ansible: it would be back in one run.' : 'rm: permission denied', 'err') },
  vim: { run: () => print('already in a terminal. you are free to go: <kbd>:q</kbd>', 'muted') },
  nvim: { run: () => CMDS.vim.run([]) },
  ping: { run: ([h]) => print(`PING ${esc(h || 'recruiter')}: 64 bytes, time=0.4 ms. Reply fastest by ${P.links.email ? link(`mailto:${P.links.email}`, 'email') : 'email'}.`) },
  ssh: { run: () => print('Permission denied (publickey,keyboard-interactive). 2FA is on. Of course it is.', 'err') },
  ansible: { run: () => print(`see real playbook runs: ${link(url('projects', '#s-ansible'), 'projects → Ansible')}`) },
  terraform: { run: () => print(`see real plans: ${link(url('projects', '#s-infra'), 'projects → Provisioning')}`) },
};

async function run(raw: string) {
  const line = raw.trim();
  echoCmd(line);
  if (!line) return;
  history.push(line); hIdx = history.length;
  const [name, ...args] = line.split(/\s+/);
  const key = name === 'sudo' ? 'sudo' : name;
  const c = CMDS[key];
  if (!c) { print(`zsh: command not found: ${esc(name)}  <span class="dim">(try help)</span>`, 'err'); return; }
  await c.run(args);
}

function complete(v: string) {
  const parts = v.split(/\s+/);
  let pool: string[]; let cur: string;
  if (parts.length <= 1) { pool = Object.keys(CMDS); cur = parts[0] || ''; }
  else {
    cur = parts[parts.length - 1];
    const c = parts[0];
    pool = c === 'open' ? D.featured.map((f) => f.repo) : c === 'cat' ? [...Object.keys(FILES), 'hire-me.sh'] : c === 'cd' || c === 'ls' ? ['projects/', 'about'] : c === 'sudo' ? ['hire-me'] : [];
  }
  const hits = pool.filter((p) => p.startsWith(cur));
  if (hits.length === 1) return [...parts.slice(0, -1), hits[0]].join(' ') + (hits[0].endsWith('/') ? '' : ' ');
  if (hits.length > 1) {
    echoCmd(v); print(hits.map(esc).join('  '), 'muted');
    let pre = hits[0];
    for (const h of hits) while (!h.startsWith(pre)) pre = pre.slice(0, -1);
    return [...parts.slice(0, -1), pre].join(' ');
  }
  return v;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (busy) return;
  const v = input.value; input.value = '';
  busy = true;
  await run(v);
  busy = false;
  body.scrollTop = body.scrollHeight;
});
input.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowUp' && history.length) { e.preventDefault(); hIdx = Math.max(0, hIdx - 1); input.value = history[hIdx]; }
  else if (e.key === 'ArrowDown') { e.preventDefault(); hIdx = Math.min(history.length, hIdx + 1); input.value = history[hIdx] ?? ''; }
  else if (e.key === 'Tab') { e.preventDefault(); input.value = complete(input.value); }
  else if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); out.innerHTML = ''; }
  else if (e.key === 'c' && e.ctrlKey && input.selectionStart === input.selectionEnd) { echoCmd(input.value + '^C'); input.value = ''; }
});
body.addEventListener('click', () => { if (!getSelection()?.toString()) input.focus({ preventScroll: true }); });

/* ---------- boot ---------- */
async function boot() {
  let skip = reduced || sessionStorage.getItem('booted') === '1';
  const skipNow = () => { skip = true; };
  body.addEventListener('click', skipNow, { once: true });
  addEventListener('keydown', skipNow, { once: true });
  const t = (n: number) => `[${n.toFixed(6).padStart(12)}]`;
  const repo = (r: string) => (D.featured.some((f) => f.repo === r) ? ` <span class="dim">(${esc(r)})</span>` : '');
  const okl = (s: string, r = '') => `<span class="dim">[</span><span class="ok">  OK  </span><span class="dim">]</span> ${s}${repo(r)}`;
  const lines = [
    `<span class="dim">${t(0)}</span> Linux version 6.12.0-cnf (portfolio@github-actions) #1 SMP PREEMPT_DYNAMIC`,
    `<span class="dim">${t(0.004211)}</span> pci 0000:1b:00.0: enumerating GPU and NVSwitch devices`,
    `<span class="dim">${t(0.183022)}</span> zfs: pool 'tank' imported, 0 errors`,
    okl('Started bonded network interfaces.', 'maas-terraform-gpu'),
    okl('Started HAProxy + keepalived VIP.', 'edge-gateway-ansible'),
    okl('Started SSH gateway (PAM 2FA).', 'edge-gateway-ansible'),
    okl('Started Wazuh SIEM manager.', 'wazuh-cluster-ansible'),
    okl('Started gpu-healthcheck.timer.', 'gpu-healthcheck'),
    okl('Started ops agent: watching alerts.', 'devops-agent-platform'),
    okl('Reached target <b>Kubernetes GPU node</b>.'),
    okl(`Loaded <b>${D.featured.length}</b> projects, <b>${live.length}</b> live demos.`),
    '',
  ];
  if (!skip) {
    for (const l of lines) { if (skip) break; print(l || '&nbsp;', 'boot'); await sleep(70 + Math.random() * 90); }
    if (!skip) await sleep(450);
    out.innerHTML = '';
  }
  sessionStorage.setItem('booted', '1');
  print(banner());
  print(`<span class="muted">Welcome. Type</span> <span class="ok">help</span> <span class="muted">to look around, or click a link above.</span>`);
  print();
  form.hidden = false;
  // Show something useful straight away: type "neofetch" for the visitor.
  const auto = 'neofetch';
  if (!skip) {
    for (let i = 1; i <= auto.length; i++) { input.value = auto.slice(0, i); await sleep(70); }
    await sleep(200);
  }
  input.value = '';
  await run(auto);
  if (matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
}

/* ---------- matrix rain ---------- */
function rain() {
  const c = document.querySelector<HTMLCanvasElement>('#rain')!;
  const ctx = c.getContext('2d');
  if (!ctx) return;
  const chars = 'アイウエオカキクケコサシスセソタチツテトナニヌネノ01{}[]<>$#/=;:+*'.split('');
  const fs = 16;
  let cols: number[] = [];
  const size = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    c.width = innerWidth * dpr; c.height = innerHeight * dpr;
    c.style.width = `${innerWidth}px`; c.style.height = `${innerHeight}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cols = Array.from({ length: Math.ceil(innerWidth / fs) }, () => Math.random() * -50);
    ctx.fillStyle = '#05070a'; ctx.fillRect(0, 0, innerWidth, innerHeight);
  };
  size(); addEventListener('resize', size);
  let boost = false;
  rainBoost = (on) => { boost = on; c.classList.toggle('boost', on); };
  if (reduced) return;
  let last = 0;
  const frame = (ts: number) => {
    requestAnimationFrame(frame);
    if (document.hidden || ts - last < (boost ? 33 : 55)) return;
    last = ts;
    ctx.fillStyle = 'rgba(5,7,10,0.09)';
    ctx.fillRect(0, 0, innerWidth, innerHeight);
    ctx.font = `${fs - 2}px ui-monospace, monospace`;
    cols.forEach((y, i) => {
      const ch = chars[(Math.random() * chars.length) | 0];
      ctx.fillStyle = Math.random() > 0.975 ? '#d7ffd9' : '#7ee787';
      ctx.fillText(ch, i * fs, y * fs);
      cols[i] = y * fs > innerHeight && Math.random() > (boost ? 0.9 : 0.975) ? 0 : y + 1;
    });
  };
  requestAnimationFrame(frame);
}

rain();
boot();
