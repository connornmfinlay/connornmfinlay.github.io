import './style.css';
import './about.css';
import { contactButtons, contactSection, D, footer, hasDemo, nav, P, reveal, url } from './shared';
import { esc } from './util';

const live = D.featured.filter(hasDemo).length;
const p = (repo: string, text: string) => `<a href="${url('projects', `#${repo}`)}">${esc(text)}</a>`;
const first = P.name.split(' ')[0];

const PRINCIPLES: [string, string, string][] = [
  ['idempotent', 'Rerunnable by default', 'Run it twice and nothing breaks. My homelab rebuilds from one bootstrap command, and every playbook is safe to run again.'],
  ['verify', 'Check it afterwards', 'A deploy is not done until something proves it worked: post-deploy validation, SIEM health checks, and a timer that walks every GPU on the PCIe bus.'],
  ['secrets', 'Secrets never ship', 'API keys stay behind a proxy, not in the app. This site scrubs private repos at build time and refuses to publish if anything sensitive slips through.'],
  ['lab', 'Break it locally first', 'Docker Compose replicas of real topologies and self-hosted security labs, so the first failure happens on my laptop and not in production.'],
];

document.querySelector('#app')!.innerHTML = `
  ${nav('about')}
  <main class="about">
    <header class="about-hero">
      <p class="kicker k-cat">${esc(P.role)}</p>
      <h1>Hi, I'm ${esc(first)}.</h1>
      <p class="headline">${esc(P.headline || '')}</p>
      ${P.availability ? `<p class="avail"><span class="pulse"></span>${esc(P.availability)}</p>` : ''}
      <div class="ctas">${contactButtons(true)}<a class="cta" href="${url('projects')}">See the projects →</a></div>
    </header>

    <div class="about-grid">
      <article class="prose">
        <h2><span class="hash">#</span> What I do</h2>
        <p>I'm an infrastructure and DevOps engineer. Most of my work is automating the layer everything else runs on:
          ${p('gpu-fleet-ansible', 'GPU node fleets')} behind a Kubernetes GPU service,
          ${p('maas-terraform-gpu', 'bare metal provisioned with MAAS and Terraform')},
          ${p('packer-golden-images', 'golden images')} for OpenStack and MAAS, and
          ${p('lxd-zfs-hosts-ansible', 'LXD and ZFS hosts')} on local and iSCSI SAN storage.</p>
        <p>Security is part of the build, not a later phase. The same automation that stands up a host enrols it in
          ${p('wazuh-cluster-ansible', 'a Wazuh SIEM cluster')} with CIS benchmark policies and in CheckMK monitoring. I've built
          ${p('edge-gateway-ansible', 'edge stacks')} with 2FA SSH gateways, HAProxy and keepalived, FreeIPA and ClamAV, plus
          ${p('zap-scan-wrapper', 'automated OWASP ZAP scans')} and ${p('htb-alt', 'a self-hosted pentest range')}.</p>
        <p>I also ship products. There are four Expo apps on this site, including
          ${p('moving-to-israel', 'a planner with an AI assistant')} behind a Cloudflare Worker so the key never ships, and
          ${p('judaism-ai-videos', 'a Python pipeline')} that renders narrated videos with AI illustrations.
          On the platform side I'm building ${p('devops-agent-platform', 'an LLM ops agent')} that triages alerts and proposes the fix as a pull request.</p>

        <h2><span class="hash">#</span> How I work</h2>
        <div class="principles">${PRINCIPLES.map(([id, t, d]) => `<div class="pr"><code>--${id}</code><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join('')}</div>

        <h2><span class="hash">#</span> Education</h2>
        <div class="edu">
          <h3>Undergraduate degree in cyber security</h3>
          <p>My dissertation was ${p('performance-review-ai', 'red-teaming large language models')} with garak and scoring the results across controlled experiment clusters.</p>
        </div>

        <h2><span class="hash">#</span> Off the clock</h2>
        <ul class="offclock">
          <li><b>Homelab</b>: a Fedora server on Podman that ${p('homelab', 'deploys itself from one command')}: media, music streaming, photo backup and a git mirror of every repo.</li>
          <li><b>Raspberry Pi cluster</b>: ${p('rpi-cluster', 'patched and managed with Ansible')}, like everything else.</li>
          <li><b>Learning</b>: Rust, Go and Zig exercises, and a Neovim config I keep tuning.</li>
        </ul>
      </article>

      <aside class="side">
        <div class="card-term">
          <div class="term-title"><span class="tdots"><i></i><i></i><i></i></span><span>whoami</span><span></span></div>
          <dl>
            <dt>name</dt><dd>${esc(P.name)}</dd>
            <dt>role</dt><dd>${esc(P.role)}</dd>
            <dt>status</dt><dd class="ok">${esc(P.availability || 'busy building')}</dd>
            <dt>repos</dt><dd>${D.stats.totalRepos}</dd>
            <dt>featured</dt><dd>${D.featured.length} projects · ${live} live demos</dd>
            <dt>commits</dt><dd>${D.stats.featuredCommits} in featured repos</dd>
            <dt>editor</dt><dd>neovim</dd>
          </dl>
        </div>
        ${(P.skills || []).map((g) => `<div class="sk"><h4>${esc(g.group)}</h4><div class="tags">${g.items.map((i) => `<a href="${url('projects', `?q=${encodeURIComponent(i)}#work`)}">${esc(i)}</a>`).join('')}</div></div>`).join('')}
      </aside>
    </div>

    ${P.highlights?.length ? `<section class="pitch">
      <h2><span class="hash">#</span> What I bring</h2>
      <div class="highlights">${P.highlights.map((h) => `<div class="hl"><h3>${esc(h.title)}</h3><p>${esc(h.text)}</p></div>`).join('')}</div>
    </section>` : ''}

    ${contactSection()}
  </main>
  ${footer()}`;

reveal('.pr, .hl, .edu, .card-term, .sk');
