import { esc, rng, Term, type Line } from '../util';
import { CodeView, drawGraph, GraphView, type GNode } from './graph';

type Task = { name: string; src?: string; module: string; conditional: boolean; loop: boolean; notify: boolean };
type Play = { name: string; hosts: string; become: boolean; roles: string[]; pre_tasks: Task[]; tasks: Task[]; post_tasks: Task[]; src?: string };
type Inv = { name: string; file: string; groups: Record<string, { hosts: string[]; children: string[] }> };
export type AnsibleData = {
  type: 'ansible'; playbooks: { file: string; plays: Play[] }[]; roles: Record<string, Task[]>;
  roleFiles?: Record<string, string>; inventories?: Inv[]; roleCount: number; playbookCount: number;
};

const CHANGEY = /^(ansible\.builtin\.)?(template|copy|apt|dnf|yum|package|lineinfile|blockinfile|file|service|systemd|user|group|git|get_url|unarchive|pip|command|shell|mount|sysctl|ufw|firewalld|authorized_key|community\.|openstack\.|hpe\.|containers\.)/;
const SHOWN = 5;      // hosts drawn (and shown in output) per group
const MAX_GROUPS = 6;

type Target = { id: string; group: string; hosts: string[]; total: number; placeholder: boolean };

function terms(spec: string) {
  return spec.replace(/\{\{[^}]*default\(['"]?([\w-]+)['"]?\)[^}]*\}\}/g, '$1').replace(/\{\{.*?\}\}/g, 'all')
    .split(/[,:]+/).map((g) => g.trim().replace(/^[!&]/, '')).filter(Boolean);
}

function allHosts(inv: Inv, g: string, seen = new Set<string>()): string[] {
  if (seen.has(g) || !inv.groups[g]) return [];
  seen.add(g);
  const grp = inv.groups[g];
  return [...new Set([...grp.hosts, ...grp.children.flatMap((c) => allHosts(inv, c, seen))])];
}

function topGroups(inv: Inv) {
  const kids = new Set(Object.values(inv.groups).flatMap((g) => g.children));
  const tops = Object.keys(inv.groups).filter((g) => !kids.has(g) && g !== 'ungrouped');
  // An "all" wrapper is not interesting: show its children instead.
  return tops.length === 1 && inv.groups[tops[0]].children.length ? inv.groups[tops[0]].children : tops;
}

function targetsFor(play: Play, inv: Inv | null, seed: () => number): Target[] {
  const out: Target[] = [];
  for (const t of terms(play.hosts)) {
    if (t === 'localhost' || t === '127.0.0.1') { out.push({ id: 'g:localhost', group: 'localhost', hosts: ['localhost'], total: 1, placeholder: false }); continue; }
    const groups = inv && t === 'all' ? topGroups(inv) : [t];
    for (const g of groups) {
      if (inv?.groups[g]) {
        const hs = allHosts(inv, g);
        out.push({ id: `g:${g}`, group: g, hosts: hs.slice(0, SHOWN), total: hs.length, placeholder: false });
      } else if (inv && Object.values(inv.groups).some((x) => x.hosts.includes(g))) {
        out.push({ id: `g:${g}`, group: g, hosts: [g], total: 1, placeholder: false });
      } else {
        const base = g === 'all' ? 'node' : g.replace(/[^\w-]/g, '') || 'node';
        const n = 2 + Math.floor(seed() * 2);
        out.push({ id: `g:${g}`, group: g, hosts: Array.from({ length: n }, (_, i) => `${base}-0${i + 1}`), total: n, placeholder: true });
      }
    }
  }
  return out.filter((t, i, a) => a.findIndex((x) => x.id === t.id) === i).slice(0, MAX_GROUPS);
}

function taskCount(p: { plays: Play[] }, roles: Record<string, Task[]>) {
  return p.plays.reduce((s, pl) => s + pl.pre_tasks.length + pl.tasks.length + pl.post_tasks.length
    + pl.roles.reduce((r, n) => r + (roles[n]?.length || 0), 0), 0);
}

/** The inventory whose groups match most of the playbook's targets. */
function bestInventory(book: { plays: Play[] }, invs: Inv[]) {
  let best = -1, score = 0;
  invs.forEach((inv, i) => {
    const s = book.plays.flatMap((p) => terms(p.hosts)).reduce((n, t) => n
      + (inv.groups[t] || Object.values(inv.groups).some((g) => g.hosts.includes(t)) ? 1 : t === 'all' ? 0.5 : 0), 0);
    if (s > score) { score = s; best = i; }
  });
  return best;
}

export function mountAnsible(root: HTMLElement, data: AnsibleData, repo: string) {
  const books = [...data.playbooks].sort((a, b) => taskCount(b, data.roles) - taskCount(a, data.roles))
    .filter((b) => taskCount(b, data.roles) > 0);
  if (!books.length) { root.innerHTML = '<p class="muted">No playbooks found.</p>'; return; }
  const invs = data.inventories || [];

  root.innerHTML = `
    <div class="demo-bar">
      <label class="sel">playbook
        <select class="pb">${books.map((b, i) => `<option value="${i}">${esc(b.file)} (${taskCount(b, data.roles)} tasks)</option>`).join('')}</select>
      </label>
      <label class="sel">-i
        <select class="inv"><option value="-1">placeholder hosts</option>${invs.map((v, i) => `<option value="${i}">${esc(v.name)}</option>`).join('')}</select>
      </label>
      <label class="chk"><input type="checkbox" checked /> --check --diff</label>
      <button class="btn run">▶ Run</button>
    </div>
    <div class="env">
      <div class="env-head"><span class="env-title"></span><span class="legend-states">
        <i class="lg run"></i>running <i class="lg ok"></i>ok <i class="lg chg"></i>changed <i class="lg skip"></i>skipped</span></div>
      <div class="graph"></div>
      <div class="env-groups"></div>
    </div>
    <div class="exec-split">
      <div class="code" aria-label="Source of the running task"></div>
      <div class="term" tabindex="0" aria-live="polite"></div>
    </div>
    <p class="demo-note">Simulated run. The plays, roles, task source and inventory groups come from <code>${esc(repo)}</code> at build time.
    Only group and host names are read from inventories; variables are never read, and secret-looking values in task source are redacted.
    Output shows up to ${SHOWN} hosts per group.</p>`;
  const pbSel = root.querySelector<HTMLSelectElement>('.pb')!;
  const invSel = root.querySelector<HTMLSelectElement>('.inv')!;
  const chk = root.querySelector<HTMLInputElement>('input[type=checkbox]')!;
  const btn = root.querySelector<HTMLButtonElement>('.run')!;
  const term = new Term(root.querySelector('.term')!);
  const graphEl = root.querySelector<HTMLElement>('.graph')!;
  const graph = new GraphView(graphEl);
  const code = new CodeView(root.querySelector('.code')!);

  let plan: { play: Play; targets: Target[] }[] = [];

  const render = () => {
    const b = books[+pbSel.value];
    const inv = +invSel.value >= 0 ? invs[+invSel.value] : null;
    const seed = rng(b.file);
    plan = b.plays.map((play) => ({ play, targets: targetsFor(play, inv, seed) }));
    const groups = new Map<string, Target & { roles: Set<string> }>();
    for (const { play, targets } of plan) for (const t of targets) {
      const g = groups.get(t.id) ?? { ...t, roles: new Set<string>() };
      play.roles.forEach((r) => g.roles.add(r.split('/').pop()!));
      groups.set(t.id, g);
    }
    const nodes: GNode[] = [{ id: 'ctl', label: 'ansible', sub: inv ? `-i ${inv.name}` : 'control node', col: 0, kind: 'ctl' }];
    for (const g of groups.values()) {
      const roles = [...g.roles];
      nodes.push({ id: g.id, label: g.group, col: 1, kind: 'grp',
        sub: `${g.total} host${g.total === 1 ? '' : 's'}${roles.length ? ` · ${roles.slice(0, 3).join(', ')}${roles.length > 3 ? '…' : ''}` : ''}` });
      for (const h of g.hosts) {
        const existing = nodes.find((x) => x.id === `h:${h}`);
        if (existing) existing.parent!.push(g.id);
        else nodes.push({ id: `h:${h}`, label: h, col: 2, kind: 'host', parent: [g.id] });
      }
      if (g.total > g.hosts.length) nodes.push({ id: `more:${g.id}`, label: `+${g.total - g.hosts.length} more`, col: 2, kind: 'more', parent: [g.id] });
    }
    graphEl.innerHTML = drawGraph(nodes);
    const title = root.querySelector('.env-title')!;
    const envGroups = root.querySelector('.env-groups')!;
    if (inv) {
      const hostCount = new Set(Object.values(inv.groups).flatMap((g) => g.hosts)).size;
      title.innerHTML = `environment <b>${esc(inv.name)}</b> <span class="muted">· ${Object.keys(inv.groups).length} groups · ${hostCount} hosts · ${esc(inv.file)}</span>`;
      const used = new Set([...groups.values()].map((g) => g.group));
      envGroups.innerHTML = Object.keys(inv.groups).filter((g) => g !== 'ungrouped')
        .map((g) => `<span class="chip${used.has(g) ? ' on' : ''}" title="${allHosts(inv, g).length} hosts">${esc(g)}</span>`).join('');
    } else {
      title.innerHTML = `environment <b>placeholder</b> <span class="muted">· ${invs.length ? 'pick an inventory to see the real groups' : 'no inventory in this repo'}</span>`;
      envGroups.innerHTML = '';
    }
  };

  const preview = () => {
    term.cancel();
    render();
    const b = books[+pbSel.value];
    const inv = +invSel.value >= 0 ? invs[+invSel.value] : null;
    code.show(b.file, b.plays.map((p) => p.src || `- hosts: ${p.hosts}`).join('\n\n'), 'yaml', { caption: `${b.plays.length} play(s)` });
    term.el.innerHTML = `<div class="ln dim">$ ansible-playbook ${inv ? `-i ${esc(inv.file)} ` : ''}${esc(b.file)}${chk.checked ? ' --check --diff' : ''}</div>
      <div class="ln dim"># press Run</div>`;
  };
  pbSel.onchange = () => {
    const best = bestInventory(books[+pbSel.value], invs);
    invSel.value = String(best);
    preview();
  };
  invSel.onchange = preview; chk.onchange = preview;
  invSel.value = String(bestInventory(books[0], invs));
  preview();

  btn.onclick = async () => {
    preview();
    const b = books[+pbSel.value];
    const inv = +invSel.value >= 0 ? invs[+invSel.value] : null;
    const check = chk.checked;
    const r = rng(b.file + check);
    const recap: Record<string, { ok: number; changed: number; skipped: number }> = {};
    const L: Line[] = [];
    const head = (kind: string, title: string) => {
      const t = title ? `${kind} [${title}] ` : `${kind} `;
      L.push({ html: `<span class="b">${esc(t)}</span><span class="dim">${'*'.repeat(Math.max(3, 64 - t.length))}</span>`, delay: 90 });
    };
    L.push(() => graph.reset());
    L.push({ html: `<span class="dim">$</span> ansible-playbook ${inv ? `-i ${esc(inv.file)} ` : ''}${esc(b.file)}${check ? ' --check --diff' : ''}`, delay: 400 });
    let handlers = 0;
    const total = b.plays.reduce((s, p) => s + p.pre_tasks.length + p.tasks.length + p.post_tasks.length + p.roles.reduce((x, n) => x + (data.roles[n]?.length || 0), 0), 0);
    let n = 0;
    for (const { play, targets } of plan) {
      const hosts = [...new Set(targets.flatMap((t) => t.hosts))];
      const gids = targets.map((t) => t.id);
      hosts.forEach((h) => (recap[h] ??= { ok: 0, changed: 0, skipped: 0 }));
      const setHosts = (s: string) => () => hosts.forEach((h) => graph.set(`h:${h}`, s));
      L.push(() => {
        graph.set('ctl', 'active');
        gids.forEach((g) => graph.set(g, 'active'));
        graph.edges(gids, true);
        targets.forEach((t) => graph.edgesFrom(t.id, true));
        code.show(b.file, play.src || `- hosts: ${play.hosts}`, 'yaml', { hot: /^\s*-?\s*hosts:/, caption: 'play' });
      });
      L.push('');
      head('PLAY', play.name);
      L.push('');
      L.push(setHosts('run'));
      head('TASK', 'Gathering Facts');
      for (const h of hosts) { L.push(() => graph.set(`h:${h}`, 'ok')); L.push({ html: `<span class="ok">ok: [${esc(h)}]</span>`, delay: 120 }); recap[h].ok++; }
      const seq: [string, Task][] = [
        ...play.pre_tasks.map((t) => ['', t] as [string, Task]),
        ...play.roles.flatMap((role) => (data.roles[role] || []).map((t) => [role, t] as [string, Task])),
        ...play.tasks.map((t) => ['', t] as [string, Task]),
        ...play.post_tasks.map((t) => ['', t] as [string, Task]),
      ];
      for (const [role, t] of seq) {
        n++;
        const file = role ? (data.roleFiles?.[role] || `roles/${role}/tasks/main.yml`) : b.file;
        const mod = t.module.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const step = n;
        L.push(() => code.show(file, t.src || `- name: ${t.name}`, 'yaml', { hot: mod ? new RegExp(`^\\s*${mod}:`) : undefined, caption: `task ${step}/${total}` }));
        L.push(setHosts('run'));
        L.push('');
        head('TASK', role ? `${role.split('/').pop()} : ${t.name}` : t.name);
        for (const h of hosts) {
          if (t.conditional && r() < 0.45) {
            L.push(() => graph.set(`h:${h}`, 'skip'));
            L.push({ html: `<span class="skip">skipping: [${esc(h)}]</span>`, delay: 30 }); recap[h].skipped++; continue;
          }
          const changed = CHANGEY.test(t.module) && r() < 0.4;
          const cls = changed ? 'chg' : 'ok';
          const word = changed ? 'changed' : 'ok';
          L.push(() => graph.set(`h:${h}`, cls));
          if (t.loop) {
            for (let i = 1; i <= 2; i++) L.push({ html: `<span class="${cls}">${word}: [${esc(h)}] =&gt; (item=${i})</span>`, delay: 30 });
          } else L.push({ html: `<span class="${cls}">${word}: [${esc(h)}]</span>`, delay: 45 });
          recap[h][changed ? 'changed' : 'ok']++;
          if (changed && t.notify) handlers++;
        }
      }
      if (handlers) {
        L.push(setHosts('run'));
        L.push('');
        head('RUNNING HANDLER', 'restart services');
        for (const h of hosts) { L.push(() => graph.set(`h:${h}`, 'chg')); L.push({ html: `<span class="chg">changed: [${esc(h)}]</span>` }); recap[h].changed++; }
        handlers = 0;
      }
      L.push(() => {
        gids.forEach((g) => graph.set(g, 'done'));
        graph.edges(gids, false); targets.forEach((t) => graph.edgesFrom(t.id, false));
        graph.edges(gids, true, 'done'); targets.forEach((t) => graph.edgesFrom(t.id, true, 'done'));
      });
    }
    L.push('');
    head('PLAY RECAP', '');
    for (const [h, c] of Object.entries(recap)) {
      L.push(() => graph.set(`h:${h}`, c.changed ? 'chg' : 'ok'));
      L.push({ html: `<span class="${c.changed ? 'chg' : 'ok'}">${esc(h.padEnd(22))}</span>: <span class="ok">ok=${c.ok}</span>  <span class="chg">changed=${c.changed}</span>  unreachable=0  failed=0  <span class="skip">skipped=${c.skipped}</span>  rescued=0  ignored=0`, delay: 80 });
    }
    L.push(() => graph.set('ctl', 'done'));
    btn.disabled = true; btn.textContent = '… running';
    await term.stream(L, 35);
    btn.disabled = false; btn.textContent = '↻ Run again';
  };
}
