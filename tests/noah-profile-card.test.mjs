import test from 'node:test';
import assert from 'node:assert/strict';
import { NOAH_PROFILE_FIELDS } from '../lib/noah-profile-contract.ts';
import {
  NOAH_CARD_COLOR_VERSION, NOAH_CARD_VERSION, emptyNoahProfileCard, noahCardColor, noahProfileCardView, parseNoahProfileCard,
} from '../lib/noah-profile-card.ts';

const agent = (id, shelf, published = true, owner = 'me') => ({ id, name: `Agent ${id}`, shelf, owner, published });

void test('card is a separate container: registration fields, unknown keys and numbers of results are refused', () => {
  for (const field of Object.keys(NOAH_PROFILE_FIELDS))
    assert.throws(() => parseNoahProfileCard({ making: '道具', [field]: 'x' }), /登録情報/, field);
  for (const key of ['sales', 'users', 'streak', 'rank', 'color'])
    assert.throws(() => parseNoahProfileCard({ [key]: 1 }), /カードに無い項目/, key);
  assert.throws(() => parseNoahProfileCard({ version: 'noah-profile-card/0' }), /版/);
  assert.throws(() => parseNoahProfileCard({ good: ['a', 'b', 'c', 'd'] }), /3つまで/);
  assert.throws(() => parseNoahProfileCard({ making: 'あ'.repeat(121) }), /120文字/);
  assert.throws(() => parseNoahProfileCard({ featured: ['../x'] }), /代表/);
  assert.throws(() => parseNoahProfileCard({ public: 'yes' }), /公開/);
  const card = parseNoahProfileCard({ making: '  家計の  道具 ', good: ['調べる', '調べる', ''], wants: ['献立'], featured: ['agent:a'], public: true });
  assert.deepEqual(card, { version: NOAH_CARD_VERSION, making: '家計の 道具', good: ['調べる'], wants: ['献立'], goal: '', featured: ['agent:a'], public: true });
  assert.deepEqual(parseNoahProfileCard({}), emptyNoahProfileCard());
});

void test('color comes only from published agents, is the same for the same input, and is absent without them', () => {
  assert.equal(noahCardColor([]), null);
  const earn = noahCardColor([agent('a', 'earn')]), learn = noahCardColor([agent('b', 'learn')]), life = noahCardColor([agent('c', 'life')]);
  assert.equal(earn.version, NOAH_CARD_COLOR_VERSION);
  for (const color of [earn, learn, life]) assert.match(color.hex, /^#[0-9a-f]{6}$/);
  assert.equal(new Set([earn.hex, learn.hex, life.hex]).size, 3);
  const hue = (hex) => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  };
  assert.ok(hue(earn.hex) > 40 && hue(earn.hex) < 70, `yellow ${earn.hex}`);
  assert.ok(hue(learn.hex) > 190 && hue(learn.hex) < 240, `blue ${learn.hex}`);
  assert.ok(hue(life.hex) < 20 || hue(life.hex) > 340, `red ${life.hex}`);
  const orange = noahCardColor([agent('a', 'earn'), agent('c', 'life')]);
  assert.ok(hue(orange.hex) > hue(life.hex) % 360 && hue(orange.hex) < hue(earn.hex), `yellow + red is between: ${orange.hex}`);
  // Same counts in another order give the same color; the color does not depend on names or ids.
  const mix = [agent('a', 'earn'), agent('b', 'earn'), agent('c', 'learn')];
  assert.deepEqual(noahCardColor(mix), noahCardColor([...mix].reverse().map((x, i) => ({ ...x, id: `z${i}`, name: 'other' }))));
  assert.deepEqual(noahCardColor(mix).shares, { earn: 2 / 3, learn: 1 / 3, life: 0 });
});

void test('view: other people see only a published card; unpublished agents never color or appear on it', () => {
  const card = parseNoahProfileCard({ making: '家計の道具', good: ['調べる'], featured: ['a', 'secret', 'theirs'] });
  const agents = [agent('a', 'earn'), agent('secret', 'life', false), agent('theirs', 'learn', true, 'someone-else')];
  assert.equal(noahProfileCardView({ owner: 'me', viewer: 'you', displayName: 'のえる', card, agents }), null);
  assert.equal(noahProfileCardView({ owner: 'me', viewer: null, displayName: 'のえる', card, agents }), null);
  const preview = noahProfileCardView({ owner: 'me', viewer: 'me', displayName: 'のえる', card, agents });
  assert.equal(preview.preview, true);
  const shown = noahProfileCardView({ owner: 'me', viewer: 'you', displayName: 'のえる', card: { ...card, public: true }, agents });
  assert.equal(shown.preview, false);
  assert.deepEqual(shown.featured.map(a => a.id), ['a']);
  assert.deepEqual(shown.color, noahCardColor([agents[0]]));
  assert.deepEqual(shown.sections.map(s => [s.key, s.from, s.values]), [['making', 'self', ['家計の道具']], ['good', 'self', ['調べる']]]);
  // Only these parts reach other people; registration details are never an input of the view.
  assert.deepEqual(Object.keys(shown).sort(), ['avatar', 'color', 'displayName', 'featured', 'preview', 'sections']);
  assert.ok(shown.featured.every(a => Object.keys(a).sort().join() === 'id,name,shelf'));
});

void test('an empty card still shows; a person with no published agent has no color', () => {
  const view = noahProfileCardView({ owner: 'me', viewer: 'you', displayName: 'のえる', card: { ...emptyNoahProfileCard(), public: true }, agents: [agent('x', 'earn', false)] });
  assert.deepEqual([view.displayName, view.color, view.sections, view.featured], ['のえる', null, [], []]);
});
