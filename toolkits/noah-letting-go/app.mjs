/**
 * Starts the Noah "letting go" agent (手放す物を見分ける) as a local tool on
 * this computer. The Sky Tool SDK writes an owner-only descriptor that the Sky
 * MCP Connector discovers, so Noah can connect from the agent's detail page.
 * The connector asks the person to approve every call (prepare -> confirm ->
 * execute). Reading tools change nothing; moving needs the report the person
 * saw; nothing is ever deleted.
 */
import { pathToFileURL } from 'node:url';
import { createSkyToolApp } from '../sky-tool-sdk/src/index.mjs';
import { AGENT_VERSION, APP_ID, APP_NAME, LOCAL_SERVER_ID, TOOL_NAMES } from './record.mjs';
import { stateDirectory } from './judge.mjs';
import { createJobs } from './jobs.mjs';
import { allowedFolder, expandHome, usualPlaces } from './places.mjs';
import { addFileTools, thingsOpen } from './tools/files.mjs';
import { addDecideTools } from './tools/decide.mjs';
import { addMoveTools } from './tools/move.mjs';
import { addThingTools } from './tools/things.mjs';

export { APP_ID, APP_NAME, LOCAL_SERVER_ID, TOOL_NAMES, allowedFolder, expandHome, usualPlaces };

/** Builds the SDK app. `options` reaches the agent (tests pass a state folder and fakes). */
export function createLettingGoApp({ options = {}, localToolDirectory, logger } = {}) {
  const dir = options.dir ?? stateDirectory();
  const folderOptions = options.folderOptions ?? {};
  const jobs = createJobs({ dir });
  const sky = createSkyToolApp({
    developer: { id: 'avokado', name: 'avokado', supportUrl: 'https://avoado.si/noah' },
    app: {
      id: APP_ID,
      name: APP_NAME,
      version: AGENT_VERSION,
      sourceUrl: 'https://github.com/iceiceice999/rock/tree/main/toolkits/noah-letting-go',
      license: 'RockstarOS code',
    },
    registration: false,
    ...(localToolDirectory ? { localToolDirectory } : {}),
    ...(logger ? { logger } : {}),
  });
  addFileTools(sky, { dir, folderOptions, options, jobs });
  addDecideTools(sky, { dir, folderOptions, options });
  addMoveTools(sky, { dir, folderOptions, options });
  if (thingsOpen(options)) addThingTools(sky, { dir, folderOptions, options });
  sky.jobs = jobs;
  return sky;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const runtime = await createLettingGoApp().start();
  console.error(`${APP_NAME}を起動しました。Noah の詳細で「このPCを接続」を押してください（${runtime.localId}）。`);
  const close = () => {
    void runtime.close().finally(() => process.exit(0));
  };
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
}
