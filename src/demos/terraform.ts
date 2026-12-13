import { esc, Term, type Line } from '../util';
import { CodeView, drawDag, GraphView } from './graph';

type Res = { type: string; name: string; file: string; line?: number; forEach: boolean; count: boolean; attrs: string[]; deps?: string[]; src?: string };
export type TerraformData = { type: 'terraform'; files: string[]; resources: Res[]; variables: string[]; providers: string[] };

const NODES = ['node-01', 'node-02', 'node-03'];
const short = (t: string) => t.replace(/^maas_/, '').replace(/^network_interface_/, 'nic_');

export function mountTerraform(root: HTMLElement, data: TerraformData, repo: string) {
  const id = (r: Res) => `${r.type}.${r.name}`;
  const byId = new Map(data.resources.map((r) => [id(r), r]));
  const dag = drawDag(data.resources.map((r) => ({
    id: id(r), label: `${short(r.type)}.${r.name}`, deps: r.deps || [],
    sub: r.forEach ? `for_each × ${NODES.length}` : r.count ? 'count × 2' : r.file,
  })));
  const order = [...data.resources].sort((a, b) => dag.level.get(id(a))! - dag.level.get(id(b))!);
  const addrs = (r: Res) => r.forEach ? NODES.map((n) => `${id(r)}["${n}"]`) : r.count ? [0, 1].map((i) => `${id(r)}[${i}]`) : [id(r)];
  const total = data.resources.reduce((s, r) => s + addrs(r).length, 0);

  root.innerHTML = `
    <div class="demo-bar">
      <button class="btn plan">▶ terraform plan</button>
      <button class="btn apply" disabled>terraform apply</button>
      <span class="muted small">${data.resources.length} resources · ${total} instances · ${data.files.length} files · provider ${esc(data.providers.join(', ') || 'maas')}</span>
    </div>
    <div class="env">
      <div class="env-head"><span class="env-title">dependency graph <span class="muted">· ${dag.levels} levels, applied left to right</span></span>
        <span class="legend-states"><i class="lg plan"></i>planned <i class="lg run"></i>creating <i class="lg ok"></i>created</span></div>
      <div class="graph"></div>
    </div>
    <div class="exec-split">
      <div class="code" aria-label="Source of the current resource"></div>
      <div class="term" aria-live="polite"><div class="ln dim">$ cd ${esc(repo)} &amp;&amp; terraform init</div><div class="ln dim"># press plan</div></div>
    </div>
    <p class="demo-note">Simulated plan and apply. The resource blocks, their dependencies and source come from the <code>.tf</code> files in
    <code>${esc(repo)}</code>. Machine names are placeholders and no <code>tfvars</code> are read.</p>`;
  const graphEl = root.querySelector<HTMLElement>('.graph')!;
  graphEl.innerHTML = dag.svg;
  const graph = new GraphView(graphEl);
  const code = new CodeView(root.querySelector('.code')!);
  const term = new Term(root.querySelector('.term')!);
  const plan = root.querySelector<HTMLButtonElement>('.plan')!;
  const apply = root.querySelector<HTMLButtonElement>('.apply')!;
  const showRes = (r: Res, caption: string, hot?: RegExp) =>
    code.show(`${r.file}${r.line ? `:${r.line}` : ''}`, r.src || `resource "${r.type}" "${r.name}" { … }`, 'hcl', { startLine: r.line, caption, hot });
  if (order[0]) showRes(order[0], 'click a node to view its source');

  graphEl.addEventListener('click', (e) => {
    const g = (e.target as Element).closest<SVGGElement>('.gn');
    const r = g && byId.get(g.dataset.id!);
    if (r) showRes(r, r.deps?.length ? `depends on ${r.deps.length}` : 'no dependencies');
  });

  plan.onclick = async () => {
    plan.disabled = apply.disabled = true;
    const L: Line[] = [
      () => graph.reset(),
      { html: '<span class="dim">$</span> terraform plan -var-file=terraform.tfvars -var-file=secrets.tfvars', delay: 300 },
      { html: `<span class="dim">Refreshing state... (${data.variables.length} input variables)</span>`, delay: 500 },
      '',
      'Terraform used the selected providers to generate the following execution plan.',
      { html: 'Resource actions are indicated with the following symbols:\n  <span class="ok">+</span> create' },
      '',
    ];
    for (const r of order) {
      L.push(() => { showRes(r, 'planning', /^\s*resource\s/); graph.set(id(r), 'run'); });
      for (const a of addrs(r)) {
        L.push({ html: `  <span class="b"># ${esc(a)}</span> will be created`, delay: 70 });
        L.push({ html: `  <span class="ok">+</span> resource "${esc(r.type)}" "${esc(r.name)}" {` });
        for (const at of r.attrs) L.push({ html: `      <span class="ok">+</span> ${esc(at.padEnd(18))} = <span class="dim">(known after apply)</span>`, delay: 15 });
        L.push('    }', '');
      }
      L.push(() => graph.set(id(r), 'plan'));
    }
    L.push({ html: `<span class="b">Plan:</span> <span class="ok">${total} to add</span>, 0 to change, 0 to destroy.`, delay: 100 });
    await term.stream(L, 25);
    plan.disabled = false; apply.disabled = false;
  };

  apply.onclick = async () => {
    plan.disabled = apply.disabled = true;
    const L: Line[] = [{ html: '<span class="dim">$</span> terraform apply -auto-approve', delay: 300 }, ''];
    let t = 0;
    // Terraform walks the graph: everything in one level runs in parallel once its dependencies exist.
    for (let lvl = 0; lvl < dag.levels; lvl++) {
      const rs = order.filter((r) => dag.level.get(id(r)) === lvl);
      if (!rs.length) continue;
      L.push(() => {
        rs.forEach((r) => { graph.set(id(r), 'run'); graph.edges([id(r)], true); });
        showRes(rs[0], `level ${lvl + 1}/${dag.levels}${rs.length > 1 ? ` · ${rs.length} resources in parallel` : ''}`, /^\s*resource\s/);
      });
      for (const r of rs) for (const a of addrs(r)) L.push({ html: `<span class="b">${esc(a)}</span>: Creating...`, delay: 50 });
      let max = 0;
      for (const r of rs) {
        const slow = /machine|instance/.test(r.type);
        const dur = slow ? 120 + Math.round(Math.random() * 200) : 2 + Math.round(Math.random() * 6);
        max = Math.max(max, dur);
        if (slow) for (let s = 10; s < 40; s += 10) L.push({ html: `<span class="b">${esc(addrs(r)[0])}</span>: Still creating... [${s}s elapsed]`, delay: 220 });
        for (const a of addrs(r)) L.push({ html: `<span class="b">${esc(a)}</span>: <span class="ok">Creation complete after ${dur}s</span>`, delay: 50 });
        L.push(() => { graph.set(id(r), 'ok'); graph.edges([id(r)], false); graph.edges([id(r)], true, 'done'); });
      }
      t += max;
    }
    L.push('', { html: `<span class="ok b">Apply complete! Resources: ${total} added, 0 changed, 0 destroyed.</span>` },
      { html: `<span class="dim"># deploy + commissioning ≈ ${Math.round(t / 60)} min of bare-metal time, condensed</span>` });
    await term.stream(L, 40);
    plan.disabled = false;
  };
}
