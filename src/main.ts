import './style.css';
import data from './data/generated.json';
import { ago, esc, LANG_COLORS } from './util';
import { mountAnsible, type AnsibleData } from './demos/ansible';
import { mountTerraform, type TerraformData } from './demos/terraform';
import { mountAgent, mountApp, mountGpu, mountTree, mountZap, type GpuData, type TreeData, type ZapData } from './demos/misc';

type Featured = {
  repo: string; section: string; demo: string; private: boolean; blurb: string; tags: string[];
  language: string | null; pushedAt: string; url: string | null; stars: number | null;
  languages: Record<string, number> | null; commitCount: number | null;
  commits: { sha: string; message: string; date: string; url: string }[];
  demoData: any; web?: { newTab?: boolean };
};
const D = data as unknown as Omit<typeof data, 'featured'> & { featured: Featured[] };
type Profile = {
  owner: string; name: string; role: string; tagline: string; headline?: string; availability?: string;
  links: { github: string; linkedin?: string; email?: string };
  highlights?: { title: string; text: string }[];
  skills?: { group: string; items: string[] }[];
  sections: { id: string; title: string }[];
};
const P = D.profile as unknown as Profile;

const DEMO_LABEL: Record<string, string> = {
  ansible: 'playbook run', terraform: 'plan & apply', tree: 'repo explorer', gpu: 'health check',
  zap: 'security scan', agent: 'incident walkthrough', app: 'live app',
};

function langBar(langs: [string, number][], cls = 'langbar') {
  const total = langs.reduce((s, [, v]) => s + v, 0) || 1;
  return `<div class="${cls}">${langs.map(([l, v]) => `<span style="flex:${v / total};background:${LANG_COLORS[l] || '#8b949e'}" title="${esc(l)} ${Math.round((v / total) * 100)}%"></span>`).join('')}</div>`;
}

function card(f: Featured) {
  const langs = Object.entries(f.languages || {}) as [string, number][];
  const hasDemo = f.demo !== 'none' && (f.demoData || f.demo === 'agent' || f.demo === 'app');
  const wide = hasDemo && f.demo !== 'app';
  return `
  <article class="card ${wide ? 'wide' : ''} ${['ansible', 'terraform'].includes(f.demo) && f.demoData ? 'stack' : ''} ${f.demo === 'app' ? 'app-card' : ''}" id="${esc(f.repo)}">
    <div class="info">
      <header>
        <h3>${f.url ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.repo)}</a>` : esc(f.repo)}</h3>
        ${f.private ? '<span class="badge priv" title="Private repo: summary only">private</span>' : ''}
        ${hasDemo ? `<span class="badge live">● ${esc(DEMO_LABEL[f.demo] || 'demo')}</span>` : ''}
      </header>
      <p class="blurb">${esc(f.blurb)}</p>
      <div class="tags">${f.tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>
      <div class="meta">
        ${f.language ? `<span><i class="dot" style="background:${LANG_COLORS[f.language] || '#8b949e'}"></i>${esc(f.language)}</span>` : ''}
        ${f.commitCount ? `<span>${f.commitCount} commits</span>` : ''}
        ${f.stars ? `<span>★ ${f.stars}</span>` : ''}
        <span title="${esc(f.pushedAt)}" data-ago="${esc(f.pushedAt)}">pushed ${ago(f.pushedAt)}</span>
      </div>
      ${langs.length > 1 ? langBar(langs) : ''}
      ${f.commits.length ? `<details class="commits"><summary>Recent commits</summary><ul>${f.commits.map((c) =>
        `<li><a href="${esc(c.url)}" target="_blank" rel="noopener"><code>${esc(c.sha)}</code></a> ${esc(c.message)} <span class="muted">${ago(c.date)}</span></li>`).join('')}</ul></details>` : ''}
    </div>
    ${hasDemo ? `<div class="demo" data-demo="${esc(f.demo)}" data-repo="${esc(f.repo)}"></div>` : ''}
  </article>`;
}

function render() {
  const sections = P.sections.map((s) => {
    const items = D.featured.filter((f) => f.section === s.id);
    if (!items.length) return '';
    return `<section id="s-${esc(s.id)}"><h2><span class="hash">#</span> ${esc(s.title)} <span class="count">${items.length}</span></h2>
      <div class="grid">${items.map(card).join('')}</div></section>`;
  }).join('');

  const L = P.links;
  const contactBtns = (primary: boolean) => [
    L.email ? `<a class="cta ${primary ? 'primary' : ''}" href="mailto:${esc(L.email)}">Email me</a>` : '',
    L.linkedin ? `<a class="cta" href="${esc(L.linkedin)}" target="_blank" rel="noopener">LinkedIn ↗</a>` : '',
    `<a class="cta" href="${esc(L.github)}" target="_blank" rel="noopener">GitHub ↗</a>`,
  ].join('');
  const demoCount = D.featured.filter((f) => f.demo !== 'none' && (f.demoData || f.demo === 'agent' || f.demo === 'app')).length;

  document.querySelector('#app')!.innerHTML = `
  <nav class="top">
    <a class="brand" href="#">&gt;_ ${esc(P.owner)}</a>
    <div class="links">${P.sections.map((s) => `<a href="#s-${esc(s.id)}">${esc(s.title.split(' ')[0])}</a>`).join('')}
      <a href="#all">All repos</a><a class="nav-cta" href="#contact">Contact</a></div>
  </nav>
  <header class="hero">
    <div>
      ${P.availability ? `<p class="avail"><span class="pulse"></span>${esc(P.availability)}</p>` : ''}
      <p class="kicker">${esc(P.role)}</p>
      <h1>${esc(P.name)}</h1>
      <p class="headline">${esc(P.headline || '')}</p>
      <p class="tagline">${esc(P.tagline)}</p>
      <div class="ctas"><a class="cta primary" href="#work">See the work ↓</a>${contactBtns(false)}</div>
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
  ${P.highlights?.length ? `<section class="pitch">
    <h2><span class="hash">#</span> What I bring</h2>
    <div class="highlights">${P.highlights.map((h) => `<div class="hl"><h3>${esc(h.title)}</h3><p>${esc(h.text)}</p></div>`).join('')}</div>
    ${P.skills?.length ? `<div class="skills">${P.skills.map((g) => `<div class="sk"><h4>${esc(g.group)}</h4><div class="tags">${g.items.map((i) => `<span>${esc(i)}</span>`).join('')}</div></div>`).join('')}</div>` : ''}
  </section>` : ''}
    <div id="work"></div>${sections}
    <section id="all"><h2><span class="hash">#</span> Everything else <span class="count">${D.others.length}</span></h2>
      <div class="others">${D.others.map((o) => `<a class="other" href="${esc(o.url)}" target="_blank" rel="noopener">
        <b>${esc(o.name)}</b><span>${esc(o.description || '')}</span>
        <small>${o.language ? `<i class="dot" style="background:${LANG_COLORS[o.language] || '#8b949e'}"></i>${esc(o.language)} · ` : ''}${ago(o.pushedAt)}</small></a>`).join('')}</div>
    </section>
    <section id="contact" class="contact">
      <h2><span class="hash">#</span> Let's talk</h2>
      <p>${esc(P.availability ? `${P.availability}.` : '')} If your team runs infrastructure that needs automating, securing or scaling, I'd like to hear about it.</p>
      <div class="ctas">${contactBtns(true)}</div>
    </section>
  </main>
  <footer>Built from GitHub data on ${new Date(D.generatedAt).toLocaleString()} · rebuilds whenever a featured repo is pushed ·
  private repos are shown as summaries only.</footer>`;

  for (const el of document.querySelectorAll<HTMLElement>('.demo')) {
    const f = D.featured.find((x) => x.repo === el.dataset.repo)!;
    const lazy = () => {
      switch (f.demo) {
        case 'ansible': return mountAnsible(el, f.demoData as AnsibleData, f.repo);
        case 'terraform': return mountTerraform(el, f.demoData as TerraformData, f.repo);
        case 'tree': return mountTree(el, f.demoData as TreeData, f.repo, f.url);
        case 'gpu': return mountGpu(el, f.demoData as GpuData);
        case 'zap': return mountZap(el, f.demoData as ZapData);
        case 'agent': return mountAgent(el);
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

render();
activity();
