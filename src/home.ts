import './style.css';
import './home.css';
import { contactButtons, contactSection, D, type Featured, footer, hasDemo, nav, P, reveal, url } from './shared';
import { esc } from './util';
import { mountStory, neofetchStory, parallax } from './scrolly';

// Old links pointed at /#<repo> or /#s-<section> when the projects lived on the home page.
{
  const h = decodeURIComponent(location.hash.slice(1));
  if (h && (h === 'all' || h.startsWith('s-') || D.featured.some((f) => f.repo === h))) location.replace(url('projects', `#${h}`));
}

const live = D.featured.filter(hasDemo);
const pick = (names: string[]) => names.map((n) => D.featured.find((f) => f.repo === n)).filter(Boolean) as Featured[];
// A cross-section of the strongest work; falls back to whatever is featured first.
const selected = (() => {
  const s = pick(['k8s-recovery-lab', 'devops-agent-platform', 'low-battery', 'gpu-fleet-ansible', 'wazuh-cluster-ansible', 'edge-gateway-ansible']);
  return s.length >= 3 ? s : D.featured.slice(0, 6);
})();
const sectionTitle = (id: string) => P.sections.find((s) => s.id === id)?.title || '';
const firstSentence = (t: string) => t.split(/(?<=\.)\s/)[0];

document.querySelector('#app')!.innerHTML = `
  ${nav('home')}
  <main class="home-main">
    <section class="home-hero">
      <div class="home-intro" data-speed="0.22" data-fade>
        ${P.availability ? `<p class="avail"><span class="pulse"></span>${esc(P.availability)}</p>` : ''}
        <p class="kicker">${esc(P.role)}</p>
        <h1>${esc(P.name)}</h1>
        <p class="headline">${esc(P.headline || '')}</p>
        <p class="home-sub">Bare metal to Kubernetes, Ansible to Terraform, monitoring to security. Much of the work runs as live demos built from the repos themselves, so you can see it instead of just reading about it.</p>
        <div class="ctas"><a class="cta primary" href="${url('projects')}">View projects</a><a class="cta" href="${url('about')}">About me</a>${contactButtons(false, false)}</div>
      </div>
      <aside class="glance" aria-label="At a glance" data-speed="0.1" data-fade>
        <h2>At a glance</h2>
        <div class="glance-stats">
          <div><b>${D.featured.length}</b><span>featured projects</span></div>
          <div><b>${live.length}</b><span>live demos</span></div>
          <div><b>${D.stats.featuredCommits}</b><span>commits in featured repos</span></div>
          <div><b>${D.stats.totalRepos}</b><span>repositories</span></div>
        </div>
        <dl>
          <dt>Focus</dt><dd>GPU infrastructure, security automation, edge networking</dd>
          ${(P.skills || []).slice(0, 3).map((g) => `<dt>${esc(g.group)}</dt><dd>${esc(g.items.slice(0, 5).join(', '))}</dd>`).join('')}
        </dl>
      </aside>
    </section>

    ${neofetchStory()}

    ${P.highlights?.length ? `<section class="pitch">
      <h2>What I bring</h2>
      <div class="highlights">${P.highlights.map((h) => `<div class="hl"><h3>${esc(h.title)}</h3><p>${esc(h.text)}</p></div>`).join('')}</div>
    </section>` : ''}

    <section class="selected">
      <div class="sec-head"><h2>Selected work</h2><a href="${url('projects')}">All ${D.featured.length} projects →</a></div>
      <div class="work-grid">${selected.map((f) => `<a class="work" href="${f.demo === 'page' ? esc(f.site) : url('projects', `#${esc(f.repo)}`)}">
        <span class="work-sec">${esc(sectionTitle(f.section))}</span>
        <h3>${esc(f.repo)}</h3>
        <p>${esc(firstSentence(f.blurb))}</p>
        <div class="tags">${f.tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>
        <small>${hasDemo(f) ? `<i class="live-dot"></i>${f.demo === 'page' ? 'Website with replay' : 'Interactive demo'}` : 'Project summary'}</small>
      </a>`).join('')}</div>
    </section>

    ${P.skills?.length ? `<section class="home-skills">
      <h2>Skills</h2>
      <div class="skills">${P.skills.map((g) => `<div class="sk"><h4>${esc(g.group)}</h4><div class="tags">${g.items.map((i) => `<span>${esc(i)}</span>`).join('')}</div></div>`).join('')}</div>
    </section>` : ''}

    ${contactSection()}
  </main>
  ${footer()}`;

reveal('.hl, .work, .sk, .sec-head, .pitch > h2, .home-skills > h2');
mountStory();
parallax();
