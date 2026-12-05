type Tab = { id?: number; url?: string };
type Sender = { id?: string };
type SafariWebExtension = {
  runtime: {
    id: string;
    onMessage: { addListener(handler: (message: unknown, sender: Sender, respond: (response: unknown) => void) => true | void): void };
    sendNativeMessage(applicationId: string, message: unknown): Promise<unknown>;
  };
  scripting: { executeScript(details: { target: { tabId: number }; files: string[] }): Promise<unknown> };
  tabs: {
    query(query: { active: boolean; currentWindow: boolean }): Promise<Tab[]>;
    sendMessage(tabId: number, message: unknown): Promise<unknown>;
    create(details: { url: string }): Promise<unknown>;
  };
};

export const webExtension = (globalThis as unknown as { browser: SafariWebExtension }).browser;
export const noahOrigin = 'https://avoado.si';
export const companionPage = `${noahOrigin}/aries?from=companion`;
export const deviceProfilePath = '/api/noah/profile?view=companion-device';
