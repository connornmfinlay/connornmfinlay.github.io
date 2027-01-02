import './style.css';
import { contactButtons, contactSection, D, type Featured, footer, hasDemo, nav, P, reveal } from './shared';
import { ago, esc, LANG_COLORS } from './util';
import { mountAnsible, type AnsibleData } from './demos/ansible';
import { mountTerraform, type TerraformData } from './demos/terraform';
import { mountAgentwatch } from './demos/agentwatch';
import { mountAgent, mountApp, mountGame, mountGpu, mountPage, mountTree, mountZap, type GpuData, type TreeData, type ZapData } from './demos/misc';

const DEMO_LABEL: Record<string, string> = {
  ansible: 'playbook run', terraform: 'plan & apply', tree: 'repo explorer', gpu: 'health check',
  zap: 'security scan', agent: 'incident walkthrough', agentwatch: 'live demo', app: 'live app', game: 'playable', page: 'failure replay',
};

function langBar(langs: [string, number][], cls = 'langbar') {
  const total = langs.reduce((s, [, v]) => s + v, 0) || 1;
  return `<div class="${cls}">${langs.map(([l, v]) => `<span style="flex:${v / total};background:${LANG_COLORS[l] || '#8b949e'}" title="${esc(l)} ${Math.round((v / total) * 100)}%"></span>`).join('')}</div>`;
}

function card(f: Featured) {
  const langs = Object.entries(f.languages || {}) as [string, number][];
  const live = hasDemo(f);
  const phone = f.demo === 'app' || f.demo === 'game';
  const wide = live && !phone;
  return `
  <article data-search="${esc([f.repo, f.blurb, ...f.tags, f.language || ''].join(' ').toLowerCase())}" data-live="${live ? 1 : 0}" class="card ${wide ? 'wide' : ''} ${['ansible', 'terraform', 'agentwatch'].includes(f.demo) && f.demoData ? 'stack' : ''} ${phone ? 'app-card' : ''}" id="${esc(f.repo)}">
    <div class="info">
      <header>
        <h3>${f.url ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.repo)}</a>` : esc(f.repo)}</h3>
        ${f.private ? '<span class="badge priv" title="Private repo: summary only">private</span>' : ''}
        ${live ? `<span class="badge live">● ${esc(DEMO_LABEL[f.demo] || 'demo')}</span>` : ''}
      </header>
      <p class="blurb">${esc(f.blurb)}</p>
      <div class="tags">${f.tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>
      <div class="meta">
        ${f.language ? `<span><i class="dot" style="background:${LANG_COLORS[f.language] || '#8b949e'}"></i>${esc(f.language)}</span>` : ''}
        ${f.commitCount ? `<span>${f.commitCount} commit${f.commitCount === 1 ? '' : 's'}</span>` : ''}
        ${f.stars ? `<span>★ ${f.stars}</span>` : ''}
        <span title="${esc(f.pushedAt)}" data-ago="${esc(f.pushedAt)}">pushed ${ago(f.pushedAt)}</span>
      </div>
      ${langs.length > 1 ? langBar(langs) : ''}
      ${f.commits.length ? `<details class="commits"><summary>Recent commits</summary><ul>${f.commits.map((c) =>
        `<li><a href="${esc(c.url)}" target="_blank" rel="noopener"><code>${esc(c.sha)}</code></a> ${esc(c.message)} <span class="muted">${ago(c.date)}</span></li>`).join('')}</ul></details>` : ''}
    </div>
    ${live ? `<div class="demo" data-demo="${esc(f.demo)}" data-repo="${esc(f.repo)}"></div>` : ''}
  </article>`;
}

function render() {
  const sections = P.sections.map((s) => {
    const items = D.featured.filter((f) => f.section === s.id);
    if (!items.length) return '';
    return `<section id="s-${esc(s.id)}"><h2>${esc(s.title)} <span class="count">${items.length}</span></h2>
      <div class="grid">${items.map(card).join('')}</div></section>`;
  }).join('');

  const demoCount = D.featured.filter(hasDemo).length;

  document.querySelector('#app')!.innerHTML = `
  ${nav('projects')}
  <header class="hero">
    <div>
      <p class="kicker">Portfolio</p>
      <h1>Projects</h1>
      <p class="headline">Real infrastructure work, replayed in your browser.</p>
      <p class="tagline">${esc(P.tagline)}</p>
      <div class="ctas"><a class="cta primary" href="#work">Browse projects ↓</a>${contactButtons()}</div>
      <div class="stats">
        <div><b>${D.featured.length}</b><span>featured projects</span></div>
        <div><b>${demoCount}</b><span>live demos on this page</span></div>
        <div><b>${D.stats.featuredCommits}</b><span>commits in featured repos</span></div>
        <div><b>${D.stats.totalRepos}</b><span>repos on GitHub</span></div>
      </div>
      ${langBar(D.stats.languages as [string, number][], 'langbar big')}
      <div class="legend">${(D.stats.languages as [string, number][]).map(([l]) => `<span><i class="dot" style="background:${LANG_COLORS[l] || '#8b949e'}"></i>${esc(l)}</span>`).join('')}</div>
    </div>
    <aside class="activity">
      <h4><span class="pulse"></span> Live GitHub activity</h4>
      <ul id="activity"><li class="muted">loading…</li></ul>
    </aside>
  </header>
  <main>
    <div id="work" class="filterbar">
      <input id="q" type="search" placeholder="Search projects, e.g. Ansible, GPU, Wazuh, Expo" aria-label="Filter projects" />
      <label class="chk"><input id="liveonly" type="checkbox" /> Live demos only</label>
      <div class="jump">${P.sections.map((s) => `<a href="#s-${esc(s.id)}">${esc(s.title)}</a>`).join('')}<a href="#all">Other repos</a></div>
      <span id="qcount" class="muted small"></span>
    </div>
    <p id="noresults" class="muted pad" hidden>No projects match. <a href="#" id="qclear">Clear the filter</a>.</p>
    ${sections}
    <section id="all"><h2>Other public repos <span class="count">${D.others.length}</span></h2>
      <div class="others">${D.others.map((o) => `<a class="other" href="${esc(o.url)}" target="_blank" rel="noopener">
        <b>${esc(o.name)}</b><span>${esc(o.description || '')}</span>
        <small>${o.language ? `<i class="dot" style="background:${LANG_COLORS[o.language] || '#8b949e'}"></i>${esc(o.language)} · ` : ''}${ago(o.pushedAt)}</small></a>`).join('')}</div>
    </section>
    ${contactSection()}
  </main>
  ${footer()}`;

  for (const el of document.querySelectorAll<HTMLElement>('.demo')) {
    const f = D.featured.find((x) => x.repo === el.dataset.repo)!;
    const lazy = () => {
      switch (f.demo) {
        case 'ansible': return mountAnsible(el, f.demoData as AnsibleData, f.repo);
        case 'terraform': return mountTerraform(el, f.demoData as TerraformData, f.repo);
        case 'tree': return mountTree(el, f.demoData as TreeData, f.repo, f.url);
        case 'gpu': return mountGpu(el, f.demoData as GpuData);
        case 'zap': return mountZap(el, f.demoData as ZapData);
        case 'agentwatch': return mountAgentwatch(el, f.repo);
        case 'agent': return mountAgent(el);
        case 'game': return mountGame(el, f);
        case 'page': return mountPage(el, f);
        case 'app': return mountApp(el, f.repo, Boolean(f.web?.newTab));
      }
    };
    // Mounting is cheap (no network); app iframes only load when clicked.
    try { lazy(); } catch (err) { el.innerHTML = '<p class="muted">Demo failed to load.</p>'; console.error(f.repo, err); }
  }
}

/** Client-side, unauthenticated: public events only. Cached 10 min to stay under the 60 req/h limit. */
async function activity() {
  const ul = document.querySelector('#activity')!;
  const key = 'gh-events';
  let events: any[] | null = null;
  try {
    const c = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (c && Date.now() - c.t < 600_000) events = c.events;
  } catch {}
  if (!events) {
    try {
      const r = await fetch(`https://api.github.com/users/${P.owner}/events/public?per_page=40`);
      if (r.ok) { events = await r.json(); sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), events })); }
    } catch {}
  }
  const items: { repo: string; text: string; at: string; url: string }[] = [];
  // Only repos that were public at build time: GitHub keeps serving old events for repos made private.
  const shown = new Set([...D.featured.filter((f) => !f.private).map((f) => f.repo), ...D.others.map((o: any) => o.name)]);
  for (const e of events || []) {
    const repo = e.repo.name.split('/')[1];
    if (!shown.has(repo)) continue;
    if (e.type === 'PushEvent') {
      for (const c of (e.payload.commits || []).slice(-2).reverse())
        items.push({ repo, text: c.message.split('\n')[0], at: e.created_at, url: `https://github.com/${e.repo.name}/commit/${c.sha}` });
      if (!e.payload.commits?.length) items.push({ repo, text: `pushed to ${String(e.payload.ref || '').replace('refs/heads/', '')}`, at: e.created_at, url: `https://github.com/${e.repo.name}` });
    } else if (e.type === 'CreateEvent') items.push({ repo, text: `created ${e.payload.ref_type}${e.payload.ref ? ` ${e.payload.ref}` : ''}`, at: e.created_at, url: `https://github.com/${e.repo.name}` });
    else if (e.type === 'PullRequestEvent') items.push({ repo, text: `${e.payload.action} PR #${e.payload.number}`, at: e.created_at, url: e.payload.pull_request?.html_url });
  }
  // Fallback: commits captured at build time.
  if (!items.length) for (const f of D.featured) for (const c of f.commits) items.push({ repo: f.repo, text: c.message, at: c.date!, url: c.url });
  items.sort((a, b) => b.at.localeCompare(a.at));
  ul.innerHTML = items.slice(0, 9).map((i) => `<li><a href="${esc(i.url)}" target="_blank" rel="noopener"><b>${esc(i.repo)}</b> ${esc(i.text.slice(0, 80))}</a><span class="muted">${ago(i.at)}</span></li>`).join('')
    || '<li class="muted">No recent public activity.</li>';
}

function filters() {
  const q = document.querySelector<HTMLInputElement>('#q')!;
  const live = document.querySelector<HTMLInputElement>('#liveonly')!;
  const count = document.querySelector<HTMLElement>('#qcount')!;
  const none = document.querySelector<HTMLElement>('#noresults')!;
  const apply = () => {
    const terms = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const c of document.querySelectorAll<HTMLElement>('.card')) {
      const ok = terms.every((t) => c.dataset.search!.includes(t)) && (!live.checked || c.dataset.live === '1');
      c.hidden = !ok; if (ok) shown++;
    }
    for (const s of document.querySelectorAll<HTMLElement>('main section[id^="s-"]')) s.hidden = !s.querySelector('.card:not([hidden])');
    const active = terms.length || live.checked;
    count.textContent = active ? `${shown} of ${D.featured.length} projects` : '';
    none.hidden = shown > 0;
  };
  q.addEventListener('input', apply); live.addEventListener('change', apply);
  document.querySelector('#qclear')!.addEventListener('click', (e) => { e.preventDefault(); q.value = ''; live.checked = false; apply(); });
  const pre = new URLSearchParams(location.search).get('q');
  if (pre) { q.value = pre; apply(); }
  addEventListener('keydown', (e) => { if (e.key === '/' && document.activeElement !== q) { e.preventDefault(); q.focus(); } });
}

render();
filters();
reveal('.card, .hl, .other');
activity();

