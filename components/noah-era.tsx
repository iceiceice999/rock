'use client';
/**
 * 画面の時代（lib/noah-era.ts）を殻に渡す。切り替えが開いているか（splitOpen）と、有料か（paid）は、サーバーの外枠（app/noah/layout.tsx）が渡す。
 * 渡されていない所（Noah の外の入口・画面の試験）は、閉じていて、全員 2027（今の画面）。
 */
import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { noahEra, NOAH_ERA_STORAGE_KEY, parseNoahEra, type NoahEra } from '@/lib/noah-era';

const NoahEraOptions = createContext<{ splitOpen: boolean; paid: boolean }>({ splitOpen: false, paid: false });
export function NoahEraProvider({ splitOpen, paid, children }: { splitOpen: boolean; paid: boolean; children: ReactNode }) {
  return <NoahEraOptions.Provider value={{ splitOpen, paid }}>{children}</NoahEraOptions.Provider>;
}
function savedEra(): string | null {
  try { return sessionStorage.getItem(NOAH_ERA_STORAGE_KEY); } catch { return null; }
}
/** 今の時代。?era= で選んだ値は sessionStorage に入れ、同じタブの中では、ページを移っても続く。 */
export function useNoahEra(param: string | null): NoahEra {
  const options = useContext(NoahEraOptions);
  const chosen = parseNoahEra(param);
  useEffect(() => {
    if (!chosen) return;
    try { sessionStorage.setItem(NOAH_ERA_STORAGE_KEY, chosen); } catch { /* 保存できなくても、この画面では選んだ値を使う。 */ }
  }, [chosen]);
  // 最初の描画（サーバーと同じ）では保存先を読まない。描いた後に読み直す（その前の印は、html の data-noah-era が先に付けている）。
  const saved = useSyncExternalStore(() => () => {}, savedEra, () => null);
  return noahEra({ param, saved, ...options });
}
