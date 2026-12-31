#!/usr/bin/env node
// Fetches repo data from GitHub and writes src/data/generated.json for the site.
//
// Privacy rules (enforced here, not in the browser):
//   - Private repos: only the blurb from portfolio.config.json plus language and last-push date.
//     No commits, no file names, no code, no URL. Set "showStructure": true on a private entry
//     to allow its playbook/role/task names into the demo.
//   - Ansible demos read playbooks and roles/*/tasks only. Inventories, host_vars, group_vars,
//     secrets and vars files are never requested. IPv4 addresses are masked in anything kept.
//   - Only public, non-fork, non-archived repos appear in the "all repos" list.
//
// Token: GITHUB_TOKEN env var, else `gh auth token`.
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(readFileSync(join(ROOT, 'portfolio.config.json'), 'utf8'));
const OWNER = config.owner;
const TOKEN = process.env.GITHUB_TOKEN || execSync('gh auth token').toString().trim();

// Sanitising rules for private repos live OUTSIDE the public config, because the rules themselves
// reveal what is being hidden. Locally: sanitize.local.json (gitignored). In CI: the SANITIZE_CONFIG
// secret holding the same JSON. Shape:
//   { "denylist": ["term", ...],                       // build fails if any appears anywhere in the output
//     "repos": { "<repo>": { "hideRoles": ["role"], "replace": [["regex", "replacement"], ...] } } }
const SANITIZE = (() => {
  const raw = process.env.SANITIZE_CONFIG
    || (existsSync(join(ROOT, 'sanitize.local.json')) ? readFileSync(join(ROOT, 'sanitize.local.json'), 'utf8') : '');
  try { return raw ? JSON.parse(raw) : null; } catch (e) { throw new Error(`sanitize config is not valid JSON: ${e.message}`); }
})();

const EXCLUDE_FROM_LIST = new Set(['connornmfinlay', 'connornmfinlay.github.io']);
const NEVER_READ = /(^|\/)(inventor(y|ies)|host_vars|group_vars|vars|keys?|secrets?[^/]*|\.env[^/]*|[^/]*openrc[^/]*|clouds\.ya?ml|[^/]*\.tfvars|[^/]*\.(pem|key|crt|p12))(\/|$)/i;

async function gh(path, { raw = false } = {}) {
  const res = await fetch(`https://api.github.com/${path}`, {
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: raw ? 'application/vnd.github.raw' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  if (!res.ok) throw new Error(`${res.status} ${path}`);
  return raw ? res.text() : res.json();
}
const tryGh = (p, o) => gh(p, o).catch(() => null);
const maskIps = (s) => String(s).replace(/\b\d{1,3}(\.\d{1,3}){3}(\/\d+)?\b/g, 'x.x.x.x');

// Vendor and public-service domains that say nothing about where the code was used.
const PUBLIC_DOMAIN = /(^|\.)(example\.(org|com)|nvidia\.com|github\.com|githubusercontent\.com|gitlab\.com|kubernetes\.io|k8s\.io|docker\.(io|com)|quay\.io|ghcr\.io|ubuntu\.com|canonical\.com|maas\.io|redhat\.com|fedoraproject\.org|centos\.org|debian\.org|wazuh\.com|elastic\.co|opensearch\.org|letsencrypt\.org|python\.org|pypi\.org|openstack\.org|hashicorp\.com|terraform\.io|grafana\.com|checkmk\.com|haproxy\.(org|com)|clamav\.net|freeipa\.org|ceph\.(io|com)|hpe\.com|dmtf\.org|owasp\.org|zaproxy\.org|golang\.org|go\.dev|npmjs\.(com|org)|cloudflare\.com|google\.com|microsoft\.com|apache\.org|nginx\.(org|com)|podman\.io|ansible\.com)$/i;
/** Automatic scrub for every string taken from a private repo. */
function autoScrub(str) {
  return maskIps(str)
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '<email>')                       // email addresses
    .replace(/\{\{[\s\S]*?\}\}/g, '{{ … }}').replace(/\{%[\s\S]*?%\}/g, '{% … %}')                                      // Jinja expressions
    .replace(/(^|[\s"'(=])\/(home|mnt|srv|opt|media|data|root|Users)\/[^\s"')]*/g, '$1<path>') // paths
    .replace(/\b[a-z0-9-]+\.(ts\.net|local|lan|home|internal|duckdns\.org)\b/gi, '<host>')     // LAN/tailnet names
    .replace(/:\d{2,5}\b/g, ':<port>')
    .replace(/\b(https?:\/\/)?([a-z0-9-]+\.)+(com|org|net|io|uk|edu|gov|eu|dev|info|biz|me|co)\b(\/[^\s"')]*)?/gi,
      (m) => (PUBLIC_DOMAIN.test(m.replace(/^https?:\/\//, '').split('/')[0]) ? m : 'example.org'));                     // domains and URLs
}

/** Applies autoScrub plus the repo's private rules to every string (and object key) in a value. */
function sanitizeDeep(value, rules) {
  const fix = (str) => {
    let out = autoScrub(str);
    for (const [re, rep] of rules.replace || []) out = out.replace(new RegExp(re, 'gi'), rep);
    return out;
  };
  const walk = (v) => {
    if (typeof v === 'string') return fix(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [fix(k), walk(x)]));
    return v;
  };
  return walk(value);
}

function hideAnsibleRoles(demo, hide) {
  if (!hide?.length || demo?.type !== 'ansible') return demo;
  const hidden = (r) => hide.includes(r) || hide.includes(r.split('/').pop());
  for (const r of Object.keys(demo.roles)) if (hidden(r)) delete demo.roles[r];
  for (const pb of demo.playbooks) for (const p of pb.plays) p.roles = p.roles.filter((r) => !hidden(r));
  demo.roleCount = Object.keys(demo.roles).length;
  return demo;
}

async function fileText(repo, path) {
  if (NEVER_READ.test(path)) return null;
  return tryGh(`repos/${OWNER}/${repo}/contents/${encodeURIComponent(path).replace(/%2F/g, '/')}`, { raw: true });
}

async function commitCount(repo, branch) {
  const res = await fetch(`https://api.github.com/repos/${OWNER}/${repo}/commits?sha=${branch}&per_page=1`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  });
  const link = res.headers.get('link') || '';
  const m = link.match(/[?&]page=(\d+)>; rel="last"/);
  return m ? Number(m[1]) : (await res.json()).length;
}

// ---------- demo extractors ----------

// Values of keys like these are replaced before a task's source is published, even from a public repo.
const SECRET_KEY = /pass(word|wd)?|secret|token|api_?key|private_?key|vault|credential|otp|totp|auth_?key/i;
function redact(v, key = '') {
  if (typeof v === 'string') {
    if (SECRET_KEY.test(key) && !/^\{\{.*\}\}$/.test(v.trim())) return '<redacted>';
    if (/\$ANSIBLE_VAULT|-----BEGIN [A-Z ]*PRIVATE KEY/.test(v)) return '<redacted>';
    return maskIps(v);
  }
  if (Array.isArray(v)) return v.map((x) => redact(x, key));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, redact(x, k)]));
  return v;
}

/** The task as YAML, as it appears in the repo (re-serialised), capped for the code panel. */
function taskSrc(t) {
  const { block, rescue, always, ...rest } = t;
  let text;
  try { text = yaml.dump([redact(rest)], { lineWidth: 96, noRefs: true }); } catch { return ''; }
  const lines = text.trimEnd().split('\n');
  return (lines.length > 18 ? [...lines.slice(0, 17), '  # …'] : lines).join('\n');
}

const INVENTORY_PATH = /(^|\/)(inventor(y|ies)(\/[^/]+)*\/[^/]+|inventory[^/]*|hosts(\.ya?ml|\.ini)?)$/i;
/** Group/host names only. Variables (ansible_host, IPs, users, keys) are never kept. */
function parseInventory(text) {
  const groups = {};
  const g = (n) => (groups[n] ??= { hosts: [], children: [] });
  const expand = (h) => {
    const m = h.match(/^(.*?)\[(\d+):(\d+)\](.*)$/);
    if (!m) return [h];
    const [, pre, a, b, post] = m;
    const out = [];
    for (let i = +a; i <= +b && out.length < 64; i++) out.push(...expand(pre + String(i).padStart(a.length, '0') + post));
    return out;
  };
  let doc = null;
  try { doc = yaml.load(text); } catch {}
  if (doc && typeof doc === 'object' && !Array.isArray(doc)) {
    const walk = (name, node) => {
      const grp = g(name);
      for (const h of Object.keys(node?.hosts || {})) grp.hosts.push(...expand(h));
      for (const [c, cn] of Object.entries(node?.children || {})) { if (!grp.children.includes(c)) grp.children.push(c); walk(c, cn); }
    };
    for (const [name, node] of Object.entries(doc)) if (node && typeof node === 'object') walk(name, node);
  } else if (!Array.isArray(doc)) {
    let cur = 'ungrouped', mode = 'hosts';
    for (const raw of text.split('\n')) {
      const line = raw.replace(/[#;].*$/, '').trim();
      if (!line) continue;
      const sec = line.match(/^\[([^\]:]+)(?::(\w+))?\]$/);
      if (sec) { cur = sec[1]; mode = sec[2] || 'hosts'; if (mode !== 'vars') g(cur); continue; }
      if (mode === 'vars') continue;
      const name = line.split(/\s+/)[0];
      if (mode === 'children') { if (!g(cur).children.includes(name)) g(cur).children.push(name); g(name); }
      else g(cur).hosts.push(...expand(name));
    }
  }
  if (!Object.keys(groups).length) return null;
  for (const [n, grp] of Object.entries(groups)) {
    let i = 0;
    grp.hosts = [...new Set(grp.hosts.map((h) => (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) ? `${n}-${++i}` : h)))].slice(0, 80);
  }
  if (groups.all && !groups.all.hosts.length && groups.all.children.length) {
    // "all" only wraps the real groups; keep it as the root.
  }
  return groups;
}

async function inventoryText(repo, path) {
  if (/(^|\/)(host_vars|group_vars|vars|secrets?|vault)[^/]*(\/|$)|\.env|\.(pem|key|crt|p12)$/i.test(path)) return null;
  return tryGh(`repos/${OWNER}/${repo}/contents/${encodeURIComponent(path).replace(/%2F/g, '/')}`, { raw: true });
}

function taskNames(tasks, depth = 0) {
  const out = [];
  for (const t of Array.isArray(tasks) ? tasks : []) {
    if (!t || typeof t !== 'object') continue;
    if (t.block) { out.push(...taskNames(t.block, depth)); continue; }
    const mod = Object.keys(t).find((k) => !['name', 'when', 'tags', 'become', 'register', 'loop', 'with_items',
      'notify', 'vars', 'changed_when', 'failed_when', 'ignore_errors', 'delegate_to', 'run_once', 'until',
      'retries', 'delay', 'environment', 'no_log', 'loop_control', 'check_mode', 'args', 'listen'].includes(k));
    const name = t.name || (mod ? `${mod}` : 'task');
    out.push({
      name: maskIps(name),
      src: taskSrc(t),
      module: mod || '',
      conditional: Boolean(t.when),
      loop: Boolean(t.loop || t.with_items),
      notify: Boolean(t.notify),
    });
  }
  return out;
}

async function ansibleDemo(repo, tree) {
  const paths = tree.map((t) => t.path);
  const roleTaskFiles = paths.filter((p) => /(^|\/)roles\/[^/]+\/tasks\/main\.ya?ml$/.test(p));
  const roleIndex = Object.fromEntries(roleTaskFiles.map((p) => [p.match(/roles\/([^/]+)\/tasks/)[1], p]));
  const nestedRoleSets = paths.filter((p) => /roles\/[^/]+\/[^/]+\/tasks\/main\.ya?ml$/.test(p));
  for (const p of nestedRoleSets) roleIndex[p.split('/').slice(-3, -2)[0]] ??= p;

  const candidates = paths.filter((p) => /\.ya?ml$/.test(p) && !NEVER_READ.test(p)
    && !/(^|\/)(roles|\.github|molecule|meta|defaults|handlers|templates|files|tests?)\//.test(p)
    && !/(requirements|galaxy|\.ansible-lint|\.yamllint|docker-compose|compose)\.ya?ml$/.test(p))
    .sort((a, b) => (/playbook/.test(b) - /playbook/.test(a)) || a.split('/').length - b.split('/').length);

  const playbooks = [];
  const roles = {};
  const roleFiles = {};
  for (const p of candidates) {
    if (playbooks.length >= 8) break;
    const text = await fileText(repo, p);
    if (!text) continue;
    let doc;
    try { doc = yaml.load(text); } catch { continue; }
    if (!Array.isArray(doc) || !doc.some((x) => x && (x.hosts || x.import_playbook))) continue;
    const plays = [];
    for (const play of doc) {
      if (!play || !play.hosts) continue;
      const roleNames = (play.roles || []).map((r) => (typeof r === 'string' ? r : r.role || r.name)).filter(Boolean);
      plays.push({
        name: maskIps(play.name || `Play on ${play.hosts}`),
        hosts: maskIps(Array.isArray(play.hosts) ? play.hosts.join(',') : play.hosts),
        become: Boolean(play.become),
        roles: roleNames.map(String),
        pre_tasks: taskNames(play.pre_tasks),
        tasks: taskNames(play.tasks),
        post_tasks: taskNames(play.post_tasks),
        src: (() => {
          const { tasks, pre_tasks, post_tasks, handlers, vars, vars_files, ...head } = play;
          try { return yaml.dump([redact(head)], { lineWidth: 96 }).trimEnd(); } catch { return ''; }
        })(),
      });
      for (const r of roleNames) roles[r] ??= null;
    }
    if (plays.length) playbooks.push({ file: p, plays });
  }
  // Resolve role tasks (one level of include_tasks/import_tasks within the role).
  for (const name of Object.keys(roles)) {
    const short = name.split('/').pop().split('.').pop();
    const p = roleIndex[name] || roleIndex[short];
    if (!p) { roles[name] = []; continue; }
    const text = await fileText(repo, p);
    let tasks = [];
    try { tasks = taskNames(yaml.load(text)); } catch {}
    roles[name] = tasks.slice(0, 25);
    roleFiles[name] = p;
  }
  // Inventories: group and host names only, to draw the environment graph.
  const inventories = [];
  for (const p of paths.filter((x) => INVENTORY_PATH.test(x) && !/\/(group|host)_vars\//.test(x)
    && !/\.(md|j2|cfg|sh|py|txt)$/.test(x)).slice(0, 12)) {
    if (!tree.find((t) => t.path === p && t.type === 'blob')) continue;
    const text = await inventoryText(repo, p);
    const groups = text && parseInventory(text);
    if (!groups) continue;
    const parts = p.split('/');
    const name = parts.length > 2 && /^inventor/i.test(parts[parts.length - 3]) ? parts[parts.length - 2]
      : parts.length > 1 && /^inventor/i.test(parts[parts.length - 2]) ? parts[parts.length - 1].replace(/\.\w+$/, '')
      : p.replace(/\.\w+$/, '');
    inventories.push({ name, file: p, groups });
  }
  return {
    type: 'ansible',
    playbooks,
    roles,
    roleFiles,
    inventories,
    roleCount: new Set(Object.keys(roleIndex)).size,
    playbookCount: candidates.length,
  };
}

async function terraformDemo(repo, tree) {
  const tfFiles = tree.filter((t) => /\.tf$/.test(t.path)).map((t) => t.path);
  const resources = [];
  const variables = [];
  const providers = new Set();
  for (const p of tfFiles) {
    const text = (await fileText(repo, p)) || '';
    for (const m of text.matchAll(/^\s*resource\s+"([^"]+)"\s+"([^"]+)"\s*\{([\s\S]*?)^\}/gm)) {
      const body = m[3];
      const attrs = [...body.matchAll(/^\s{2}([a-z_]+)\s*=/gm)].map((a) => a[1]).filter((a, i, s) => s.indexOf(a) === i);
      const src = maskIps(m[0].replace(/^\s*\n/, '')).split('\n');
      resources.push({
        type: m[1], name: m[2], file: p,
        line: text.slice(0, m.index).split('\n').length + (m[0].match(/^\s*\n/) ? 1 : 0),
        forEach: /for_each\s*=/.test(body), count: /\bcount\s*=/.test(body),
        attrs: attrs.slice(0, 8),
        refs: [...new Set([...body.matchAll(/\b([a-z][a-z0-9]*_[a-z0-9_]+)\.([a-z_][\w-]*)/g)].map((x) => `${x[1]}.${x[2]}`))],
        src: (src.length > 26 ? [...src.slice(0, 25), '  # …'] : src).join('\n'),
      });
    }
    for (const m of text.matchAll(/^\s*variable\s+"([^"]+)"/gm)) variables.push(m[1]);
    for (const m of text.matchAll(/source\s*=\s*"([^"]+)"/g)) providers.add(m[1]);
  }
  const ids = new Set(resources.map((r) => `${r.type}.${r.name}`));
  for (const r of resources) { r.deps = r.refs.filter((x) => ids.has(x) && x !== `${r.type}.${r.name}`); delete r.refs; }
  return { type: 'terraform', files: tfFiles, resources, variables, providers: [...providers] };
}

function treeDemo(tree) {
  const keep = tree.filter((t) => !NEVER_READ.test(t.path) && !/(^|\/)(node_modules|\.git|__pycache__|outputs?)\//.test(t.path)
    && t.path.split('/').length <= 3 && !/\.(fwpkg|deb|zip|iso|png|jpe?g|DS_Store)$/i.test(t.path));
  return { type: 'tree', entries: keep.slice(0, 250).map((t) => ({ path: t.path, dir: t.type === 'tree' })) };
}

async function gpuDemo(repo) {
  const text = (await fileText(repo, 'gpu-healthcheck.sh')) || '';
  const addrs = [...new Set([...text.matchAll(/\b([0-9a-f]{2,4}:)?[0-9a-f]{2}:[0-9a-f]{2}\.[0-7]\b/gi)].map((m) => m[0]))];
  return { type: 'gpu', addresses: addrs.slice(0, 32) };
}

async function zapDemo(repo) {
  const text = (await fileText(repo, 'zap_scan.sh')) || '';
  const flags = [...new Set([...text.matchAll(/\s(-(?:cmd|quickurl|quickout|quickprogress|config|addoninstall|addonupdate|daemon|port|host)\b)/g)].map((m) => m[1]))];
  return { type: 'zap', flags };
}

/** The repo ships its own static demo page (made-up data). Copy it next to the app demos. */
async function agentwatchDemo(repo) {
  const page = await fileText(repo, 'docs/demo/index.html');
  if (!page) return null;
  mkdirSync(join(ROOT, 'public/demos', repo), { recursive: true });
  writeFileSync(join(ROOT, 'public/demos', repo, 'index.html'), page);
  return { type: 'agentwatch' };
}

/** Lists every string a private repo's demo will publish, for a human to read before deploying. */
function writeReview(repo, demo) {
  const strings = new Set();
  const walk = (v) => {
    if (typeof v === 'string') strings.add(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { strings.add(k); walk(x); }
  };
  walk(demo);
  mkdirSync(join(ROOT, 'review'), { recursive: true });
  const schema = new Set(['ansible', 'tree', 'terraform', 'type', 'playbooks', 'plays', 'roles', 'tasks', 'pre_tasks', 'post_tasks',
    'name', 'hosts', 'become', 'module', 'conditional', 'loop', 'notify', 'file', 'roleCount', 'playbookCount',
    'src', 'roleFiles', 'inventories', 'groups', 'children', 'deps', 'line', 'attrs']);
  const lines = [...strings].filter((x) => x && !schema.has(x)).sort();
  writeFileSync(join(ROOT, 'review', `${repo}.txt`),
    `# Every string the ${repo} demo will publish (${lines.length}). Generated ${new Date().toISOString()}\n${lines.join('\n')}\n`);
  console.log(`  review/${repo}.txt: ${lines.length} published strings`);
}

// ---------- main ----------

const allRepos = [];
for (let page = 1; ; page++) {
  const batch = await gh(`user/repos?affiliation=owner&per_page=100&page=${page}`);
  allRepos.push(...batch);
  if (batch.length < 100) break;
}
const byName = Object.fromEntries(allRepos.map((r) => [r.name, r]));

const featured = [];
for (const entry of config.featured) {
  const r = byName[entry.repo];
  if (!r) { console.warn(`! ${entry.repo} not found, skipping`); continue; }
  const isPrivate = r.private;
  if (isPrivate && !entry.private) console.warn(`! ${entry.repo} is private on GitHub but not marked private in config; treating as private`);
  // Config-only fields never reach the published JSON.
  const { showStructure, ignoreLanguages, ...publicEntry } = entry;
  const out = {
    ...publicEntry,
    private: isPrivate,
    language: (entry.ignoreLanguages || []).includes(r.language) ? null : r.language,
    pushedAt: r.pushed_at,
    url: isPrivate ? null : r.html_url,
    stars: isPrivate ? null : r.stargazers_count,
    forks: isPrivate ? null : r.forks_count,
    languages: null, commits: [], commitCount: null, demoData: null,
  };
  if (!isPrivate) {
    // ignoreLanguages: drop vendored code (git submodules) that would skew the language stats.
    out.languages = Object.fromEntries(Object.entries((await tryGh(`repos/${OWNER}/${r.name}/languages`)) || {})
      .filter(([l]) => !(entry.ignoreLanguages || []).includes(l)));
    out.language ??= Object.entries(out.languages).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    out.commits = ((await tryGh(`repos/${OWNER}/${r.name}/commits?per_page=5`)) || []).map((c) => ({
      sha: c.sha.slice(0, 7), message: maskIps(c.commit.message.split('\n')[0]).slice(0, 120),
      date: c.commit.author?.date, url: c.html_url,
    }));
    out.commitCount = await commitCount(r.name, r.default_branch).catch(() => null);
  }
  // Private repos only expose structure when opted in AND sanitising rules are loaded (fail closed).
  const repoRules = SANITIZE?.repos?.[entry.repo];
  if (isPrivate && entry.showStructure && !repoRules) {
    console.warn(`! ${entry.repo}: showStructure is set but no sanitize rules are loaded; showing blurb only`);
  }
  const mayReadStructure = !isPrivate || (entry.showStructure === true && Boolean(repoRules));
  if (mayReadStructure && ['ansible', 'terraform', 'tree', 'gpu', 'zap', 'agentwatch'].includes(entry.demo)) {
    const tree = ((await tryGh(`repos/${OWNER}/${r.name}/git/trees/${r.default_branch}?recursive=1`))?.tree) || [];
    if (entry.demo === 'ansible') out.demoData = await ansibleDemo(r.name, tree);
    if (entry.demo === 'terraform') out.demoData = await terraformDemo(r.name, tree);
    if (entry.demo === 'tree') out.demoData = treeDemo(tree);
    if (entry.demo === 'gpu') out.demoData = await gpuDemo(r.name);
    if (entry.demo === 'zap') out.demoData = await zapDemo(r.name);
    if (entry.demo === 'agentwatch' && !isPrivate) out.demoData = await agentwatchDemo(r.name);
    if (isPrivate && out.demoData?.inventories) {
      // Private repos: keep the group shape, but not real host names.
      for (const inv of out.demoData.inventories) for (const [gname, grp] of Object.entries(inv.groups)) grp.hosts = grp.hosts.map((_, i) => `${gname}-${String(i + 1).padStart(2, '0')}`);
    }
    if (isPrivate && out.demoData) {
      out.demoData = sanitizeDeep(hideAnsibleRoles(out.demoData, repoRules.hideRoles), repoRules);
      writeReview(entry.repo, out.demoData);
    }
  }
  console.log(`✓ ${entry.repo}${isPrivate ? (out.demoData ? ' (private: sanitised structure)' : ' (private: blurb only)') : ''}${out.demoData ? ` [${entry.demo}]` : ''}`);
  featured.push(out);
}

const featuredNames = new Set(config.featured.map((f) => f.repo));
const others = allRepos
  .filter((r) => !r.private && !r.fork && !r.archived && !featuredNames.has(r.name) && !EXCLUDE_FROM_LIST.has(r.name))
  .map((r) => ({ name: r.name, description: r.description, language: r.language, pushedAt: r.pushed_at, url: r.html_url, stars: r.stargazers_count }))
  .sort((a, b) => b.pushedAt.localeCompare(a.pushedAt));

const publicRepos = allRepos.filter((r) => !r.private);
const langTotals = {};
for (const f of featured) for (const [k, v] of Object.entries(f.languages || {})) langTotals[k] = (langTotals[k] || 0) + v;

const data = {
  generatedAt: new Date().toISOString(),
  profile: { ...config, featured: undefined },
  stats: {
    publicRepos: publicRepos.length,
    totalRepos: allRepos.length,
    featuredCommits: featured.reduce((s, f) => s + (f.commitCount || 0), 0),
    languages: Object.entries(langTotals).sort((a, b) => b[1] - a[1]).slice(0, 8),
  },
  featured,
  others,
};
// Denylist: fail the build if any private term appears anywhere in the published data.
// Terms are never printed, only their position in the list.
const json = JSON.stringify(data, null, 1);
// Global terms are checked against everything; a repo's own terms only against that repo's entry.
const has = (hay, t) => t && hay.toLowerCase().includes(String(t).toLowerCase());
const hits = [];
(SANITIZE?.denylist || []).forEach((t, i) => { if (has(json, t)) hits.push(`global denylist entry #${i} appears in: ${
  featured.filter((f) => has(JSON.stringify(f), t)).map((f) => f.repo).join(', ') || 'site-wide data'}`); });
for (const [repo, rules] of Object.entries(SANITIZE?.repos || {})) {
  const f = featured.find((x) => x.repo === repo);
  (rules.denylist || []).forEach((t, i) => { if (f && has(JSON.stringify(f), t)) hits.push(`${repo} denylist entry #${i} appears in ${repo}`); });
}
if (hits.length) {
  for (const h of hits) console.error(`✗ ${h}`);
  if (process.env.DUMP_ON_FAIL) writeFileSync(process.env.DUMP_ON_FAIL, json); // local debugging only
  console.error('Refusing to write generated data. Add a replace rule or hide the role, then rerun.');
  process.exit(1);
}
if (!SANITIZE) console.warn('! no sanitize config loaded: private repos are blurb-only and the denylist check was skipped');
mkdirSync(join(ROOT, 'src/data'), { recursive: true });
writeFileSync(join(ROOT, 'src/data/generated.json'), json);
console.log(`wrote src/data/generated.json (${featured.length} featured, ${others.length} other public repos)`);
