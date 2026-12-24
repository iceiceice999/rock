// Convert reviewed public data, never execute downloaded code. Inputs in sky300/README.md.
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const caniuse = require('caniuse-lite');
const source = process.argv[2];
if (!source) throw Error('Pass the directory containing the sky300-* source files');
const dir = join(__dirname, '../toolkits/sky-mcp-connector/sky300');
const read = file => readFileSync(join(source, 'sky300-' + file), 'utf8');
const json = file => JSON.parse(read(file + '.json'));
function save(name, data) {
  const rows = Object.entries(data).map(([key, value]) => {
    const prefix = '  ' + JSON.stringify(key) + ': ';
    if (JSON.stringify(value).length < 16000) return prefix + JSON.stringify(value);
    const array = Array.isArray(value);
    const items = Object.entries(value).map(([k,v]) => '    ' + (array ? '' : JSON.stringify(k) + ': ') + JSON.stringify(v));
    return prefix + (array ? '[' : '{') + '\n' + items.join(',\n') + '\n  ' + (array ? ']' : '}');
  });
  writeFileSync(join(dir, name + '.json'), '{\n' + rows.join(',\n') + '\n}\n');
}
const licenses = {};
const icons = {};
const keys = 'check heart house search star download upload mail user arrow-left arrow-right bell calendar camera clock copy eye file folder globe link lock menu pencil plus printer settings share trash x'.split(' ');
const aliases = {x:'x-mark',house:'home',search:'magnifying-glass',mail:'envelope',file:'document',globe:'globe-alt',
  lock:'lock-closed',settings:'gear',menu:'list',download:'arrow-down-tray',upload:'arrow-up-tray',copy:'document-duplicate'};
for (const set of ['lucide','heroicons','tabler','ph']) {
  const data = json(set);
  licenses[set] = set === 'lucide' ? readFileSync(require.resolve('lucide-react/package.json').replace('package.json','LICENSE'),'utf8') : read(set+'-license');
  icons[set] = {};
  for (const key of keys) {
    const name = data.icons[key] ? key : set === 'heroicons' && key === 'settings' ? 'cog-6-tooth' :
      set === 'heroicons' && key === 'menu' ? 'bars-3' : aliases[key];
    const icon = data.icons[name];
    if (!icon) throw Error(set+': '+key);
    const size = [icon.width ?? data.width, icon.height ?? data.height];
    if (!size.every(Number.isInteger) || /(?:[^-]href|style=|url\(|\bon\w+=|<(?!\/?(?:path|g|circle|rect|line|polyline|polygon|ellipse)\b))/i.test(icon.body)) throw Error('Unreviewed SVG '+name);
    icons[set][key] = { name, svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+size.join(' ')+'">'+icon.body+'</svg>' };
  }
}
save('icons', icons);
licenses.gradient = read('gradient-license');
licenses.directory = read('2fa-license');
save('notices',licenses);
const browsers = ['chrome','safari','ios_saf','firefox','edge'];
const tips = {};
for (const [key, value] of Object.entries(caniuse.features)) {
  const { title, stats } = caniuse.feature(value);
  tips[key] = {title};
  for (const browser of browsers) {
    const version = Object.entries(caniuse.agents[browser].release_date)
      .filter(([, date]) => date && date <= Date.UTC(2026,11,24)/1000)
      .sort((a,b) => b[1]-a[1])[0][0];
    tips[key][browser] = {version, result:stats[browser][version] || 'u'};
  }
}
save('support', {version: require('caniuse-lite/package.json').version, ...tips});
const tfa = {};
for (const [name, item] of json('2fa')) {
  if (!/^[a-z0-9.-]+$/i.test(item.domain)) continue;
  tfa[item.domain] = {name, methods:item.tfa ?? [], ...(item.documentation?.startsWith('https://') ? {documentation:item.documentation} : {})};
}
save('methods', tfa);
const titles = {};
for (const row of read('doab.tsv').split('\n').slice(1)) {
  const cols = row.split('\t');
  if (!/^20\.500\.12854\/\d+$/.test(cols[11]) || !cols[0] || cols[0].length>240) continue;
  titles[cols[11]] = cols[0];
  if (Object.keys(titles).length === 3000) break;
}
save('books', titles);
const fonts = {};
for (const font of ['inter','lato','notosans','notosansjp','notoserifjp','roboto']) {
  const pb = read(font + '.pb');
  const field = key => pb.match(new RegExp('^'+key+': "([^"]+)"','m'))[1];
  if (field('license') !== 'OFL') throw Error(font);
  fonts[font] = {name:field('name'),category:field('category'),subsets:[...pb.matchAll(/^subsets: "([^"]+)"/gm)].map(m=>m[1]),
    license:'https://github.com/google/fonts/blob/main/ofl/'+font+'/OFL.txt'};
}
const rules = {};
for (const license of ['mit','apache-2.0','bsd-3-clause','isc','gpl-3.0','cc0-1.0']) {
  const meta=read(license+'.license').split('---')[1];
  const fields = key => [...meta.match(new RegExp('^'+key+':((?:\\n  - [a-z-]+)*)','m'))[1].matchAll(/- ([a-z-]+)/g)].map(m=>m[1]);
  rules[license] = {permissions:fields('permissions'),conditions:fields('conditions'),limitations:fields('limitations')};
}
const templates = {};
for (const key of 'node python java go rust macos windows linux swift android reactnative visualstudiocode'.split(' ')) {
  const template = read(key+'.ignore');
  if (!template.includes('### ') || /^<!|<script/im.test(template)) throw Error(key);
  templates[key] = template.trim();
}
const gradients = json('gradients');
if (!gradients.every(g=>g.colors.every(c=>/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(c)))) throw Error('Invalid color');
save('assets',{fonts, rules, templates, gradients});

const openings = {};
for (const section of 'abcde') {
  for (const line of read(section+'.tsv').trim().split('\n').slice(1)) {
    const [eco, name, moves] = line.split('\t');
    if (!/^[A-E]\d\d$/.test(eco) || !moves) throw Error('Unexpected opening');
    (openings[eco] ??= []).push({name,moves});
  }
}
save('openings',openings);
const manual={};
for (const topic of 'basename cal cat cd date dirname echo head ls pwd sort tail uniq wc whoami'.split(' ')) {
  manual[topic] = read(topic+'.md').split('\n').slice(0,9).join('\n').trim();
}
const indicator=json('indicator');
if (indicator.nonRedistributable || indicator.id!==953903 ||
  indicator.origins.some(o=>!['CC BY 4.0','CC BY 3.0 IGO'].includes(o.license.name))) throw Error('Review data rights');
const population={};
for (const line of read('pop.csv').trim().split('\n').slice(1)) {
  const [value,year,code,...parts]=line.split(',').reverse();
  if (/^[A-Z]{3}$/.test(code) && Number(year)>=2000 && Number(year)<=2023 && /^\d+$/.test(value))
    (population[code] ??= {country:parts.reverse().join(',')})[year]=Number(value);
}
save('reference',{manual,population});
