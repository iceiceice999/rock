import { shoppingList, compareJobs, jobs } from './tasks.mjs';

const el = id => document.getElementById(id);
const memo = el('memo');
const list = el('list');
const checked = new Set();

el('size').onclick = event => {
  const large = document.documentElement.classList.toggle('large');
  event.currentTarget.setAttribute('aria-pressed', String(large));
  event.currentTarget.textContent = large ? '標準の文字' : '文字を大きく';
};

function edit() {
  el('result').hidden = true;
  el('editor').hidden = false;
  el('error').textContent = '';
  memo.focus();
}

function updateCount() {
  const left = list.childElementCount - checked.size;
  el('remaining').textContent = left ? 'あと ' + left + ' 品' : '全部そろいました';
}

function organize() {
  let data;
  try {
    data = shoppingList(memo.value);
  } catch (error) {
    el('error').textContent = error.message;
    memo.focus();
    return;
  }
  list.replaceChildren();
  for (const item of checked) if (!data.items.includes(item)) checked.delete(item);
  for (const item of data.items) {
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = checked.has(item);
    box.onchange = () => {
      if (box.checked) checked.add(item);
      else checked.delete(item);
      updateCount();
    };
    const name = document.createElement('span');
    name.textContent = item;
    label.append(box, name);
    list.append(label);
  }
  updateCount();
  el('repeat').textContent = data.repeats ? '重なった ' + data.repeats + ' 行をまとめました。' : '重なった品物はありません。';
  el('editor').hidden = true;
  el('result').hidden = false;
  el('remaining').focus();
}

el('make').onclick = organize;
el('sample').onclick = () => {
  if (memo.value.trim()) return;
  memo.value = '牛乳\n食パン\n卵\n牛乳';
  organize();
};
memo.oninput = () => {
  el('error').textContent = '';
  el('sample').hidden = Boolean(memo.value.trim());
};
el('edit').onclick = edit;
el('clear').onclick = () => {
  if (memo.value && !confirm('このメモと買った印を消しますか？')) return;
  memo.value = '';
  list.replaceChildren();
  checked.clear();
  el('sample').hidden = false;
  edit();
};
for (const job of jobs) {
  const item = document.createElement('li');
  item.textContent = job;
  el('jobs').append(item);
}
el('try').onclick = () => {
  const result = el('compared');
  const pairs = compareJobs();
  result.textContent = pairs.length
    ? pairs.map(([a, b]) => a + '番と' + b + '番の仕事内容が似ています。').join('') + 'この端末で見比べました。'
    : '似た募集はありません。';
};
