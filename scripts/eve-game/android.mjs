import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { homedir } from 'node:os';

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
  'android.os.SystemClock':'{public static long uptimeMillis(){return 2000L;}}',
  'android.graphics.Canvas':'{}',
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
public class Play {
  static View view;
  static Object field(String name) throws Exception {
    Field f=view.getClass().getDeclaredField(name);
    f.setAccessible(true);return f.get(view);
  }
  static void touch(float x,float y) {if(!view.onTouchEvent(new MotionEvent(x,y)))throw new AssertionError("EVE_TOUCH");}
  static void check(boolean ok){if(!ok)throw new AssertionError("EVE_PROGRESS");}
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
          for(int i=1;i<=3;i++){touch(i%2==1?180:800,220);check((int)field("adventureStep")==i);}
          break;
        case "puzzle":
          List<?> cards=(List<?>)field("cards");
          for(Object key:new LinkedHashSet<>(cards)){
            for(int i=0;i<cards.size();i++)if(key.equals(cards.get(i)))touch(120+190*(i%3),160+120*(i/3));
          }
          for(boolean paired:(boolean[])field("matched"))check(paired);
          break;
        case "rhythm":
          touch(60,50);check((int)field("rhythmHits")==0);
          for(int i=1;i<=goal;i++){touch(300,240);check((int)field("rhythmHits")==i);}
          break;
        default:throw new AssertionError("EVE_GENRE");
      }
      check((boolean)field("cleared"));touch(100,100);check(!(boolean)field("cleared"));
    }
    System.out.println("EVE_JVM_PASS");
  }
}`;
async function latest(dir,pattern){
  const names=await readdir(dir).catch(()=>[]);
  const name=names.filter(n=>pattern.test(n)).sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))[0];
  return name?join(dir,name):undefined;
}
const win=process.platform==='win32';
export async function android({dir,run,blocked,progress}) {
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
      '-kotlin-home',process.env.KOTLIN_HOME,...args]);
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
  await writeFile(join(harness,'Play.java'),test);
  await run('javac',['-proc:none','-d',harness,...files,join(harness,'Play.java')]);
  const {stdout}=await run('java',['-cp',harness+delimiter+'game.jar','com.example.evegame.Play']);
  if(!stdout.includes('EVE_JVM_PASS'))throw Error('EVE_JVM');
  return {artifact,level:'logic',detail:'未署名APKの起動設定とDEXを検査。JVMでAndroidの画面部品を代用し、操作・クリア・再開を2周確認しました。端末での起動は未確認です。'};
}
