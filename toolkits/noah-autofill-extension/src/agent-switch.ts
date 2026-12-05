import { getSettings, pageAutofillEnabled, setSettings, type ExtensionSettings } from './storage.ts';

export function showAgentState(button: HTMLButtonElement, enabled: boolean): void {
  button.setAttribute('aria-checked', String(enabled));
  button.querySelector('span')!.textContent = enabled ? 'ON' : 'OFF';
}

export function createAgentSwitch(settings: ExtensionSettings, changed?: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'toggle';
  button.className = 'switch agent-switch';
  button.setAttribute('role', 'switch');
  button.setAttribute('aria-label', 'Nöah 登録Agent');
  const logo = document.createElement('img');
  logo.src = 'icon.png';
  logo.alt = '';
  button.appendChild(logo);
  button.appendChild(document.createElement('span'));
  showAgentState(button, pageAutofillEnabled(settings));
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const current = await getSettings();
      if (!current.consented) return;
      const next = await setSettings({ enabled: !pageAutofillEnabled(current), globalAutofillConsent: true });
      showAgentState(button, pageAutofillEnabled(next));
      changed?.();
    } finally {
      button.disabled = false;
    }
  });
  return button;
}
