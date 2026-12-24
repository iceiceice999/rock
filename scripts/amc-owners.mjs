// Read-only AMC routing. Git paths and the existing map define the inventory.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classify, loadDefinition, root, trackedFiles } from './map.mjs';
import { definitions, renderAgent } from './amc-agent.mjs';
import { safeOutput } from './amc-backward-plan.mjs';

const read = (path) => readFileSync(join(root, path), 'utf8');
const protectedProduct =
  /(?:^|[./_-])(?:pro|princeton|private[-_]?pixel|matou|robo[-_]?data[-_]?bank)(?:[./_-]|$)/i;
const sharedFiles = new Set([
  'README.md',
  'CHANGELOG.md',
  'AGENTS.md',
  'CLAUDE.md',
  'project.md',
  'package.json',
  'package-lock.json',
  'codex/tasks/00-index.md',
  'docs/structure/07-decisions-from-minutes.md',
  'data/mission-control.json',
  'data/project-status.json',
  'data/amc/mission-control.json',
  'data/amc/project-status.json',
  'data/amc/agent-definitions.json',
  'data/amc/company-roles.json',
  'data/amc/project-bots.json',
  'data/company-role-map.json',
  'data/spec-timeline.json',
  'data/repo-areas.json',
  'data/repository-map.json',
  'data/product-baseline.json',
  'data/design-document-index.json',
  'data/development-source-handoff.json',
  'data/development-unit-progress.json',
  'data/development-portfolio.json',
  'data/development-model-routing.json',
]);
const commonSchema =
  /(?:^|\/)(?:(?:drizzle(?:-main)?|migrations|db)\/|schema\.(?:sql|ts)$)/;
function isShared(path) {
  return (
    sharedFiles.has(path) ||
    commonSchema.test(path) ||
    /^(?:\.github|contracts|shared|components\/ui|data\/development-lanes)\//.test(
      path,
    )
  );
}

export function entryPoint(path) {
  const app = path.match(/^app\/(.*?)(page|route)\.(?:[jt]sx?|mdx)$/);
  if (app && (!app[1] || app[1].endsWith('/'))) {
    const segments = app[1]
      .split('/')
      .filter((part) => part && !/^\(.+\)$/.test(part));
    return { kind: app[2], route: '/' + segments.join('/') };
  }
  const site = path.match(
    /^sites\/([^/]+)\/src\/pages\/(.+)\.(?:astro|mdx?|html)$/,
  );
  if (site) {
    const suffix = site[2].replace(/(^|\/)index$/, '');
    return { kind: 'astro', route: site[1] + ':/' + suffix };
  }
  if (
    /^(?:public|public-release|services|sites|systems|toolkits|scripts\/templates)\/.*\.html$/.test(
      path,
    )
  ) {
    return {
      kind: 'html',
      route: path.startsWith('public/') ? path.slice(6) : '',
    };
  }
  return { kind: 'file', route: '' };
}

// Cross-cutting boundaries take precedence over the map's topic, then its area.
function specialist(path, area, topic, entry) {
  if (
    /(?:^|[./_-])(?:billing|payments?|stripe|subscription|cost-calculator)(?:[./_-]|$)/.test(
      path,
    )
  )
    return 'DEV15';
  if (/(?:^|[./_-])(?:wallet|settlement)(?:[./_-]|$)/.test(path))
    return 'DEV16';
  if (
    /^app\/(?:noah\/(?:\(public\)\/)?review\/(?:akira|fund|teikibin)|api\/noah\/shared-compute\/plan\/webhook)\//.test(
      path,
    )
  )
    return 'DEV16';
  if (/^app\/(?:zema\/amc|amc)\//.test(path)) return 'DEV03';
  if (path.startsWith('app/(noah-embed)/noah/shared-compute/')) return 'DEV04';
  if (/^app\/(?:sky|noah)\/esim\//.test(path)) return 'DEV14';
  if (path.startsWith('app/os/eve/')) return 'DEV06';
  if (path.startsWith('app/os/sky/')) return 'DEV05';
  if (commonSchema.test(path)) return 'DEV09';
  if (/^app\/(?:noah\/models|api\/(?:llm|noah\/models))\//.test(path))
    return 'DEV07';
  if (/^(?:design\/|components\/ui\/)|\.module\.css$/.test(path))
    return 'DEV02';
  if (
    /^(?:app\/api\/account\/|lib\/(?:request-auth|owner-|account-))/.test(path)
  )
    return 'DEV09';
  if (
    /^(?:package(?:-lock)?\.json|\.github\/|.*\/package-lock\.json$)/.test(path)
  )
    return 'DEV12';
  if (area.id === 'noah' && entry.kind === 'route' && !topic?.ownerRole)
    return 'DEV09';
  if (area.id === 'noah' && entry.kind === 'page' && topic?.id === 'launch')
    return 'DEV08';
  return topic?.ownerRole ?? area.ownerRole;
}

function assignmentMode(path, category) {
  if (
    category === 'out-of-scope' ||
    (protectedProduct.test(path) && !path.includes('dji-mini-4-pro'))
  )
    return 'excluded';
  if (path === 'CHANGELOG.md') return 'shared';
  if (category === 'history' || category === 'saved-originals')
    return 'preserve';
  if (category === 'big-data') return 'source-only';
  try {
    safeOutput(path);
  } catch {
    return 'protected';
  }
  return isShared(path) ? 'shared' : 'assigned';
}

function loadRoles() {
  const company = JSON.parse(read('data/company-role-map.json')).engineering
    .roles;
  const catalog = JSON.parse(read('data/amc/company-roles.json')).roles;
  const roles = new Map();
  for (const role of company) {
    if (
      roles.has(role.id) ||
      catalog.filter((r) => r.id === role.id && r.name === role.name).length !==
        1
    )
      throw new Error('AMC と会社の役割表が不一致: ' + role.id);
    roles.set(role.id, role);
  }
  return roles;
}

export function inventory(
  files = trackedFiles(),
  map = loadDefinition(),
  roles = loadRoles(),
) {
  const verified = new Set();
  function agent(id) {
    const role = roles.get(id);
    if (!role || !/^rock-[a-z-]+$/.test(role.name))
      throw new Error('未定義の担当: ' + id);
    if (!verified.has(id)) {
      const source = read('.codex/agents/' + role.name + '.toml');
      if (!source.split('\n').includes('name = "' + role.name + '"'))
        throw new Error('Agent 設定が不一致: ' + role.name);
      verified.add(id);
    }
    return role.name;
  }
  for (const area of map.areas) {
    agent(area.ownerRole);
    for (const topic of area.topics ?? [])
      if (topic.ownerRole !== undefined) agent(topic.ownerRole);
  }
  const paths = new Map();
  const routes = new Map();
  const areas = new Map(map.areas.map((area) => [area.id, area]));
  const withoutSkip = { ...map, skip: [] };
  for (const path of files) {
    if (paths.has(path)) throw new Error('重複パス: ' + path);
    const category = classify(path, map);
    const mode = assignmentMode(path, category.id);
    const entry = entryPoint(path);
    let group = category;
    if (path === 'CHANGELOG.md' || path === 'package-lock.json')
      group = { id: 'ops' };
    else if (category.id === 'big-data') group = classify(path, withoutSkip);
    const area = areas.get(group.id);
    const topic = area?.topics?.find((item) => item.id === group.topic);
    const row = {
      path,
      ...entry,
      mode,
      group: [group.id, group.topic].filter(Boolean).join('/'),
    };
    if (mode === 'excluded' || mode === 'preserve') {
      row.group = mode === 'excluded' ? 'out-of-scope' : category.id;
    } else {
      if (!area)
        throw new Error('担当未定。data/repo-areas.json に追加: ' + path);
      const roleId = specialist(path, area, topic, entry);
      const sensitive =
        ['broker', 'spider', 'wallet', 'db', 'esim'].includes(area.id) ||
        ['DEV12', 'DEV14', 'DEV15', 'DEV16'].includes(roleId) ||
        commonSchema.test(path) ||
        /auth|identity|passkey|session|security|trust|(?:^|[./_-])(?:tokens?|keys?|permissions?|delegations?)(?:[./_-]|$)/.test(
          path,
        );
      const reviewerRoleId = sensitive ? 'DEV10' : 'DEV11';
      if (
        ['DEV10', 'DEV11'].includes(roleId) ||
        agent(roleId) === agent(reviewerRoleId)
      )
        throw new Error('検収担当を実装と分離: ' + path);
      const checks = new Set(area.verify ?? ['npm run verify']);
      if (['DEV15', 'DEV16'].includes(roleId))
        checks.add('npm run billing:check');
      if (roleId === 'DEV05') checks.add('npm run sky:check');
      const unit =
        entry.kind === 'file'
          ? row.group + '/' + roleId
          : entry.kind + ':' + (entry.route || path);
      Object.assign(row, {
        unit,
        roleId,
        owner: agent(roleId),
        reviewerRoleId,
        reviewer: agent(reviewerRoleId),
        checks: [...checks],
      });
    }
    paths.set(path, row);
    if (entry.route) {
      if (routes.has(entry.route))
        throw new Error('重複ルート: ' + entry.route);
      routes.set(entry.route, row);
    }
  }
  if (!paths.size) throw new Error('ファイルなし');
  return { paths, routes };
}

function lookup({ paths, routes }, key) {
  if (paths.has(key)) return paths.get(key);
  const [raw] = key.split(/[?#]/);
  if (routes.has(raw)) return routes.get(raw);
  const url = raw.replace(/(.)\/$/, '$1');
  if (routes.has(url)) return routes.get(url);
  const parts = url.split('/');
  if (parts.some((part) => part === '.' || part === '..'))
    throw new Error('不正なパス: ' + key);
  let bestPriority = '';
  let match;
  for (const [route, row] of routes) {
    const pattern = route.split('/');
    const tail = pattern.at(-1);
    const optional = tail.startsWith('[[...');
    const catchAll = optional || tail.startsWith('[...');
    if (catchAll) pattern.pop();
    if (
      catchAll
        ? parts.length < pattern.length + (optional ? 0 : 1)
        : parts.length !== pattern.length
    )
      continue;
    if (
      !pattern.every(
        (part, i) =>
          part === parts[i] || (/^\[[^\]]+\]$/.test(part) && parts[i]),
      )
    )
      continue;
    // 左から最初に異なる節で決める。終端 > 固定 > 可変 1 節 > 可変長。
    const priority =
      pattern.map((part) => (part.startsWith('[') ? '1' : '2')).join('') +
      (catchAll ? '0' : '3');
    if (priority > bestPriority) {
      bestPriority = priority;
      match = row;
    } else if (priority === bestPriority) {
      match = undefined;
    }
  }
  if (!match) throw new Error('正確なパスまたはルートを指定: ' + key);
  return match;
}

export function plan(index, targets) {
  if (!targets.length)
    throw new Error('plan には URL のパスかファイルを指定してください');
  const tasks = new Map();
  const handoffs = [];
  const seen = new Set();
  for (const target of targets) {
    const row = lookup(index, target);
    if (seen.has(row.path)) continue;
    seen.add(row.path);
    if (row.mode !== 'assigned') {
      handoffs.push(row);
      continue;
    }
    const { unit, roleId, owner, reviewerRoleId, reviewer, checks } = row;
    if (!tasks.has(unit))
      tasks.set(unit, {
        unit,
        roleId,
        owner,
        reviewerRoleId,
        reviewer,
        checks,
        paths: [],
      });
    const task = tasks.get(unit);
    if (reviewerRoleId === 'DEV10')
      Object.assign(task, { reviewerRoleId, reviewer });
    task.paths.push(row.path);
  }
  return {
    coordinator: 'amc',
    status: 'draft',
    tasks: [...tasks.values()],
    handoffs,
  };
}

function run([command = 'summary', ...targets]) {
  const index = inventory();
  const rows = [...index.paths.values()];
  if (command === 'plan')
    return console.log(JSON.stringify(plan(index, targets), null, 2));
  if (targets.length) throw new Error('対象指定は plan のみ');
  if (command === 'files' || command === 'pages') {
    const columns = [
      'kind',
      'route',
      'path',
      'mode',
      'group',
      'unit',
      'roleId',
      'owner',
      'reviewer',
    ];
    const result =
      command === 'files'
        ? rows
        : rows.filter((row) => ['page', 'astro', 'html'].includes(row.kind));
    return console.log(
      [
        columns.join('\t'),
        ...result.map((row) =>
          columns
            .map((name) => (row[name] ?? '').replace(/[\t\r\n]/g, ' '))
            .join('\t'),
        ),
      ].join('\n'),
    );
  }
  if (!['check', 'summary'].includes(command))
    throw new Error(
      'amc:owners [summary | pages | files | check | plan <path> …]',
    );
  for (const agent of definitions()) {
    if (read('.codex/agents/' + agent.name + '.toml') !== renderAgent(agent))
      throw new Error('AMC 指示と生成済み Agent が不一致: ' + agent.name);
  }
  const counts = (key) => {
    const totals = {};
    for (const row of rows)
      if (row[key]) totals[row[key]] = (totals[row[key]] ?? 0) + 1;
    return totals;
  };
  console.log(
    JSON.stringify(
      {
        coordinator: 'amc',
        files: rows.length,
        kinds: counts('kind'),
        modes: counts('mode'),
        specialists: Object.keys(counts('owner')).length,
        units: new Set(rows.map((row) => row.unit).filter(Boolean)).size,
        ...(command === 'summary' && { owners: counts('owner') }),
      },
      null,
      2,
    ),
  );
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    run(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
