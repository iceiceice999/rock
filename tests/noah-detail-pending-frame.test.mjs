// Agent の詳細を直接開いた時の読み込み中も、詳細と同じ外枠（data-noah-fullscreen-detail）にする。
// 外枠の印が無いと、詳細が出た瞬間に中身が頭の帯の高さだけ上へ動き、がたつき（CLS）になる。
// 2026-12-04 に本番で測った値: PC 0.153・0.056、スマホ 0.069。直した後は、手元で 0.000。
import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';

const frameOf = (view) => view.nodes().find((node) => node.props?.['data-noah-fullscreen-detail'] !== undefined);

void test('direct loads of both agent detail routes wait inside the full-screen detail frame', () => {
  for (const [pathname, search] of [['/noah', '?project=x'], ['/noah/ready/agent', '?id=x']]) {
    const view = screen({ pathname, search }).mount('components/noah-detail-pending.tsx');
    const frame = frameOf(view);
    assert.ok(frame, pathname);
    assert.equal(frame.type, 'main');
    assert.equal(frame.props['aria-busy'], 'true');
    assert.ok(['dark', 'light'].includes(frame.props['data-theme']), '画面と同じ明るさの印を持つ');
    assert.ok(view.nodes(frame).some((node) => node.type === 'output'), '中で、読み込み中を伝える');
  }
});

void test('a detail opened from inside the page (href given) also waits inside the frame', () => {
  const view = screen({ pathname: '/noah' }).mount('components/noah-detail-pending.tsx', { href: '/noah/ready/agent?id=x' });
  assert.ok(frameOf(view));
});

void test('other Noah pages keep the plain page loader, so their own header and layout are untouched', () => {
  for (const pathname of ['/noah', '/noah/saved', '/noah/help', '/noah/agents/new']) {
    const view = screen({ pathname }).mount('components/noah-detail-pending.tsx');
    assert.equal(frameOf(view), undefined, pathname);
    assert.ok(view.nodes().some((node) => node.type === 'output'), pathname);
  }
});
