import { SIZE } from './policy.mjs';

export const HORIZON = 32;
const WIDTHS = [1, 4, 16];
const GRID = 24;
const TOLERANCE = 0.065;

function measured(port, i) {
  const y = port.read(i, [1]);
  if (!Number.isFinite(y)) throw new Error('non_finite_read');
  return y;
}

function sample(port, x, width) {
  const cells = Array.from({ length: SIZE }, (_, i) => i);
  for (const i of cells) port.write(i, x, width);
  return cells.map(i => [measured(port, i), x]);
}

// Invert the measured curve separately for every address. A decreasing
// response is usable, as long as the requested outputs are reachable.
function encode(curve, target) {
  const k = curve.findIndex(([y]) => y >= target);
  if (k < 1) throw new Error('outside_measured_range');
  const [low, x0] = curve[k - 1];
  const [high, x1] = curve[k];
  return x0 + (target - low) / (high - low) * (x1 - x0);
}

export function program(port, fit, values) {
  if (values.length !== SIZE || values.some(x => !Number.isFinite(x) || Math.abs(x) > 1)) {
    throw new Error('invalid_state');
  }
  const drives = values.map((v, i) => encode(fit.curves[i], fit.scale * v));
  drives.forEach((x, i) => port.write(i, x, fit.width));
}

export function readError(port, fit, values) {
  return Math.max(...values.map((x, i) => Math.abs(measured(port, i) / fit.scale - x)));
}

// No family identifiers, constitutive law, parameters, test labels or
// simulator state cross this boundary. All trials are destructive on virtual cells.
export function discover(port) {
  const trials = [];
  try {
    if (port.size < SIZE) throw new Error('insufficient_cells');
    let best;
    for (const width of WIDTHS) {
      const trial = { width };
      trials.push(trial);
      const ends = [-1, 1].map(x => {
        const instant = sample(port, x, width);
        port.wait(HORIZON);
        const later = instant.map((_, i) => measured(port, i));
        return { instant, later };
      });
      const [a, b] = ends;
      const scale = 0.85 * Math.min(...a.instant.map(([y], i) => {
        const z = b.instant[i][0];
        return Math.min(Math.max(y, z), -Math.min(y, z));
      }));
      if (scale < 0.12) {
        trial.reason = 'weak_response';
        continue;
      }
      trial.scale = scale;
      trial.drift = Math.max(...ends.flatMap(end =>
        end.instant.map(([y], i) => Math.abs(y - end.later[i]) / scale)));
      if (trial.drift > 0.18) {
        trial.reason = 'unstable_response';
        continue;
      }

      const curves = a.instant.map((point, i) => [point, b.instant[i]]);
      for (let k = 1; k < GRID; k++) {
        sample(port, 2 * k / GRID - 1, width).forEach((point, i) => curves[i].push(point));
      }
      for (const curve of curves) curve.sort(([y], [z]) => y - z);
      const fit = { width, scale, curves };
      // New values, not the drive grid. Check immediately, halfway and at expiry.
      let error = 0;
      for (let step = 0; step < 5; step++) {
        const values = curves.map((_, i) => Math.sin(1.7 * i + 2.1 * step));
        program(port, fit, values);
        for (const delay of [0, HORIZON / 2, HORIZON / 2]) {
          port.wait(delay);
          error = Math.max(error, readError(port, fit, values));
        }
      }
      trial.error = error;
      if (error > TOLERANCE) {
        trial.reason = 'inaccurate_write';
        continue;
      }
      const cost = error + 0.0005 * width;
      if (!best || cost < best.cost) best = { fit, cost, error };
    }
    if (!best) return { trials, reason: trials.at(-1).reason };
    return { trials, ...best };
  } catch (error) {
    return { trials, reason: error.message };
  }
}
