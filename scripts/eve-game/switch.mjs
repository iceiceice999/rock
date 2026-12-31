import { mkdir,writeFile,copyFile,readFile,readdir } from 'node:fs/promises';
import { isAbsolute,join } from 'node:path';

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
    public static void Test() {
        Target();
        var s = EditorSceneManager.OpenScene(scene);
        var game = GameObject.Find("Eve").GetComponent<EveGamePrototype>();
        if (game==null || !s.isLoaded) throw new Exception("EVE_LOAD");
        var flags = BindingFlags.Instance | BindingFlags.NonPublic;
        var type = typeof(EveGamePrototype);
        var reset = type.GetMethod("ResetGame",flags);
        reset.Invoke(game,null);
        var cleared = type.GetField("cleared",flags);
        if ((bool)cleared.GetValue(game)) throw new Exception("EVE_START");
        var genre = type.GetField("genre",flags).GetValue(game).ToString();
        var goal = (int)type.GetField("Goal",BindingFlags.Static|BindingFlags.NonPublic).GetRawConstantValue();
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
                var choose = type.GetMethod("ChooseAdventure",flags);
                for (int i=0;i<3;i++) choose.Invoke(game,new object[] {"A"});
                break;
            case "Rhythm":
                type.GetField("rhythmX",flags).SetValue(game,0.5f);
                for (int i=0;i<goal;i++) type.GetMethod("StopRhythm",flags).Invoke(game,null);
                break;
            default: throw new Exception("EVE_GENRE");
        }
        if (!(bool)cleared.GetValue(game)) throw new Exception("EVE_WIN");
        reset.Invoke(game,null);
        if ((bool)cleared.GetValue(game)) throw new Exception("EVE_REPLAY");
        File.WriteAllText("test.ok","PASS");
    }
}`;

export async function switchBuild({dir,run,blocked,progress}) {
  const unity=process.env.EVE_UNITY;
  if (!unity || !isAbsolute(unity) || process.env.EVE_SWITCH_APPROVED!=='1')
    blocked('Switchは承認済みの開発環境とUnityの対応モジュールが必要です。PC版をSwitchの合格には数えません。');
  const root=join(dir,'Unity');
  await run(unity,['-batchmode','-nographics','-quit','-createProject',root,'-logFile',join(dir,'create.log')],{timeout:180000});
  await mkdir(join(root,'Assets','Editor'),{recursive:true});
  await mkdir(join(root,'Build'),{recursive:true});
  await copyFile(join(dir,'EveGamePrototype.cs'),join(root,'Assets','EveGamePrototype.cs'));
  await writeFile(join(root,'Assets','Editor','EveConsoleBuild.cs'),editor);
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
  return {artifact:'Unity/Build',detail:'Switch用ビルドとUnity Editorでのシーン読込・進行・再開を確認。開発機上の試験は未実施です。',level:'editor'};
}
