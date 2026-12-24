// A two-input network with four tanh units and a binary output. The last
// coordinate of each row holds its bias. One final cell stores the cue.
export const HIDDEN = 4;
export const WEIGHTS = HIDDEN * 3 + HIDDEN + 1;
export const SIZE = WEIGHTS + 1;
const LIMIT = 6;
const bound = x => Math.max(-LIMIT, Math.min(LIMIT, x));

export function train(r) {
  const w = Array.from({ length: WEIGHTS }, () => 2 * r() - 1);
  for (let step = 0; step < 14000; step++) {
    const a = 2 * r() - 1;
    const b = 2 * r() - 1;
    const label = Number((a > 0) === (b > 0));
    const inputs = [a, b, 1];
    const h = [];
    const out = 3 * HIDDEN;
    let logit = w[WEIGHTS - 1];
    for (let j = 0; j < HIDDEN; j++) {
      h[j] = Math.tanh(w[3*j] * a + w[3*j+1] * b + w[3*j+2]);
      logit += w[out+j] * h[j];
    }
    const rate = 0.16 * (1 - step / 14000) + 0.003;
    const delta = rate * (label - 1 / (1 + Math.exp(-logit)));
    for (let j = 0; j < HIDDEN; j++) {
      const grad = delta * w[out+j] * (1 - h[j] ** 2);
      for (let k = 0; k < 3; k++) w[3*j+k] = bound(w[3*j+k] + grad * inputs[k]);
      w[out+j] = bound(w[out+j] + delta * h[j]);
    }
    w[WEIGHTS - 1] = bound(w[WEIGHTS - 1] + delta);
  }
  return w.map(x => x / LIMIT);
}

// The destination knows the wiring and numeric range only. Every dot product
// comes from the medium; no digital copy of the trained weights is needed.
export function decide(port, scale, flash) {
  const cue = port.read(WEIGHTS, [1]) / scale;
  const h = [];
  for (let j = 0; j < HIDDEN; j++) {
    h.push(Math.tanh(port.read(3*j, [cue, flash, 1]) * LIMIT / scale));
  }
  return port.read(3 * HIDDEN, [...h, 1]) > 0;
}
