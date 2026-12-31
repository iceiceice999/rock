import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { homedir } from 'node:os';
import { isWorld } from '../../lib/eve-game-world.ts';
import { worldSteps } from './world-check.mjs';

const manifest=`<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="com.example.evegame" android:versionCode="1" android:versionName="1.0">
    <uses-sdk android:minSdkVersion="24" android:targetSdkVersion="35"/>
    <application android:label="Eve Game" android:allowBackup="false" android:theme="@android:style/Theme.Material.NoActionBar">
        <activity android:name=".MainActivity" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN"/>
                <category android:name="android.intent.category.LAUNCHER"/>
            </intent-filter>
        </activity>
    </application>
</manifest>`;

// The JVM loads the actual compiled game class from game.jar. These small Android type
// doubles are compiled separately, after packaging, and never included in classes.dex.
const fixtures={
  'android.content.Context':'{}',
  'android.view.View':`{public View(android.content.Context c){} public int getWidth(){return 1080;}
    public int getHeight(){return 1920;} public void invalidate(){} public void postInvalidateOnAnimation(){}
    protected void onSizeChanged(int a,int b,int c,int d){} protected void onDraw(android.graphics.Canvas c){}
    public boolean onTouchEvent(MotionEvent e){return false;}}`,
  'android.view.MotionEvent':`{float x,y; public MotionEvent(float x,float y){this.x=x;this.y=y;}
    public float getX(){return x;} public float getY(){return y;} public int getAction(){return 1;}}`,
  'android.os.SystemClock':'{public static long tick=2000L; public static long uptimeMillis(){return tick;}}',
  'android.graphics.Canvas':'{}',
  'android.graphics.Color':'{public static int rgb(int r,int g,int b){return (255<<24)|(r<<16)|(g<<8)|b;}}',
  'android.graphics.Typeface':'{public static Typeface create(String s, int t){return new Typeface();}}',
  'android.graphics.Paint':'{public Paint(int flags){} public Typeface setTypeface(Typeface t){return t;}}',
  'android.graphics.RectF':`{public float left,top,right,bottom;public RectF(float l,float t,float r,float b){
    left=l;top=t;right=r;bottom=b;} public boolean contains(float x,float y){return left<=x&&x<right&&top<=y&&y<bottom;}}`,
};
const test=`package com.example.evegame;
import java.util.*;
import java.lang.reflect.*;
import android.view.*;
import android.content.Context;
import android.os.SystemClock;
public class Play {
  static View view;
  static Object field(String name) throws Exception {
    Field f=view.getClass().getDeclaredField(name);
    f.setAccessible(true);return f.get(view);
  }
  static void touch(float x,float y) {if(!view.onTouchEvent(new MotionEvent(x,y)))throw new AssertionError("EVE_TOUCH");}
  static void check(boolean ok){if(!ok)throw new AssertionError("EVE_PROGRESS");}
  static void reset() throws Exception {
    Method reset=view.getClass().getDeclaredMethod("resetGame");
    reset.setAccessible(true);
    reset.invoke(view);
  }
  static void adventure() throws Exception {
    List<?> options=(List<?>)field("adventureChoices");
    Set<Integer> winningDifferences=Set.of(0,1,2,4);
    int key=(int)((long)field("gameSeed")%8);
    for(int route=0;route<8;route++){
      List<?> path=(List<?>)field("adventurePath");
      check(path.isEmpty() && (int)field("adventureCorrect")==0 && field("adventureEnding").equals(""));
      for(int scene=0;scene<3;scene++){
        int side=(route>>scene)&1;
        touch(side==0?180:800,220);
        check((int)field("adventureStep")==scene+1 && path.get(scene).equals(options.get(2*scene+side)));
      }
      String expected=winningDifferences.contains(route^key)?field("gamePrize")+"を見つけた！":"雲の港に到着";
      check((boolean)field("cleared") && field("adventureEnding").equals(expected));
      if(route<7)touch(100,100);
    }
  }
  static long rhythmPosition(Method sample) throws Exception {
    Object position=sample.invoke(view);
    return (long)position.getClass().getMethod("getSecond").invoke(position);
  }
  static void rhythm(int goal) throws Exception {
    long pace=(long)field("gamePaceMilliseconds");
    long entry=(pace+4)/5;
    long exit=pace*3/10;
    for(long[] probe:new long[][]{{entry-1,0},{entry,1},{exit,1},{exit+1,0}}){
      reset();
      SystemClock.tick+=probe[0];
      touch(300,240);
      check((int)field("rhythmHits")==probe[1]);
    }
    reset();
    long start=SystemClock.tick;
    check((long)field("rhythmStart")==start && (long)field("rhythmLastHit")==-1);
    Method sample=view.getClass().getDeclaredMethod("rhythmSample");
    sample.setAccessible(true);
    check(rhythmPosition(sample)==0);
    SystemClock.tick=start+(pace+1)/2;
    check(rhythmPosition(sample)>=pace-1);
    SystemClock.tick=start+pace;
    check(rhythmPosition(sample)==0);
    reset();
    start=SystemClock.tick;
    touch(60,50);
    check((int)field("rhythmHits")==0);
    for(int i=0;i<goal;i++){
      SystemClock.tick=start+(2*i+1)*pace/4;
      touch(300,240);
      check((int)field("rhythmHits")==i+1);
      if(!(boolean)field("cleared")){
        SystemClock.tick++;
        touch(300,240);
        check((int)field("rhythmHits")==i+1);
      }
    }
  }
  public static void main(String[] args) throws Exception {
    Constructor<?> init=Class.forName("com.example.evegame.EveGameView").getDeclaredConstructor(Context.class);
    init.setAccessible(true);view=(View)init.newInstance(new Context());
    for(int round=0;round<2;round++) {
      check(!(boolean)field("cleared") && (int)field("taps")==0 && (int)field("rhythmHits")==0 && (int)field("adventureStep")==0);
      int goal=(int)field("gameGoal");
      switch((String)field("genre")){
        case "action":
          touch(0,0);check((int)field("taps")==0);
          for(int i=1;i<=goal;i++){touch((float)field("starX"),(float)field("starY"));check((int)field("taps")==i);}
          break;
        case "adventure":
          adventure();
          break;
        case "puzzle":
          List<?> cards=(List<?>)field("cards");
          for(Object key:new LinkedHashSet<>(cards)){
            for(int i=0;i<cards.size();i++)if(key.equals(cards.get(i)))touch(120+190*(i%3),160+120*(i/3));
          }
          for(boolean paired:(boolean[])field("matched"))check(paired);
          break;
        case "rhythm":
          rhythm(goal);
          break;
        default:throw new AssertionError("EVE_GENRE");
      }
      check((boolean)field("cleared"));touch(100,100);check(!(boolean)field("cleared"));
    }
    System.out.println("EVE_JVM_PASS");
  }
}`;
function worldTest(genre, spec) {
  const steps = worldSteps(genre, spec).map(step => '{' + step.join(',') + '}').join(', ');
  return `package com.example.evegame;
import java.lang.reflect.*;
import android.view.*;
import android.content.Context;

public class Play {
  static View view;
  static int value(String name) throws Exception {
    Field field=view.getClass().getDeclaredField(name);
    field.setAccessible(true);
    return field.getInt(view);
  }
  static void touch(float x, float y) {
    if(!view.onTouchEvent(new MotionEvent(x*view.getWidth(),y*view.getHeight()))) throw new AssertionError("EVE_TOUCH");
  }
  static void check(boolean passed, String label) {
    if(!passed) throw new AssertionError("EVE_WORLD_"+label);
  }
  public static void main(String[] args) throws Exception {
    Constructor<?> constructor=Class.forName("com.example.evegame.EveGameView").getDeclaredConstructor(Context.class);
    constructor.setAccessible(true);
    view=(View)constructor.newInstance(new Context());
    int[][] steps={${steps}};
    check(value("worldIndex")==0 && value("bookmark")==-1,"START");
    for(int index=0;index<steps.length;index++) {
      int[] step=steps[index];
      touch(0.5f,0.4965f+0.085f*step[0]);
      check(value("worldIndex")==step[1],"TRANSITION");
      if(index==0) {
        touch(0.25f,0.94f);
        check(value("bookmark")==step[1],"BOOKMARK");
      }
    }
    touch(0.25f,0.94f);
    check(value("bookmark")==steps[0][1],"WIN");
    touch(0.5f,0.4965f);
    check(value("worldIndex")==0,"REPLAY");
    touch(0.75f,0.94f);
    check(value("worldIndex")==steps[0][1],"RESUME");
    System.out.println("EVE_JVM_PASS");
  }
}`;
}

async function latest(dir,pattern){
  const names=await readdir(dir).catch(()=>[]);
  const name=names.filter(n=>pattern.test(n)).sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))[0];
  return name?join(dir,name):undefined;
}
const win=process.platform==='win32';
export async function android({dir,run,blocked,progress,genre,spec}) {
  const sdk=process.env.ANDROID_HOME||process.env.ANDROID_SDK_ROOT||
    join(homedir(),process.platform==='darwin'?'Library/Android/sdk':win?'AppData/Local/Android/Sdk':'Android/Sdk');
  const platform=await latest(join(sdk,'platforms'),/^android-\d+$/);
  const tools=await latest(join(sdk,'build-tools'),/^\d+\.\d+\.\d+$/);
  const androidJar=process.env.EVE_ANDROID_JAR||(platform&&join(platform,'android.jar'));
  const aapt=process.env.EVE_AAPT2||(tools&&join(tools,win?'aapt2.exe':'aapt2'));
  const d8=process.env.EVE_D8_JAR||(tools&&join(tools,'lib','d8.jar'));
  if(![androidJar,aapt,d8].every(file=>file&&existsSync(file)))blocked('Android SDK の platforms と build-tools を用意し、ANDROID_HOME を設定してください。');
  await mkdir(join(dir,'dex'));
  await writeFile(join(dir,'AndroidManifest.xml'),manifest);
  const args=['MainActivity.kt','-classpath',androidJar,'-jvm-target','1.8','-include-runtime','-d','game.jar'];
  if(process.env.KOTLIN_HOME) {
    await run('java',['-cp',join(process.env.KOTLIN_HOME,'lib','*'),'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler',
      '-kotlin-home',process.env.KOTLIN_HOME,...args],{timeout:240000});
  } else if(win)blocked('KOTLIN_HOME を設定してください。');
  else await run('kotlinc',args,{timeout:240000});
  await run('java',['-cp',d8,'com.android.tools.r8.D8','--min-api','24','--lib',androidJar,'--output','dex','game.jar'],{timeout:300000});
  const artifact='Eve-unsigned.apk';
  await run(aapt,['link','-I',androidJar,'--manifest','AndroidManifest.xml','-o',artifact]);
  await run('jar',['uf',artifact,'-C','dex','classes.dex']);
  progress('test');
  const {stdout:badging}=await run(aapt,['dump','badging',artifact]);
  if(!badging.includes("launchable-activity: name='com.example.evegame.MainActivity'"))throw Error('EVE_APK_ACTIVITY');
  await mkdir(join(dir,'inspect'));
  await run('jar',['xf',join(dir,artifact),'classes.dex'],{cwd:join(dir,'inspect')});
  const dex=await readFile(join(dir,'inspect','classes.dex'));
  if(!dex.subarray(0,4).equals(Buffer.from('dex\n'))||!dex.includes('Lcom/example/evegame/MainActivity;')||
    !dex.includes('Lcom/example/evegame/EveGameView;')||!dex.equals(await readFile(join(dir,'dex','classes.dex'))))throw Error('EVE_APK_DEX');
  const harness=join(dir,'jvm');
  await mkdir(harness);
  const files=[];
  for(const [name,body] of Object.entries(fixtures)){
    const parts=name.split('.'), type=parts.pop(), file=join(harness,type+'.java');
    await writeFile(file,'package '+parts.join('.')+'; public class '+type+' '+body);
    files.push(file);
  }
  await writeFile(join(harness,'Play.java'),isWorld(genre)?worldTest(genre,spec):test);
  await run('javac',['-proc:none','-d',harness,...files,join(harness,'Play.java')]);
  const {stdout}=await run('java',['-cp',harness+delimiter+'game.jar','com.example.evegame.Play']);
  if(!stdout.includes('EVE_JVM_PASS'))throw Error('EVE_JVM');
  const detail = isWorld(genre)
    ? '未署名APKの起動設定とDEXを検査。JVMでタップ操作、クリア、やり直し、しおりからの再開を確認しました。端末での起動は未確認です。'
    : '未署名APKの起動設定とDEXを検査。JVMでAndroidの画面部品を代用し、操作・クリア・再開を2周確認しました。端末での起動は未確認です。';
  return {artifact,level:'logic',detail};
}
