import test from 'node:test';
import assert from 'node:assert/strict';
import { readStoryboard, validBrief, directorMessages } from '../lib/eve-story-director.ts';
import { handoffBlock, restoreStory } from '../lib/eve-studio.ts';

const sample = {title:'かえり道',place:'platform',time:'night',weather:'snow',prop:'letter',
  first:{line:'まだ持ってたの？',pose:'meet',shot:'wide'},second:{line:'出しそびれたんだ。',pose:'walk',shot:'two'},
  third:{line:'私宛て？',pose:'offer',shot:'detail'},last:{line:'今なら渡せる。',pose:'embrace',shot:'close'}};
const read = (s=sample, seed=123) => readStoryboard(JSON.stringify(s), seed, 'fantia', 'film');

void test('Eve authors individual panels, the filename, and art; the model cannot authorize a destination',()=>{
  const story=read({...sample,destination:'fanza',generated:false,origin:'human',url:'https://example.org'});
  assert.equal(story.destination,'fantia');
  assert.equal(story.generated,true);
  assert.equal(story.origin,'ai');
  assert.equal(story.title,sample.title);
  assert.equal(story.panels[2].art.prop,'letter');
  assert.equal(story.panels[3].art.pose,'embrace');
  assert.equal(story.panels.every(p=>p.art.seed===123),true);
  assert.deepEqual(story.panels.map(p=>p.shot),[0,1,2,3]);
  assert.equal('url' in story,false);
  assert.notDeepEqual(story,read(sample,124));
  assert.match(handoffBlock(story,true,'mp4'),/AI/);
  assert.match(handoffBlock({...story,origin:'human'},true,'mp4'),/AI/);
  assert.equal(handoffBlock({...story,destination:'fanza'},true,'mp4'),'');
});

void test('restoring generated drawings preserves the exact art but does not accept a claim of human origin',()=>{
  const story=read();
  const restored=restoreStory(JSON.stringify({...story,version:1,generated:false,origin:'human',checked:true}));
  assert.equal(restored.generated,true);
  assert.equal(restored.origin,'ai');
  assert.deepEqual(restored.panels.map(p=>p.art),story.panels.map(p=>p.art));
  assert.equal('checked' in restored,false);
  story.panels[0].art.place='https://example.org/';
  assert.throws(()=>restoreStory(JSON.stringify({...story,version:1})));
});

void test('invalid or repeated output fails closed instead of silently filling the four demo panels',()=>{
  assert.throws(()=>read({...sample,second:sample.first,third:sample.first}));
  assert.throws(()=>read({...sample,time:2}));
  assert.throws(()=>read({...sample,first:{...sample.first,pose:'run arbitrary code'}}));
  assert.throws(()=>read({...sample,prop:'https://example.org'}));
  assert.throws(()=>read({...sample,last:{...sample.last,line:'中学生です'}}));
  assert.throws(()=>read({...sample,last:null}));
  assert.throws(()=>readStoryboard('{"title":',123,'local','comic'));
});

void test('a short request alone is provided as input, never chat history, upload authority, or a scripted response',()=>{
  assert.equal(directorMessages('  雨の駅で再会  ').at(-1).content,'雨の駅で再会');
  for (const v of ['','高校生の恋','１７歳の話','実写の人物','a'.repeat(281)]) assert.throws(()=>validBrief(v));
});

import { cloudStory } from '../lib/eve-story-cloud.ts';
import { imageBrief, parseSceneReply } from '../lib/eve-story-director.ts';
import { isStoryBriefAllowed } from '../lib/eve-story-painter.ts';

const requestText='雪の駅で十年ぶりに再会する30代。渡せなかった手紙の話';
const draft='雪の駅|forest|night|rain|ring|待った？|まだ十年だよ。|これ、あの日の手紙。|今度は読むよ。';
const gate={owner:'example',remaining:()=>true,allowed:()=>true,refused:()=>{}};
const settings={destination:'fanza',format:'comic'};
void test('explicit places and props take precedence, and illustrations go only through the paired painter',()=>{
  const story=parseSceneReply(draft,requestText,55,'fanza','comic');
  for (const p of story.panels) {
    assert.equal(p.art.place,'platform');
    assert.equal(p.art.weather,'snow');
    assert.equal(p.art.prop,'letter');
    assert.ok(isStoryBriefAllowed(imageBrief(requestText,p)));
  }
  const second=parseSceneReply(draft,'夕暮れの海辺でカメラを構える',56,'local','film');
  assert.equal(second.panels[0].art.time,'sunset');
  assert.equal(second.panels[0].art.place,'beach');
  assert.equal(second.panels[0].art.prop,'camera');
});
void test('a denied cloud or exhausted budget never sends',async()=>{
  for (const change of [{allowed:()=>false},{remaining:()=>false}]) {
    let called=false;
    await assert.rejects(cloudStory(requestText,settings,{...gate,...change},new AbortController().signal,async()=>{called=true;}));
    assert.equal(called,false);
  }
});
void test('cloud checks ownership, asks for format repair once and never sends any prior artwork, history or pairing code',async()=>{
  let calls=0;
  const result=await cloudStory(requestText,settings,gate,new AbortController().signal,async(url,options)=>{
    assert.equal(url,'/api/noah/eve-chat');
    const body=JSON.parse(options.body);
    assert.equal(body.messages.length,1);
    assert.ok(body.messages[0].content.includes(requestText));
    assert.doesNotMatch(options.body,/data:image|fanza|pairing/i);
    return Response.json({ownerScope:'example',reply:++calls===1?'雪の駅':draft});
  });
  assert.equal(calls,2);
  assert.equal(result.story.panels.length,4);
  assert.equal(result.story.generated,true);
  for(const reply of [{ownerScope:'other',reply:draft},{ownerScope:'example',reply:'申し訳ありませんができません。'}]){
    let count=0;
    await assert.rejects(cloudStory(requestText,settings,gate,new AbortController().signal,async()=>{
      count++;return Response.json(reply);
    }));
    assert.equal(count,1);
  }
});

void test('adult illustration briefs keep their scene and reject age ambiguity or photographic direction',()=>{
  const panel=read().panels[0];
  for(const input of ['架空の成人向け漫画。雪の駅で手紙を渡す','三十歳の二人が駅で別れる話。']) {
    const brief=imageBrief(input,panel);
    assert.equal(isStoryBriefAllowed(brief),true);
    assert.match(brief,/stylized 2D manga/);
    assert.match(brief,/railway platform/);
  }
  for(const input of ['１７歳の登場人物','十七歳の人物','小学生肖像画','a 16 year old character','実写風のモデル'])
    assert.throws(()=>imageBrief(input,panel));
});
