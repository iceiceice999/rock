import { extractVoiceLines } from './eve-voice-extract.ts';
self.onmessage = ({ data }: MessageEvent<{task:'dates' | 'actions'; text:string}>) => {
  self.postMessage(extractVoiceLines(data.task, data.text));
};
