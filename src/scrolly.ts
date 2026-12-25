import { D, hasDemo, P } from './shared';
import { esc } from './util';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t: number) => 1 - Math.pow(1 - t, 3);

/* ANSI Shadow style "CF" monogram, drawn by hand. */
const C = [' ██████╗', '██╔════╝', '██║     ', '██║     ', '╚██████╗', ' ╚═════╝'];
const F = ['███████╗', '██╔════╝', '█████╗  ', '██╔══╝  ', '██║     ', '╚═╝     '];

const CAPTIONS: [string, string][] = [
  ['One engineer, the whole stack.', 'From bare metal and GPU nodes up to the apps people actually use.'],
  ['Automation first.', 'Ansible, Terraform and Packer: every environment rebuildable, every run repeatable.'],
  ['Secure and observable by default.', 'Hosts ship with SIEM and monitoring agents from the first run, not as an afterthought.'],
];

/** A pinned, scroll-driven "neofetch" section: the terminal settles in, the command types, then lines reveal. */
export function neofetchStory(): string {
  const skills = P.skills || [];
  const g = (prefix: string) => skills.find((s) => s.group.toLowerCase().startsWith(prefix))?.items || [];
  const live = D.featured.filter(hasDemo).length;
  const info: [string, string][] = ([
    ['Role', P.role],
    ['Status', P.availability || ''],
    ['Automation', g('automation').join(' · ')],
    ['Platforms', g('platforms').join(' · ')],
    ['Security', g('observability').join(' · ')],
    ['Languages', g('languages').join(' · ')],
    ['Homelab', 'Fedora + Podman, Raspberry Pi cluster'],
    ['Editor', 'Neovim'],
    ['Repos', `${D.stats.totalRepos} (${D.featured.length} featured, ${live} live demos)`],
    ['Commits', `${D.stats.featuredCommits} in featured repos`],
  ] as [string, string][]).filter(([, v]) => v);
  const swatches = ['#ff7b72', '#e3b341', '#7ee787', '#79c0ff', '#d2a8ff', '#56d4dd', '#e6edf3'];
  return `
  <section class="story" id="story" aria-label="Profile summary">
    <div class="story-pin">
      <div class="story-captions">
        <div class="caps">${CAPTIONS.map(([h, p], i) => `<div class="cap" data-i="${i}"><h2>${esc(h)}</h2><p>${esc(p)}</p></div>`).join('')}</div>
        <div class="story-progress" aria-hidden="true">${CAPTIONS.map(() => '<i></i>').join('')}</div>
      </div>
      <div class="story-stage">
        <div class="nf-win">
          <div class="nf-title"><span class="nf-dots"><i></i><i></i><i></i></span><span>${esc(P.owner)}@portfolio: ~</span><span></span></div>
          <div class="nf-body">
            <div class="nf-cmd"><span class="p-user">${esc(P.owner)}</span><span class="dim">@</span><span class="p-host">portfolio</span><span class="dim">:~$</span> <span class="typed" data-text="neofetch"></span><span class="nf-caret"></span></div>
            <div class="nf-out">
              <pre class="nf-logo">${esc(C.map((r, i) => `${r} ${F[i]}`).join('\n'))}</pre>
              <div class="nf-info">
                <div class="nf-ln nf-head"><span class="p-user">${esc(P.owner)}</span>@<span class="p-host">portfolio</span></div>
                <div class="nf-ln nf-rule"></div>
                ${info.map(([k, v]) => `<div class="nf-ln"><b>${esc(k)}</b><span class="dim">:</span> ${esc(v)}</div>`).join('')}
                <div class="nf-ln nf-sw">${swatches.map((c) => `<span style="background:${c}"></span>`).join('')}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>`;
}

export function mountStory() {
  const story = document.querySelector<HTMLElement>('#story');
  if (!story) return;
  const win = story.querySelector<HTMLElement>('.nf-win')!;
  const typed = story.querySelector<HTMLElement>('.typed')!;
  const logo = story.querySelector<HTMLElement>('.nf-logo')!;
  const lines = [...story.querySelectorAll<HTMLElement>('.nf-ln')];
  const caps = [...story.querySelectorAll<HTMLElement>('.cap')];
  const dots = [...story.querySelectorAll<HTMLElement>('.story-progress i')];
  const text = typed.dataset.text!;

  if (reduced()) {
    story.classList.add('static');
    typed.textContent = text;
    lines.forEach((l) => l.classList.add('on'));
    caps.forEach((c) => c.classList.add('on'));
    return;
  }

  let ticking = false;
  const update = () => {
    ticking = false;
    const r = story.getBoundingClientRect();
    const total = r.height - innerHeight;
    const p = clamp(-r.top / (total || 1));

    // 1. the window rises and settles flat
    const e = ease(clamp(p / 0.2));
    win.style.transform = `perspective(1400px) translateY(${(1 - e) * 120}px) rotateX(${(1 - e) * 28}deg) scale(${0.82 + 0.18 * e})`;
    win.style.opacity = String(0.15 + 0.85 * e);
    story.style.setProperty('--glow', String(e));

    // 2. the command types itself
    const t = clamp((p - 0.16) / 0.12);
    typed.textContent = text.slice(0, Math.round(t * text.length));
    story.classList.toggle('ran', t >= 1);

    // 3. output: logo, then each info line in turn
    const o = clamp((p - 0.3) / 0.08);
    logo.style.opacity = String(o);
    logo.style.transform = `translateX(${(1 - ease(o)) * -24}px) scale(${0.92 + 0.08 * ease(o)})`;
    lines.forEach((l, i) => l.classList.toggle('on', p > 0.32 + (i / lines.length) * 0.46));

    // captions crossfade across the whole pin
    const ci = Math.min(CAPTIONS.length - 1, Math.floor(p * CAPTIONS.length * 0.999));
    caps.forEach((c, i) => c.classList.toggle('on', i === ci));
    dots.forEach((d, i) => d.classList.toggle('on', i <= ci));
  };
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  update();
}

/** Elements with data-speed drift at a different rate from the page; data-fade fades them out as they leave. */
export function parallax() {
  if (reduced()) return;
  const els = [...document.querySelectorAll<HTMLElement>('[data-speed]')];
  if (!els.length) return;
  let ticking = false;
  const update = () => {
    ticking = false;
    const y = scrollY;
    for (const el of els) {
      const s = Number(el.dataset.speed);
      if (y > innerHeight * 1.5) continue;
      el.style.transform = `translate3d(0, ${y * s}px, 0)`;
      if (el.dataset.fade !== undefined) el.style.opacity = String(clamp(1 - y / (innerHeight * 0.75)));
    }
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  update();
}
