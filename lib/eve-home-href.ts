/** Eve のチャットの住所。avoado.si の入口（lib/os-entry.ts）はブラウザーの最初の部品なので、ほかの物を読み込まない小さな file に分ける。 */
export const EVE_HOME_HREF = '/noah/engineering';
export const EVE_VOICE_HREF = EVE_HOME_HREF + '?eveVoice=1';
export const EVE_VOICE_LAUNCH_KEY = 'eve.voice.launch.v1';

export function eveVoiceLaunch(path: string, standalone: boolean, navigation: string, referred: boolean) {
  if (navigation !== 'navigate' || referred) return false;
  return path === EVE_VOICE_HREF || (standalone && path === EVE_HOME_HREF);
}
