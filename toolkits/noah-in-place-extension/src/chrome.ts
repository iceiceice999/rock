import type { NoahInPlaceMakeStore } from '../../../lib/noah-in-place-make.ts';

type Tab = { id?: number; windowId: number; url?: string; active: boolean };
type Sender = { id?: string; url?: string; origin?: string; tab?: Tab };
type MessageListener = (message: unknown, sender: Sender, respond: (value: unknown) => void) => boolean | void;

export const chrome = (globalThis as unknown as { chrome: BrowserChrome }).chrome;

interface BrowserChrome {
  runtime: {
    id: string;
    getURL(path: string): string;
    onInstalled: { addListener(listener: () => void): void };
    onStartup: { addListener(listener: () => void): void };
    onMessage: { addListener(listener: MessageListener): void };
    /** manifest の externally_connectable（https://avoado.si/*）の頁からの求め。 */
    onMessageExternal: { addListener(listener: MessageListener): void };
    sendMessage<T>(message: unknown): Promise<T>;
  };
  action: { onClicked: { addListener(listener: (tab: Tab) => void): void } };
  sidePanel: {
    setPanelBehavior(behavior: { openPanelOnActionClick: boolean }): Promise<void>;
    open?(options: { windowId: number }): Promise<void>;
  };
  windows: { getCurrent(): Promise<{ id?: number }> };
  tabs: {
    get(id: number): Promise<Tab>;
    create(options: { url: string }): Promise<Tab>;
    sendMessage(id: number, message: unknown, options: { documentId: string }): Promise<unknown>;
    onUpdated: { addListener(listener: (id: number, changes: { url?: string; status?: string }) => void): void };
    onRemoved: { addListener(listener: (id: number) => void): void };
    onActivated: { addListener(listener: (info: { tabId: number; windowId: number }) => void): void };
  };
  scripting: {
    executeScript<T>(options: {
      target: { tabId: number; documentIds?: string[] };
      files: string[];
    }): Promise<Array<{ documentId?: string; result?: T }>>;
  };
  storage: { local: { set(items: Record<string, unknown>): Promise<void> }; session: NoahInPlaceMakeStore };
}
