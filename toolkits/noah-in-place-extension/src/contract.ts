import type { NoahInPlaceTool } from '../../../lib/noah-in-place-state.ts';

export type HeadingBox = { x: number; y: number; width: number; height: number };
export type PageSnapshot = { title: string; link: string; headings: { text: string; box: HeadingBox }[] };
export type PanelState = { canShare: boolean; tool: NoahInPlaceTool; page?: PageSnapshot; /** 本人が拡張のボタンを押した時の頁が、検索の頁だった時の、検索の言葉。 */ search?: string };
export type PanelRequest = { type: 'context' | 'share' | 'stop'; windowId: number };
export type OfficeUpdate = { type: 'noah-office'; tool: NoahInPlaceTool; boxes: HeadingBox[] };
