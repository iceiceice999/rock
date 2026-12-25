'use client';

import { createContext, createElement, useContext, type ReactNode } from 'react';

/** 解約の操作が開いているか。サーバーの頁が設定から決めて渡す。渡されない所では閉じていて、通信もしない。 */
const EsimCancellationOpen = createContext(false);

export function EsimCancellationProvider({ open, children }: { open: boolean; children: ReactNode }) {
  return createElement(EsimCancellationOpen.Provider, { value: open }, children);
}

export const useEsimCancellationAvailable = () => useContext(EsimCancellationOpen);
