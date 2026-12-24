import { readFileSync } from 'node:fs';
import { connect, random, specimen } from './medium.mjs';
import { discover, HORIZON, program, readError } from './discovery.mjs';
import { decide, SIZE, train } from './policy.mjs';

// Separate validation flashes from the future test stream. Rehearse both
// cue signs before committing the real cue. Try another port on failure.
function rehearse(port, fit, weights) {
  let hits = 0;
  for (const cue of [-0.55, 0.55]) {
    program(port, fit, [...weights, cue]);
    port.wait(HORIZON);
    for (let i = 0; i < 40; i++) {
      const flash = (i - 19.5) / 20;
      hits += Number(decide(port, fit.scale, flash) === ((cue > 0) === (flash > 0)));
    }
  }
  return hits / 80;
}

function transfer({ seeds, cue, candidates }, table) {
  const ports = candidates.map(({ seed, kind }) => specimen(kind, seed, SIZE, table));
  const profiles = ports.map((device, index) => {
    const port = connect(device);
    return { index, port, ...discover(port) };
  });
  const ranked = profiles.filter(p => p.fit).sort((a, b) => a.cost - b.cost);
  let handoff = null;
  for (const seed of seeds) {
    if (!ranked.length) break;
    const weights = train(random(seed));
    for (const profile of ranked) {
      const { port, fit, index } = profile;
      profile.rehearsal = rehearse(port, fit, weights);
      if (profile.rehearsal < 0.95) {
        profile.reason = 'policy_mismatch';
        continue;
      }
      const values = [...weights, cue];
      program(port, fit, values);
      profile.writeError = readError(port, fit, values);
      if (profile.writeError > 0.065) {
        profile.reason = 'readback_failed';
        continue;
      }
      delete profile.reason;
      // Only the simulator snapshot and one common read gain survive.
      // No cue, curve, training samples or digital weights in the controller.
      const { cells, noise } = ports[index];
      const stored = cells.map(({ offset, state, loss, drift }) => ({ offset, state, loss, drift }));
      handoff = { index, scale: fit.scale, device: { cells: stored, noise } };
      break;
    }
    if (handoff) break;
  }
  return {
    profiles: profiles.map(({ port: _port, fit, ...p }) => ({ ...p, width: fit?.width })),
    handoff,
  };
}

const input = JSON.parse(readFileSync(0, 'utf8'));
process.stdout.write(JSON.stringify(input.requests.map(req => transfer(req, input.table))));
