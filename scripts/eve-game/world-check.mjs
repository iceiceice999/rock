import { createWorld } from '../../lib/eve-game-world.ts';

export function worldSteps(genre, spec) {
  const { nodes, solution } = createWorld(genre, spec);
  let index = 0;
  const steps = solution.map(button => {
    index = nodes[index].next[button];
    return [button, index];
  });
  if (steps.length < 2 || !nodes[index].win || nodes[index].actions[0] !== 'もう一度') {
    throw Error('EVE_WORLD_TEST_ROUTE');
  }
  return steps;
}
