export function accountForm(
  signal: AbortSignal,
  note: HTMLElement,
  signedIn: () => void,
) {
  const form = document.createElement('form');
  form.method = 'post';
  const field = (label: string, type: string, autocomplete: string) => {
    const input = document.createElement('input');
    input.type = type;
    input.required = true;
    input.setAttribute('autocomplete', autocomplete);
    input.setAttribute('aria-label', label);
    input.placeholder = label;
    form.appendChild(input);
    return input;
  };
  const handle = field('avokado ユーザーID', 'text', 'username');
  const password = field('パスワード', 'password', 'current-password');
  const submit = document.createElement('button');
  submit.className = 'btn go';
  submit.textContent = 'avokadoでログイン';
  form.appendChild(submit);
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    try {
      const response = await fetch('/api/os/access', {
        method: 'POST',
        credentials: 'same-origin',
        redirect: 'error',
        cache: 'no-store',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'password',
          mode: 'login',
          handle: handle.value.trim(),
          password: password.value,
        }),
      });
      if (
        !response.ok ||
        !((await response.json()) as { signedIn?: boolean }).signedIn
      ) {
        note.textContent =
          response.status === 429
            ? '時間をおいてお試しください。'
            : 'ログインできません。既存のユーザーIDとパスワードを確認してください。';
        return;
      }
      if (!signal.aborted) signedIn();
    } catch {
      if (!signal.aborted)
        note.textContent = '接続できません。もう一度お試しください。';
    } finally {
      password.value = '';
      submit.disabled = false;
    }
  };
  return form;
}
