import { createEveLearningApi } from '@/lib/eve-learning-api';
import { eveLearningDependencies } from '@/lib/eve-learning-server';
export const GET = (request: Request) => createEveLearningApi(eveLearningDependencies())(request);
export const POST = (request: Request) => createEveLearningApi(eveLearningDependencies())(request);
