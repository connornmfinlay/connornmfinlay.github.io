import data from './data/generated.json';
import { esc } from './util';

export type Featured = {
  repo: string; section: string; demo: string; private: boolean; blurb: string; tags: string[];
  language: string | null; pushedAt: string; url: string | null; stars: number | null;
  languages: Record<string, number> | null; commitCount: number | null;
  commits: { sha: string; message: string; date: string; url: string }[];
  demoData: any; web?: { newTab?: boolean }; play?: string; site?: string; poster?: string; board?: string;
};
export type Profile = {
  owner: string; name: string; role: string; tagline: string; headline?: string; availability?: string;
  links: { github: string; cv?: string; linkedin?: string; email?: string };
  highlights?: { title: string; text: string }[];
  skills?: { group: string; items: string[] }[];
  sections: { id: string; title: string }[];
};
export const D = data as unknown as Omit<typeof data, 'featured' | 'profile'> & { featured: Featured[]; profile: Profile };
export const P = D.profile;
export const BASE = import.meta.env.BASE_URL;
export const url = (page: '' | 'projects' | 'about', hash = '') => `${BASE}${page ? `${page}/` : ''}${hash}`;

export const hasDemo = (f: Featured) => f.demo !== 'none' && Boolean(f.demoData || f.demo === 'agent' || f.demo === 'app' || (f.demo === 'game' && f.play) || (f.demo === 'page' && f.site));

export function contactButtons(primary = false, github = true) {
  const L = P.links;
  return [
    L.email ? `<a class="cta ${primary ? 'primary' : ''}" href="mailto:${esc(L.email)}">Email me</a>` : '',
    L.cv ? `<a class="cta" href="${esc(L.cv)}">CV</a>` : '',
    L.linkedin ? `<a class="cta" href="${esc(L.linkedin)}" target="_blank" rel="noopener">LinkedIn ↗</a>` : '',
    github ? `<a class="cta" href="${esc(L.github)}" target="_blank" rel="noopener">GitHub ↗</a>` : '',
  ].join('');
}

export function nav(active: 'home' | 'projects' | 'about') {
  const item = (id: typeof active, label: string, href: string) =>
    `<a href="${href}" ${id === active ? 'class="on" aria-current="page"' : ''}>${label}</a>`;
  return `<nav class="top">
    <a class="brand" href="${url('')}">${esc(P.name)}<small>${esc(P.role)}</small></a>
    <div class="links">
      ${item('home', 'Home', url(''))}${item('projects', 'Projects', url('projects'))}${item('about', 'About', url('about'))}
      ${P.links.cv ? `<a href="${esc(P.links.cv)}">CV</a>` : ''}
      <a href="${esc(P.links.github)}" target="_blank" rel="noopener">GitHub ↗</a>
      <a class="nav-cta" href="${url('about', '#contact')}">Contact</a>
    </div>
  </nav>`;
}

export function contactSection() {
  return `<section id="contact" class="contact">
    <h2>Let's talk</h2>
    <p>${esc(P.availability ? `${P.availability}.` : '')} If your team runs infrastructure that needs automating, securing or scaling, I'd like to hear about it.</p>
    <div class="ctas">${contactButtons(true)}</div>
  </section>`;
}

export function footer() {
  return `<footer>
    <span>© ${new Date().getFullYear()} ${esc(P.name)}</span> ·
    <span>built from GitHub data on ${new Date(D.generatedAt).toLocaleDateString()}</span> ·
    <span>rebuilds when a featured repo is pushed</span> ·
    <span>private repos shown as summaries only</span>
  </footer>`;
}

/** Fades elements in as they scroll into view. */
export function reveal(selector: string) {
  const els = document.querySelectorAll<HTMLElement>(selector);
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('shown'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -40px 0px' });
  els.forEach((el) => {
    // Siblings cascade in one after another.
    const i = el.parentElement ? [...el.parentElement.children].indexOf(el) : 0;
    el.style.transitionDelay = `${Math.min(i, 6) * 90}ms`;
    el.classList.add('reveal'); io.observe(el);
  });
}
