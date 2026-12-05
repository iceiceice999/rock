'use client';
/**
 * 棚が誰にでも開いているか（ホームの最初の列を出すか。task 126 の 3.2）。サーバーの Noah の外枠（app/noah/layout.tsx）が、環境変数から決めて渡す。
 * 渡されていない所（Noah の外の入口・画面の試験）は、閉じている。閉じている間、ホームは棚を読みに行かない。
 */
import { createContext, useContext, type ReactNode } from 'react';

const NoahShelfOpen = createContext(false);

export function NoahShelfOpenProvider({ open, children }: { open: boolean; children: ReactNode }) {
  return <NoahShelfOpen.Provider value={open}>{children}</NoahShelfOpen.Provider>;
}
export const useNoahShelfOpen = () => useContext(NoahShelfOpen);
