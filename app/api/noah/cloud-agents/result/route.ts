import { env } from 'cloudflare:workers';
import { database } from '@/lib/fund-store';
import { createNoahCloudResultApi } from '@/lib/noah-cloud-api';
import { eveStepShadowHook } from '@/lib/eve-step-shadow-server';
import { noahNeuronMeter } from '@/lib/noah-neuron-server';
export const POST = (request: Request) => {
  const db = database();
  return createNoahCloudResultApi({ db, receiptKey: (env as unknown as { NOAH_CLOUD_KEY?: string }).NOAH_CLOUD_KEY, stepShadow: eveStepShadowHook(db), neurons: noahNeuronMeter() ?? undefined })(request);
};
