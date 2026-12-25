'use client';
/**
 * 1 回押しで作る流れが開いているか。サーバーの Noah の外枠（app/noah/layout.tsx）が、環境変数から決めて渡す。
 * 渡されていない所（Noah の外の入口・画面の試験）は、閉じている。閉じている間は、今までの動きのまま。
 */
import { createContext, useContext, type ReactNode } from 'react';

/** ready は、確かめた型の一覧を読んで「すぐ使える」を出してよいか（設定 EVE_MAKE_READY。W-eve-search-to-build-3）。渡されない時は、閉じている。 */
export type EveOneTap = { open: boolean; extensionId: string | null; ready?: boolean };
const Context = createContext<EveOneTap>({ open: false, extensionId: null });

export function EveOneTapProvider({ value, children }: { value: EveOneTap; children: ReactNode }) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export const useEveOneTap = () => useContext(Context);
