import test from 'node:test';
import assert from 'node:assert/strict';
import { destinations, games, genreKeys, inspectProject, projectPlan, targetKeys, workModels } from '../lib/eve-game-project.ts';
import { projectFiles, projectZip } from '../lib/eve-game-package.ts';
import { previewGame } from '../lib/eve-game-preview.ts';

const code = { steam: 'project.godot', roblox: 'EveGame.client.lua', youtube: 'index.html', ios: 'EveGameApp.swift', android: 'MainActivity.kt', switch: 'EveGamePrototype.cs' };
for (const target of targetKeys) for (const genre of genreKeys) {
  void test('Eve / ' + target + ' / ' + genre, async () => {
    const plan = projectPlan(target, genre);
    const files = projectFiles(plan);
    assert.equal(plan.title, games[genre].title);
    for (const phase of plan.models) assert.ok(plan.summary.includes(phase.name + '＝' + phase.model));
    assert.equal(plan.language, destinations[target].language);
    assert.ok(files['starter/' + code[target]]);
    assert.ok(files['starter/START.md']);
    assert.match(files['preview.html'], /default-src 'none'/);
    assert.ok(files['preview.html'].includes(games[genre].rule));
    assert.ok(!Object.values(plan.permissions).some(Boolean));
    assert.deepEqual(JSON.parse(files['eve-game.json']), JSON.parse(JSON.stringify(plan)));
    assert.deepEqual(inspectProject(['eve-game.json'], files['eve-game.json']), { kind: 'Eve', count: 1, genre, title: plan.title });
    const zip = await projectZip(files).arrayBuffer();
    assert.equal(new DataView(zip).getUint32(0, true), 0x04034b50);
    assert.equal(new DataView(zip).getUint16(zip.byteLength - 12, true), Object.keys(files).length);
  });
}
void test('selection uses the existing candidate order without inventing benchmark results', () => {
  for (const local of [true,false]) {
    const phases = workModels(false,local);
    assert.equal(phases.length, 4);
    assert.ok(phases.every(p => p.basis.source === 'preference' && p.model && !p.model.includes('uncensored')));
    assert.notEqual(phases[0].model, phases[1].model);
    assert.equal(phases.every(p => p.model.includes('@cf')), !local);
  }
});
void test('unknown, mixed or invalid manifests cannot become trusted projects', () => {
  for (const names of [['a.zip'], ['foo.gd','a.swift'], ['x.html.exe'], ['eve-game.json']]) assert.equal(inspectProject(names, '{').kind, '不明');
  assert.equal(inspectProject(['eve-game.json'], '{"format":"eve-game/1","genre":"constructor","title":"x"}').kind, '不明');
  assert.equal(inspectProject(['folder/PROJECT.GODOT']).kind, 'Godot');
});
void test('only a supplied mobile port gets an owner copy and source never enters a preview', () => {
  const raw = '<script>throw Error("not a preview")</script>';
  for (const id of targetKeys) {
    const p = projectPlan(id, 'action', { ...inspectProject(['index.html']), singleHtml: true });
    const files = projectFiles(p, raw);
    assert.equal(Object.values(files).filter(text => text.includes(raw)).length, ['ios','android'].includes(id) ? 1 : 0);
    assert.equal(files['preview.html'], previewGame('action'));
    assert.ok(!Object.keys(projectFiles(p)).some(k => k.startsWith('port/')));
  }
});

void test('generated targets use the playtest goal, pace and one pair of actions per scene', () => {
  const spec = {
    title:'夜の森', hero:'月', prize:'星', palette:4, goal:7, pace:1800, seed:4321,
    choices:['空を飛ぶ','海を行く','川を渡る','道を歩く','花を摘む','月を探す'],
    test:'boundary', models:[],
  };
  const offsets = {
    steam: 'adventure_step * 2 + side', roblox: 'adventureStep * 2 + index',
    ios: 'dropFirst(adventureStep * 2).prefix(2)', android: 'adventureStep * 2 + side', switch: 'offset + side',
  };
  for (const [target,offset] of Object.entries(offsets)) {
    const game = kind => projectFiles(projectPlan(target,kind),undefined,spec);
    const adventure = game('adventure');
    const source = adventure['starter/' + (target === 'steam' ? 'main.gd' : code[target])];
    assert.ok(source.includes(offset),target);
    for (const word of spec.choices) assert.ok(source.includes(word));
    if (target === 'steam') assert.ok(source.includes('get_viewport_rect().size'));
    if (target === 'android') assert.ok(source.includes('往復 1800ms'));
    assert.doesNotMatch(source,/ \/ 5"/);
    assert.doesNotMatch(adventure['starter/START.md'], /目標回数: 7/);
    for (const kind of ['action','rhythm']) {
      const guide = game(kind)['starter/START.md'];
      assert.match(guide,/目標回数: 7/);
      assert.doesNotMatch(guide,/5回/);
    }
  }
});
