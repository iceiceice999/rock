import type { StoryAccess } from './eve-story-cloud.ts';
import { directStory, imageBrief } from './eve-story-director.ts';
import type { Story } from './eve-studio.ts';
import { comic, importDrawing, loadDrawings, png, record, recordingFormat, type Drawings } from './eve-studio-render.ts';

export type StoryOutput = { page:Blob; video?:Blob; ext?:string; model:string; painted:boolean };
export async function buildStory(input:string, settings:Pick<Story,'destination'|'format'>, options:{
  signal:AbortSignal; cloud?:StoryAccess; allowSetup:boolean; code:string; progress:(s:string)=>void;
  preview:(story:Story,drawings:Drawings,model:string)=>void;
}) {
  const {signal,progress,code}=options;
  if (options.cloud) progress('エヴァが無料クラウドで台本を作っています…');
  const {story,model}=options.cloud ? await (await import('./eve-story-cloud.ts')).cloudStory(input,settings,options.cloud,signal) : await directStory(input,settings.destination,settings.format,signal,progress,options.allowSetup);
  signal.throwIfAborted();
  if (code) {
    const { paintStoryFrame }=await import('./eve-story-painter.ts');
    for (const [i,panel] of story.panels.entries()) {
      signal.throwIfAborted();
      progress('このPCの画像モデルで原画を作っています　'+(i+1)+' / '+story.panels.length);
      const file=await paintStoryFrame(code,imageBrief(input,panel),signal);
      signal.throwIfAborted();
      panel.image=await importDrawing(file);
    }
  }
  const drawings=await loadDrawings(story.panels);
  signal.throwIfAborted();
  const page=document.createElement('canvas');
  comic(page,story.panels,drawings);
  const result:StoryOutput={page:await png(page),model,painted:!!code};
  signal.throwIfAborted();
  options.preview(story,drawings,model);
  const format=recordingFormat();
  if (format) {
    const total=story.panels.reduce((a,b)=>a+b.seconds,0);
    result.ext=format.ext;
    result.video=await record(story.panels,drawings,signal,seconds=>progress('漫画を書き出しました。動画を作成中　'+Math.floor(seconds)+' / '+total+'秒'));
  }
  signal.throwIfAborted();
  return result;
}
