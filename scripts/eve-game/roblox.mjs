import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isWorld } from '../../lib/eve-game-world.ts';
import { worldSteps } from './world-check.mjs';

// Only the Studio UI objects are doubled. The Luau VM runs the generated LocalScript itself.
const ui = `local function event()
    return {Connect=function(self,fn) self.fire=fn end}
end
local milliseconds = 2000
local os = {clock=function() return (milliseconds + 0.25) / 1000 end}
local function empty() return {} end
local function instance() return {Activated=event()} end
local Instance = {new=instance}
local UDim2={new=empty,fromScale=empty,fromOffset=empty}
local Vector2={new=empty}
local Color3={fromRGB=empty}
local Enum={Font={}}
local Random = {new=function(seed)
    math.randomseed(seed)
    return {NextInteger=function(_,a,b) return math.random(a,b) end,
            NextNumber=function(_,a,b) return a+(b-a)*math.random() end}
end}
local playerGuiStub={FindFirstChild=empty}
playerGuiStub.FindFirstChild=function() return nil end
local services={Players={LocalPlayer={WaitForChild=function() return playerGuiStub end}},RunService={RenderStepped=event()}}
local game={GetService=function(_,service) return assert(services[service]) end}
`;
const tests = `
assert(not cleared and not replay.Visible, "EVE_INITIAL")
local function play()
    if GENRE=="action" then
        for i=1,GOAL do
            assert(not cleared and star.Visible, "EVE_STAGE")
            star.Activated.fire()
            assert(taps==i, "EVE_SCORE")
        end
    elseif GENRE=="puzzle" then
        local open = {}
        for i=1,6 do
            local key = puzzleSymbols[i]
            if open[key] then
                cards[open[key]].Activated.fire()
                cards[i].Activated.fire()
                assert(matched[i] and matched[open[key]],"EVE_PAIR")
            else open[key]=i end
        end
    elseif GENRE=="adventure" then
        local questions = {"最初にどうする？", "次の一手は？", "最後はどうする？"}
        local winningDifferences = {[0]=true, [1]=true, [2]=true, [4]=true}
        for route=0,7 do
            assert(adventureCorrect==0 and #path==0, "EVE_ADVENTURE_RESET")
            for scene=0,2 do
                assert(not cleared and #choiceButtons==2, "EVE_TWO_CHOICES")
                assert(string.find(status.Text, questions[scene+1], 1, true)==1, "EVE_QUESTION")
                local side = math.floor(route / (2^scene)) % 2 + 1
                assert(choiceButtons[side].Text==ADVENTURE_CHOICES[2*scene+side], "EVE_SCENE")
                choiceButtons[side].Activated.fire()
                assert(adventureStep==scene+1 and path[scene+1]==ADVENTURE_CHOICES[2*scene+side], "EVE_STEP")
            end
            local won = winningDifferences[bit32.bxor(route, STAGE_SEED % 8)]
            assert(cleared and status.Text==(if won then PRIZE .. "を見つけた！" else "雲の港に到着"), "EVE_ENDING expected=" .. (if won then "treasure" else "port") .. " correct=" .. adventureCorrect .. " actual=" .. status.Text)
            if route<7 then replay.Activated.fire() end
        end
    else
        local entry = math.ceil(PACE_MS / 5)
        local exit = math.floor(3 * PACE_MS / 10)
        for _, probe in ipairs({{entry-1, 0}, {entry, 1}, {exit, 1}, {exit+1, 0}}) do
            reset()
            milliseconds += probe[1]
            stopButton.Activated.fire()
            assert(rhythmHits==probe[2], "EVE_RHYTHM_BOUNDARY")
        end
        reset()
        local start = milliseconds
        local _, position = rhythmSample()
        assert(position==0 and rhythmLastHit==-1, "EVE_RHYTHM_RESET")
        milliseconds = start + math.ceil(PACE_MS / 2)
        local _, turned = rhythmSample()
        assert(turned>=PACE_MS-1, "EVE_RHYTHM_TURN")
        milliseconds = start + PACE_MS
        local _, returned = rhythmSample()
        assert(returned==0, "EVE_RHYTHM_ROUND_TRIP")
        reset()
        start = milliseconds
        for i=0,GOAL-1 do
            milliseconds = start + math.floor((2*i+1) * PACE_MS / 4)
            stopButton.Activated.fire()
            assert(rhythmHits==i+1, "EVE_RHYTHM")
            if not cleared then
                milliseconds += 1
                stopButton.Activated.fire()
                assert(rhythmHits==i+1, "EVE_RHYTHM_DUPLICATE expected=" .. (i+1) .. " actual=" .. rhythmHits)
            end
        end
    end
    assert(cleared and replay.Visible, "EVE_WIN")
    replay.Activated.fire()
    assert(not cleared and not replay.Visible and taps==0 and rhythmHits==0 and adventureStep==0 and next(matched)==nil,"EVE_REPLAY")
end
play()
play()
print("EVE_LUAU_PASS")
`;

function worldTests(genre, spec) {
  const steps = worldSteps(genre, spec).map(step => '{' + step.join(',') + '}').join(', ');
  return `
local steps = { ${steps} }
assert(worldIndex == 0 and not restore.Visible, "EVE_WORLD_START")
for index, step in ipairs(steps) do
    local item = buttons[step[1] + 1]
    assert(item.Visible and item.Text ~= "", "EVE_WORLD_CONTROL")
    item.Activated.fire()
    assert(worldIndex == step[2] and heading.Text ~= "" and art.Text ~= "", "EVE_WORLD_STEP")
    if index == 1 then
        save.Activated.fire()
        assert(restore.Visible and bookmark == worldIndex, "EVE_WORLD_BOOKMARK")
    end
end
assert(NODES[worldIndex+1].win and buttons[1].Text == "もう一度" and not save.Visible, "EVE_WORLD_WIN")
buttons[1].Activated.fire()
assert(worldIndex == 0, "EVE_WORLD_REPLAY")
restore.Activated.fire()
assert(worldIndex == steps[1][2], "EVE_WORLD_RESUME")
print("EVE_LUAU_PASS")
`;
}

export async function roblox({dir,run,progress,genre,spec}) {
  const file = 'EveGame.client.lua';
  const code = await readFile(join(dir,file),'utf8');
  // Keep the script in StarterPlayerScripts, where Roblox starts it as a LocalScript.
  const place = `<roblox version="4"><External>null</External><External>nil</External>
<Item class="StarterPlayer" referent="RBX1"><Properties><string name="Name">StarterPlayer</string></Properties>
<Item class="StarterPlayerScripts" referent="RBX2"><Properties><string name="Name">StarterPlayerScripts</string></Properties>
<Item class="LocalScript" referent="RBX3"><Properties><string name="Name">EveGame</string><bool name="Disabled">false</bool>
<ProtectedString name="Source"><![CDATA[${code}]]></ProtectedString></Properties></Item></Item></Item></roblox>`;
  const {stdout} = await run('luau-compile',['--binary',file],{encoding:'buffer'});
  if (!stdout.length) throw Error('Luau compiler returned empty output');
  await writeFile(join(dir,'EveGame.luauc'),stdout);
  await writeFile(join(dir,'EveGame.rbxlx'),place);
  progress('test');
  const emitted = await readFile(join(dir,'EveGame.rbxlx'),'utf8');
  const script = emitted.split('<![CDATA[')[1]?.split(']]>')[0];
  if (script !== code) throw Error('Place source mismatch');
  await writeFile(join(dir,'playtest.luau'),ui+script+(isWorld(genre)?worldTests(genre,spec):tests));
  const result = await run('luau',['playtest.luau']);
  if (!result.stdout.includes('EVE_LUAU_PASS')) throw Error('Luau test failed');
  const detail = isWorld(genre)
    ? 'Luauをコンパイルし、仮のUIで操作、クリア、やり直し、しおりからの再開を確認。Studio本体は未検証です。'
    : 'Luauをコンパイルし、仮のUIでクリアと再開を2周確認。Studio本体は未検証です。';
  return {artifact:'EveGame.rbxlx',detail,level:'logic'};
}
