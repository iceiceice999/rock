import type { NoahPinVideo } from './noah-pin-video.ts';
import { noahReadyDetailHref } from './noah-ready-view.ts';

const mediaRoot = '/noah/featured-clips';
const memoryId = 'project-fe39bc2610e52b2b6f77059f22f0a485bc356e083bfcc5ff20263ae6713fe10b';
const memory = { id: memoryId, href: `/noah/discover/agent?id=${memoryId}&firstJob=memory` };

function registryAgent(name: string) {
  const id = `mcp-registry:${name}`;
  return { id, href: noahReadyDetailHref(id) };
}

type FeaturedClip = {
  title: string;
  titleEn: string;
  agent?: { id: string; href: string };
  video: NoahPinVideo;
};

function clip(title: string, titleEn: string, asset: string, seconds: number, sourceUrl: string, agent?: FeaturedClip['agent']): FeaturedClip {
  return {
    title, titleEn, agent,
    video: {
      url: `${mediaRoot}/${asset}.mp4`, poster: `${mediaRoot}/${asset}.jpg`,
      width: 360, height: 480, seconds, source: 'higgsfield',
      sourceId: sourceUrl.slice(sourceUrl.lastIndexOf('/') + 1), sourceUrl, ai: true,
    },
  };
}

export const NOAH_HOME_VIDEO_PINS = [
  clip('雲の上の浮島', 'Islands above the clouds', 'f019f784e16eb9290aa320f4d6b9fcd5', 6.58,
    'https://d2ol7oe51mr4n9.cloudfront.net/content_user_id/e515cc57-9734-426d-99b0-bfa365cc90dd.mp4'),
  clip('メモの中の関係を整理する', 'Organize connections in your notes', 'd9f75bd4c13a1d272fcb47b810713ea6', 7,
    'https://d8j0ntlcm91z4.cloudfront.net/user_3D00MN1ElBF87cUqtkMPC8yWaty/d626fa86-36fa-403a-9394-837060fb391f_hs_wm.mp4', memory),
  clip('写真を動かす', 'Animate your photos', '46f0c144819d1e195ea35ddab5b29c1c', 7.21,
    'https://static.higgsfield.ai/header-v3/genjutsu-video-v1-120.mp4', registryAgent('ai.aiphotoanimator/photo-animator')),
  clip('条件に合う車を探す', 'Find a car that fits', '793f9f0cdc680d3edcde0aa4a4eb078d', 7,
    'https://d8j0ntlcm91z4.cloudfront.net/user_3DgH8zZ7H7xieJnKMyo5N4NA9ge/hf_20260828_132351_79618fbd-cc98-4ee0-ae44-cb79da5349f3.mp4', registryAgent('ai.carfinity/marketplace')),
  clip('スキー場に近い宿を探す', 'Find a hotel near the slopes', '8fd2b62a03c4ee2f44f016ac93e0d4a0', 7.5,
    'https://static.higgsfield.ai/seedance-2.5/v2/examples/example-916.mp4', registryAgent('ai.entityindex/entityindex')),
  clip('曲から映像を作る', 'Make a video from a song', '02a12bfa6c6993794060aefd7a244e98', 7,
    'https://d8j0ntlcm91z4.cloudfront.net/user_320bUtdC5TyGJFaK5RXMfgPPBTP/601e5463-f04d-47da-a342-e4ab67c191cf_hs_wm.mp4', registryAgent('ai.compeller/compel')),
  clip('街の天気を調べる', 'Check the weather', '721f4f99b2ffa09af762125f14e9d855', 7.42,
    'https://d8j0ntlcm91z4.cloudfront.net/user_3Gp2FcPmxJHf1Z3azzdt5HQNNZs/038e817f-b33f-4de5-8463-a7496d4a8134_hs_wm.mp4', registryAgent('ai.bittuitive.api/bittuitive')),
  clip('海辺の街のバス停', 'A bus stop by the sea', '08f8837e27528c0a41035f0cf1d512a1', 6.58,
    'https://d8j0ntlcm91z4.cloudfront.net/user_3HrUZEqvogBOowmw1C0BIb3oNDN/hf_20260814_002238_83054aec-92b9-4efe-b015-6c33e4bd7ba3_wm3.mp4'),
  clip('スープに沈む麺', 'Noodles in the broth', 'fd7182f9778b01339761ef2cadfcbb8a', 6.79,
    'https://d8j0ntlcm91z4.cloudfront.net/user_3EaDbQVJKoYYE3vKEY5HW3UfwVC/caf02d06-5a28-429c-b9ed-7af9ee4f020c_hs_wm.mp4'),
  clip('足元に寄ってくる猫', 'A cat comes closer', '8f82e74f6f68733a9c9e4e38b38560f8', 6.42,
    'https://d8j0ntlcm91z4.cloudfront.net/user_2zf21T1yxsM59ut63xtIaSPYmOr/e88f6ef0-6d23-4ba0-b353-01e005a306ac_hs_wm.mp4'),
  clip('牧場のバケツ', 'A bucket on the farm', '78e16a14ddd636ff2e5557337c7a5453', 6.79,
    'https://d8j0ntlcm91z4.cloudfront.net/user_33NcYKn9HqIV0wK6Yu5jeCQjGUU/ff72e857-8623-4d19-b011-5d225154c6b7_hs_wm.mp4'),
  clip('流れる銀色の質感', 'Flowing silver', '8debe316c8cce8eeb5ef48ab5e97d072', 6.79,
    'https://static.higgsfield.ai/header-v3/create-video-v7-120.mp4'),
  clip('地球の上を飛ぶ機体', 'A spacecraft over Earth', '3ef49c32c50e0338a86a9a50ce54f669', 6.79,
    'https://static.higgsfield.ai/seedance-2.5/v2/showcase/showcase-2.mp4'),
];
