// This process starts only after the source exits. It gets one virtual device
// and new, unlabeled flashes. There is no training, probing or answer key here.
import { readFileSync } from 'node:fs';
import { connect } from './medium.mjs';
import { decide, WEIGHTS } from './policy.mjs';

function run({ device, scale, flashes }, erase) {
  const copy = structuredClone(device);
  if (erase) {
    // Counterfactual: neutralize only the stored signal, retaining read noise.
    const cells = erase === 'cue' ? copy.cells.slice(WEIGHTS) : copy.cells.slice(0, WEIGHTS);
    for (const c of cells) {
      c.state = 0;
      c.offset = 0;
      c.drift = 0;
    }
  }
  const port = connect(copy);
  return flashes.map(flash => {
    port.wait(1);
    return decide(port, scale, flash);
  });
}

const jobs = JSON.parse(readFileSync(0, 'utf8'));
process.stdout.write(JSON.stringify(jobs.map(job => ({
  transferred: run(job),
  noCue: run(job, 'cue'),
  noWeights: run(job, 'weights'),
}))));
