import { mkdir,writeFile,copyFile,readFile,readdir } from 'node:fs/promises';
import { isAbsolute,join } from 'node:path';
import { isWorld } from '../../lib/eve-game-world.ts';
import { worldSteps } from './world-check.mjs';

// Only public Unity editor APIs. The licensed console build module stays on the developer's machine.
const editor = `using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEditor.Build.Reporting;
using System;
using System.IO;
using System.Reflection;

public static class EveConsoleBuild {
    static string scene = "Assets/Eve.unity";
    static BuildTarget Target() {
        BuildTarget t;
        if (!Enum.TryParse("Switch", out t) || !BuildPipeline.IsBuildTargetSupported(BuildPipeline.GetBuildTargetGroup(t), t))
            throw new Exception("EVE_SWITCH_MODULE");
        return t;
    }
    public static void Build() {
        var target = Target();
        var s = EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects);
        new GameObject("Eve").AddComponent<EveGamePrototype>();
        if (!EditorSceneManager.SaveScene(s,scene)) throw new Exception("EVE_SCENE");
        var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
            scenes = new [] {scene}, target = target, locationPathName = "Build/Eve", options = BuildOptions.Development
        });
        if (report.summary.result != BuildResult.Succeeded || report.summary.totalSize == 0)
            throw new Exception("EVE_BUILD");
        File.WriteAllText("build.ok",report.summary.totalSize.ToString());
    }
    static object State(EveGamePrototype game, string name) {
        return typeof(EveGamePrototype).GetField(name, BindingFlags.Instance | BindingFlags.NonPublic).GetValue(game);
    }
    static object Constant(string name) {
        return typeof(EveGamePrototype).GetField(name, BindingFlags.Static | BindingFlags.NonPublic).GetRawConstantValue();
    }
    static void CheckAdventure(EveGamePrototype game, MethodInfo reset, MethodInfo choose) {
        var choices = (string[])State(game, "adventureChoices");
        var path = (System.Collections.Generic.List<string>)State(game, "adventurePath");
        var seed = (int)Constant("StageSeed") % 8;
        var winningDifferences = new[] { 0, 1, 2, 4 };
        for (int route = 0; route < 8; route++) {
            if (path.Count != 0 || (int)State(game, "adventureCorrect") != 0 || (string)State(game, "adventureEnding") != "")
                throw new Exception("EVE_ADVENTURE_RESET");
            for (int scene = 0; scene < 3; scene++) {
                var side = (route >> scene) & 1;
                choose.Invoke(game, new object[] { side });
                if ((int)State(game, "adventureStep") != scene + 1 || path[scene] != choices[2 * scene + side])
                    throw new Exception("EVE_ADVENTURE_CHOICE");
            }
            var expected = Array.IndexOf(winningDifferences, route ^ seed) >= 0 ? (string)Constant("Prize") + "を見つけた！" : "雲の港に到着";
            if (!(bool)State(game, "cleared") || (string)State(game, "adventureEnding") != expected)
                throw new Exception("EVE_ADVENTURE_ENDING");
            if (route < 7) reset.Invoke(game, null);
        }
    }
    static void CheckRhythm(EveGamePrototype game, MethodInfo reset, MethodInfo stop, MethodInfo position, int goal) {
        var pace = (int)Constant("PaceMilliseconds");
        var entry = (pace + 4) / 5;
        var exit = pace * 3 / 10;
        foreach (var probe in new[] { new[] { entry - 1, 0 }, new[] { entry, 1 }, new[] { exit, 1 }, new[] { exit + 1, 0 } }) {
            reset.Invoke(game, null);
            stop.Invoke(game, new object[] { (long)State(game, "rhythmStarted") + probe[0] });
            if ((int)State(game, "rhythmHits") != probe[1]) throw new Exception("EVE_RHYTHM_BOUNDARY");
        }
        reset.Invoke(game, null);
        if ((long)State(game, "rhythmLastHit") != -1) throw new Exception("EVE_RHYTHM_RESET");
        var start = (long)State(game, "rhythmStarted");
        var turn = (long)position.Invoke(game, new object[] { start + (pace + 1) / 2, 0L });
        var returned = (long)position.Invoke(game, new object[] { start + pace, 0L });
        if (turn < pace - 1 || returned != 0) throw new Exception("EVE_RHYTHM_MOVEMENT");
        for (int index = 0; index < goal; index++) {
            var tick = start + (2 * index + 1) * pace / 4;
            stop.Invoke(game, new object[] { tick });
            if ((int)State(game, "rhythmHits") != index + 1) throw new Exception("EVE_RHYTHM_HIT");
            if (!(bool)State(game, "cleared")) {
                stop.Invoke(game, new object[] { tick + 1 });
                if ((int)State(game, "rhythmHits") != index + 1) throw new Exception("EVE_RHYTHM_DUPLICATE");
            }
        }
    }
    public static void Test() {
        Target();
        var s = EditorSceneManager.OpenScene(scene);
        var game = GameObject.Find("Eve").GetComponent<EveGamePrototype>();
        if (game==null || !s.isLoaded) throw new Exception("EVE_LOAD");
        // EVE_TEST_WORLD
        var flags = BindingFlags.Instance | BindingFlags.NonPublic;
        var type = typeof(EveGamePrototype);
        var reset = type.GetMethod("ResetGame",flags);
        reset.Invoke(game,null);
        var cleared = type.GetField("cleared",flags);
        if ((bool)cleared.GetValue(game)) throw new Exception("EVE_START");
        var genre = type.GetField("genre",flags).GetValue(game).ToString();
        var goal = (int)Constant("Goal");
        switch (genre) {
            case "Action":
                for (int i=0;i<goal;i++) type.GetMethod("TapStar",flags).Invoke(game,null);
                break;
            case "Puzzle":
                var cards = (string[])type.GetField("cards",flags).GetValue(game);
                for (int i=0;i<cards.Length;i++) for (int j=i+1;j<cards.Length;j++) {
                    if (cards[i]!=cards[j]) continue;
                    type.GetMethod("ChooseCard",flags).Invoke(game,new object[]{i});
                    type.GetMethod("ChooseCard",flags).Invoke(game,new object[]{j});
                }
                break;
            case "Adventure":
                CheckAdventure(game, reset, type.GetMethod("ChooseAdventure",flags));
                break;
            case "Rhythm":
                CheckRhythm(game, reset, type.GetMethod("StopRhythm",flags), type.GetMethod("RhythmPosition",flags), goal);
                break;
            default: throw new Exception("EVE_GENRE");
        }
        if (!(bool)cleared.GetValue(game)) throw new Exception("EVE_WIN");
        reset.Invoke(game,null);
        if ((bool)cleared.GetValue(game)) throw new Exception("EVE_REPLAY");
        File.WriteAllText("test.ok","PASS");
    }
}`;

function editorWithWorldTest(genre, spec) {
  const steps = worldSteps(genre, spec).map(step => 'new[] { ' + step.join(', ') + ' }').join(', ');
  const test = `    static void CheckWorld(EveGamePrototype game, int[][] steps) {
        var flags = BindingFlags.Instance | BindingFlags.NonPublic;
        var type = typeof(EveGamePrototype);
        var choose = type.GetMethod("ChooseWorld", flags);
        var save = type.GetMethod("SaveWorld", flags);
        var restore = type.GetMethod("RestoreWorld", flags);
        if ((int)State(game, "worldIndex") != 0 || (int)State(game, "bookmark") != -1)
            throw new Exception("EVE_WORLD_START");
        for (int index=0; index<steps.Length; index++) {
            var step = steps[index];
            choose.Invoke(game, new object[] { step[0] });
            if ((int)State(game, "worldIndex") != step[1]) throw new Exception("EVE_WORLD_STEP");
            if (index == 0) {
                save.Invoke(game, null);
                if ((int)State(game, "bookmark") != step[1]) throw new Exception("EVE_WORLD_BOOKMARK");
            }
        }
        save.Invoke(game, null);
        if ((int)State(game, "bookmark") != steps[0][1]) throw new Exception("EVE_WORLD_WIN");
        choose.Invoke(game, new object[] { 0 });
        if ((int)State(game, "worldIndex") != 0) throw new Exception("EVE_WORLD_REPLAY");
        restore.Invoke(game, null);
        if ((int)State(game, "worldIndex") != steps[0][1]) throw new Exception("EVE_WORLD_RESUME");
    }
`;
  return editor.replace('    public static void Test() {', test + '    public static void Test() {')
    .replace('// EVE_TEST_WORLD', `var steps = new[] { ${steps} };
        if (steps.Length > 0) {
            CheckWorld(game, steps);
            File.WriteAllText("test.ok","PASS");
            return;
        }`);
}

export async function switchBuild({dir,run,blocked,progress,genre,spec}) {
  const unity=process.env.EVE_UNITY;
  if (!unity || !isAbsolute(unity) || process.env.EVE_SWITCH_APPROVED!=='1')
    blocked('Switchは承認済みの開発環境とUnityの対応モジュールが必要です。PC版をSwitchの合格には数えません。');
  const root=join(dir,'Unity');
  await run(unity,['-batchmode','-nographics','-quit','-createProject',root,'-logFile',join(dir,'create.log')],{timeout:180000});
  await mkdir(join(root,'Assets','Editor'),{recursive:true});
  await mkdir(join(root,'Build'),{recursive:true});
  await copyFile(join(dir,'EveGamePrototype.cs'),join(root,'Assets','EveGamePrototype.cs'));
  await writeFile(join(root,'Assets','Editor','EveConsoleBuild.cs'),isWorld(genre)?editorWithWorldTest(genre,spec):editor);
  for(const step of ['Build','Test']) {
    if(step==='Test') progress('test');
    const log=join(dir,step+'.log');
    try {
      await run(unity,['-batchmode','-nographics','-quit','-projectPath',root,'-buildTarget','Switch',
        '-executeMethod','EveConsoleBuild.'+step,'-logFile',log],{timeout:600000});
    } catch(error) {
      const text=await readFile(log,'utf8').catch(()=>'');
      if (/EVE_SWITCH_MODULE|not installed|license is not active|unsupported build target/i.test(text))
        blocked('UnityのライセンスとSwitch用ビルドモジュールを確認してください。');
      throw Object.assign(error,{stderr:text.slice(-16000)});
    }
    const marker=await readFile(join(root,step.toLowerCase()+'.ok'),'utf8');
    if(step==='Build' ? !(Number(marker)>0) : marker!=='PASS')throw Error('Unity result missing');
  }
  if(!(await readdir(join(root,'Build'),{recursive:true,withFileTypes:true})).some(entry=>entry.isFile()))throw Error('Unity output missing');
  const detail = isWorld(genre)
    ? 'Switch用ビルドと、Unity Editorでの操作、クリア、やり直し、しおりからの再開を確認。開発機上の試験は未実施です。'
    : 'Switch用ビルドとUnity Editorでのシーン読込・進行・再開を確認。開発機上の試験は未実施です。';
  return {artifact:'Unity/Build',detail,level:'editor'};
}
