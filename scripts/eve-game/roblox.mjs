import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// Only the Studio UI objects are doubled. The Luau VM runs the generated LocalScript itself.
const ui = `local function event()
    return {Connect=function(self,fn) self.fire=fn end}
end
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
        for i=0,2 do
            assert(not cleared and #choiceButtons==2, "EVE_TWO_CHOICES")
            local side = i%2+1
            assert(choiceButtons[side].Text==ADVENTURE_CHOICES[2*i+side], "EVE_SCENE")
            choiceButtons[side].Activated.fire()
            assert(adventureStep==i+1,"EVE_STEP")
        end
    else
        rhythmX=0
        stopButton.Activated.fire()
        assert(rhythmHits==0,"EVE_MISS")
        for i=1,GOAL do
            rhythmX=0.5
            stopButton.Activated.fire()
            assert(rhythmHits==i, "EVE_RHYTHM")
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

export async function roblox({dir,run,progress}) {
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
  await writeFile(join(dir,'playtest.luau'),ui+script+tests);
  const result = await run('luau',['playtest.luau']);
  if (!result.stdout.includes('EVE_LUAU_PASS')) throw Error('Luau test failed');
  return {artifact:'EveGame.rbxlx',detail:'Luauをコンパイルし、仮のUIでクリアと再開を2周確認。Studio本体は未検証です。', level:'logic'};
}
