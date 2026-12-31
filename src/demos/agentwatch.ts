import './agentwatch.css';
import { esc } from '../util';

/** The agentwatch GUI with made-up sessions, in a sandboxed frame. */
export function mountAgentwatch(root: HTMLElement, repo: string) {
  // Follow the site's theme rather than the visitor's system setting.
  const theme = getComputedStyle(document.documentElement).colorScheme.includes('dark') ? 'dark' : 'light';
  const src = (view: string) => `${import.meta.env.BASE_URL}demos/${repo}/index.html?theme=${theme}&view=${view}#${view}`;
  const views = [['how', 'How it works'], ['overview', 'The app']];
  root.innerHTML = `
    <div class="aw-tabs">${views.map(([id, label], i) => `<button class="btn" data-view="${id}" aria-pressed="${i === 0}">${label}</button>`).join('')}</div>
    <iframe class="aw-frame" sandbox="allow-scripts allow-popups" loading="lazy" title="${esc(repo)} demo" src="${src('how')}"></iframe>
    <p class="demo-note">The real interface with made-up sessions. Every finding comes from running them through the project's own rules.
      <a href="${import.meta.env.BASE_URL}agentwatch/">More about agentwatch</a></p>`;
  const frame = root.querySelector('iframe')!;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('.aw-tabs .btn')];
  for (const b of buttons) b.onclick = () => {
    for (const x of buttons) x.setAttribute('aria-pressed', String(x === b));
    frame.src = src(b.dataset.view!);
  };
}
