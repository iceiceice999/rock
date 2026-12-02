import test from 'node:test';
import assert from 'node:assert/strict';
import { noahMotionRouteKey, noahRouteMotion, noahSharedTransform, noahRegistrationStep } from '../lib/noah-motion.ts';

test('search, pagination and polling changes do not restart navigation motion', () => {
  assert.equal(noahMotionRouteKey('/noah', new URLSearchParams('q=one&cursor=123')), noahMotionRouteKey('/noah', new URLSearchParams('q=two&cursor=456')));
  assert.notEqual(noahMotionRouteKey('/noah/saved', new URLSearchParams('tab=boards')), noahMotionRouteKey('/noah/saved', new URLSearchParams('tab=results')));
  assert.notEqual(noahMotionRouteKey('/noah/ready/agent', new URLSearchParams('id=a')), noahMotionRouteKey('/noah/ready/agent', new URLSearchParams('id=b')));
});
test('motion follows route meaning rather than always sliding', () => {
  assert.equal(noahRouteMotion('/noah', '/noah/ready/agent', '/noah?', '/noah/ready/agent?id=a', false), 'push');
  assert.equal(noahRouteMotion('/noah', '/noah/profile', '/noah?', '/noah/profile?', false), 'zoom');
  assert.equal(noahRouteMotion('/noah/manage/work', '/noah/manage/work', '/noah/manage/work?view=saved', '/noah/manage/work?view=activity', false), 'tab');
  assert.equal(noahRouteMotion('/noah/ready/agent', '/noah', 'a', 'b', true), 'crossfade');
  assert.equal(noahRouteMotion('/noah/ready/agent', '/noah/ready/agent', '/noah/ready/agent?id=a', '/noah/ready/agent?id=b', false), 'crossfade');
});
test('shared geometry avoids missing, offscreen, tiny or corrupt rectangles', () => {
  const viewport = { width: 390, height: 844 };
  const source = { left: 20, top: 150, width: 160, height: 100 };
  const target = { left: 0, top: 50, width: 390, height: 240 };
  assert.match(noahSharedTransform(source, target, viewport), /^translate\(.+\) scale\(.+\)$/);
  assert.equal(noahSharedTransform({ ...source, width: 0 }, target, viewport), null);
  assert.equal(noahSharedTransform({ ...source, top: 900 }, target, viewport), null);
  assert.equal(noahSharedTransform({ ...source, left: NaN }, target, viewport), null);
  assert.equal(noahSharedTransform(source, { ...target, top: -900 }, viewport), null);
});
test('registration progress never calls an unknown or failed receipt completed', () => {
  assert.equal(noahRegistrationStep(undefined, false, undefined), 1);
  assert.equal(noahRegistrationStep(undefined, true, 'running'), 2);
  assert.equal(noahRegistrationStep(undefined, true, 'needs_user'), 2);
  assert.equal(noahRegistrationStep(undefined, true, 'unknown'), 2);
  assert.equal(noahRegistrationStep(undefined, true, 'failed'), 2);
  assert.equal(noahRegistrationStep('pending', false, undefined), 2);
  assert.equal(noahRegistrationStep(undefined, true, 'completed'), 3);
  assert.equal(noahRegistrationStep('ready', false, undefined), 3);
});
