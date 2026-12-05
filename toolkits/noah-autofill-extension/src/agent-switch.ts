import { connectedAgentsURL, readAgentPower, setAgentPower } from './agent-power.ts';
import { chrome } from './chrome.ts';
import { getSettings, pageAutofillEnabled, setSettings, type ExtensionSettings } from './storage.ts';

export function showAgentState(button: HTMLButtonElement, enabled: boolean): void {
  button.setAttribute('aria-checked', String(enabled));
  button.querySelector('span')!.textContent = enabled ? 'ON' : 'OFF';
}

export function createAgentSwitch(settings: ExtensionSettings, changed?: () => void): { button: HTMLButtonElement; report: HTMLParagraphElement } {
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
  const report = document.createElement('p');
  report.className = 'muted agent-power-status';
  report.setAttribute('aria-live', 'polite');
  report.hidden = true;

  const display = async (current: ExtensionSettings) => {
    const localOn = pageAutofillEnabled(current);
    button.setAttribute('aria-label', current.agentPowerScope ? 'NöahのAgentを一括切り替え' : 'Nöah 登録Agent');
    if (!current.agentPowerScope) {
      showAgentState(button, localOn);
      return;
    }
    report.hidden = false;
    report.textContent = '接続したAgentの状態を確認中…';
    button.disabled = true;
    try {
      const remoteOn = !(await readAgentPower(current.agentPowerScope)).paused;
      showAgentState(button, localOn || remoteOn);
      report.textContent = localOn === remoteOn
        ? (remoteOn ? '接続したAgentはオン' : '接続したAgentはオフ')
        : (remoteOn ? '接続したAgentのみオン' : '登録Agentのみオン');
    } catch {
      showAgentState(button, localOn);
      report.textContent = '接続したAgentの状態を確認できません。Nöahのアカウントを確認してください。';
    } finally {
      button.disabled = false;
    }
  };

  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const current = await getSettings();
      if (!current.consented) return;
      const remote = current.agentPowerScope ? await readAgentPower(current.agentPowerScope) : undefined;
      const turnOn = !(pageAutofillEnabled(current) || (remote && !remote.paused));
      if (remote) await setAgentPower(remote, !turnOn);
      const next = await setSettings({ enabled: turnOn, globalAutofillConsent: true });
      showAgentState(button, pageAutofillEnabled(next));
      if (remote) report.textContent = turnOn ? '接続したAgentはオン' : '接続したAgentはオフ';
      changed?.();
    } catch {
      report.hidden = false;
      report.textContent = '一括切り替えを確認できませんでした。Nöahに接続し直して再試行してください。';
    } finally {
      button.disabled = false;
    }
  });
  void display(settings);
  return { button, report };
}

export function createAgentManagement(settings: ExtensionSettings, refresh: () => void): HTMLButtonElement {
  const action = document.createElement('button');
  action.type = 'button';
  action.id = 'connected-agents';
  action.textContent = settings.agentPowerScope ? '接続したAgentを見る' : '接続したAgentも管理';
  action.addEventListener('click', async () => {
    action.disabled = true;
    try {
      if (settings.agentPowerScope) {
        await chrome.tabs.create({ url: connectedAgentsURL, active: true });
      } else {
        const state = await readAgentPower();
        await setSettings({ agentPowerScope: state.ownerScope });
        refresh();
      }
    } catch {
      action.textContent = '接続を確認できません。再試行';
    } finally {
      action.disabled = false;
    }
  });
  return action;
}
