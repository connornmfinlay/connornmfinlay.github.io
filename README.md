# portfolio

[![Deploy](https://github.com/connornmfinlay/connornmfinlay.github.io/actions/workflows/deploy.yml/badge.svg)](https://github.com/connornmfinlay/connornmfinlay.github.io/actions/workflows/deploy.yml) · [Visit the site](https://connornmfinlay.github.io/)

A portfolio site where each featured project is a live demo built from its GitHub repo.

## Pages

| Path | Source | What it is |
|---|---|---|
| `/` | `index.html`, `src/home.ts` | Landing page: pitch, at-a-glance stats, highlights, selected work, skills and contact |
| `/projects/` | `projects/index.html`, `src/projects.ts` | Every featured project with its demo, a filter (`/` focuses it, `?q=` pre-fills it) and the other public repos |
| `/about/` | `about/index.html`, `src/about.ts` | About page: what I do, how I work, education, skills, contact |
| `/agentwatch/` | `agentwatch/index.html`, `src/agentwatch.ts` | Product page for agentwatch, with a command checker and the live app |

Shared nav, footer and contact buttons live in `src/shared.ts`. Old `/#<repo>` links redirect to `/projects/#<repo>`.

| Demo | Repos | How it works |
|---|---|---|
| Playbook run | Ansible repos | Real plays, roles and task names parsed from the repo at build time, replayed as a simulated `ansible-playbook` run |
| Plan & apply | Terraform repos | Real `resource` blocks and attributes parsed from the `.tf` files, shown as a simulated `terraform plan` / `apply` |
| Live app | Expo apps | Built for the web with `expo export` and embedded in a phone frame |
| Incident walkthrough | devops-agent-platform | Illustrative alert → agent → PR → GitOps flow |
| agentwatch app | agentwatch | The repo's own static demo page (`docs/demo`), copied at build time and shown in a sandboxed frame |
| Repo explorer | other public repos | Live file tree, linked to GitHub |

The hero's activity feed is fetched in the browser from GitHub's public events API.

## Commands

```sh
npm install
npm run data       # fetch GitHub data -> src/data/generated.json   (uses `gh auth token` or GITHUB_TOKEN)
npm run apps       # build the Expo app demos -> public/demos/<repo>/
npm run dev        # local preview
npm run build      # static site -> dist/
```

`portfolio.config.json` controls which repos are featured, their blurbs, sections and demo types.

## Privacy rules (enforced in `scripts/build-data.mjs`)

- **Private repos** show only the blurb from the config plus language and last-push date. No commits,
  file names or code are included.
- **Private repos with `"showStructure": true`** (homelab) also publish playbook, role and task names,
  but only when sanitising rules for that repo are loaded. Otherwise they fall back to blurb only.
  - Rules live in **`sanitize.local.json`** (gitignored; in CI, the `SANITIZE_CONFIG` secret), because
    the rules themselves reveal what is being hidden. They support `replace` (regex → text),
    `hideRoles`, and a `denylist` per repo or global. The build **fails** if any denylisted term
    reaches the output.
  - Every string is also auto-scrubbed: IPs, emails, Jinja expressions, personal paths,
    `.local`/tailnet host names and port numbers.
  - `npm run data` writes **`review/<repo>.txt`**, listing every string that repo will publish. Read it
    before deploying.
- **Inventories, host_vars, group_vars, vars, secrets, keys, `*.tfvars`, `clouds.yaml` and `*openrc*`**
  are never fetched. IPv4 addresses are masked.
- **App builds** run from a throwaway copy with no `.env*` files, so no `EXPO_PUBLIC_*` values
  end up in the public bundle. The app repos and their `node_modules` are never modified.
- **Private app repos** (edc-visualisation) still ship their compiled JS bundle if built.
  Remove `"demo": "app"` from an entry to stop that.

## Deploying

1. Create the repo `connornmfinlay.github.io` and push this folder to it.
2. Add the secret `PORTFOLIO_TOKEN`: a fine-grained PAT with read-only *Contents* + *Metadata* on the featured repos.
3. Under Settings → Pages, set Source to **GitHub Actions**. `.github/workflows/deploy.yml` builds on push,
   nightly, and on `repository_dispatch`.
4. Optional, to rebuild on every push to a featured repo: copy `ci-templates/notify-portfolio.yml` into that repo
   and give it a `PORTFOLIO_DISPATCH_TOKEN` secret (a PAT with *Contents: write* on the portfolio repo only).

## Related projects

- [cv](https://github.com/connornmfinlay/cv): my CV, built and deployed the same way
- [agentwatch](https://github.com/connornmfinlay/agentwatch): monitoring and guardrails for AI coding agents
