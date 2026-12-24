import { interpolate } from './table.mjs';

// Dimensionless, independent analogue cells. Only the simulator owns the
// constitutive law, drift, noise source and raw cell states.
export function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function specimen(kind, seed, size, table) {
  if (kind === 'table') {
    const cells = Array.from({ length: size }, () => ({ offset: 0, state: 0, drift: 0 }));
    return { cells, kind, noise: 0, seed, table };
  }
  const r = random(seed);
  const polarity = r() < 0.5 ? -1 : 1;
  const base = 0.8 + r() * 1.3;
  const rate = 0.4 + 6 * r();
  const cells = Array.from({ length: size }, () => ({
    offset: (r() - 0.5) * 0.12,
    gain: polarity * base * (0.85 + 0.3 * r()),
    curve: 1.2 + 1.8 * r(),
    rate: rate * (0.8 + 0.4 * r()),
    loss: kind === 'leaky' ? 0.15 + r() * 0.5 : 0.0001 + 0.0006 * r(),
    state: 0,
  }));
  return { cells, kind, noise: kind === 'unstable' ? 0.24 : 0.0015, seed: seed ^ 0xade };
}

function response(kind, x, k) {
  switch (kind) {
    case 'saturating': return Math.tanh(k * x);
    case 'elastic': return x * (1 + k * x * x) / (1 + k);
    case 'asymmetric': return Math.expm1(k * x / 2) / k;
    case 'inert': return 0;
    case 'leaky':
    case 'unstable': return x;
    default: throw new RangeError('Unknown simulator model');
  }
}

// The controller receives only this port. Programming overwrites a cell;
// the other cells are not disturbed. Reads sum signed differential signals.
export function connect(device) {
  const { cells, kind, noise } = device;
  const r = random(device.seed);
  return Object.freeze({
    size: cells.length,
    write(i, drive, width) {
      if (!Number.isFinite(drive) || Math.abs(drive) > 1 ||
          !Number.isInteger(width) || width < 1 || width > 16) {
        throw new RangeError('Pulse outside simulation bounds');
      }
      const c = cells[i];
      if (kind === 'table') {
        Object.assign(c, interpolate(device.table, drive, width));
        return;
      }
      const fraction = -Math.expm1(-width / c.rate);
      c.state = c.gain * fraction * response(kind, drive, c.curve);
    },
    wait(ticks) {
      if (!Number.isInteger(ticks) || ticks < 0) throw new RangeError('Invalid delay');
      for (const c of cells) {
        if (c.drift !== undefined) c.state += c.drift * ticks;
        else c.state *= Math.exp(-ticks * c.loss);
      }
    },
    read(start, inputs) {
      let sum = 0;
      for (let j = 0; j < inputs.length; j++) {
        const c = cells[start + j];
        sum += inputs[j] * (c.offset + c.state + noise * (2 * r() - 1));
      }
      return sum;
    },
  });
}
