import { createNoahLeagueApi } from '@/lib/noah-forecast-league-api';
import { noahForecastLeagueDependencies } from '@/lib/noah-forecast-league-server';
export const GET = (request: Request) => createNoahLeagueApi(noahForecastLeagueDependencies())(request);
export const POST = (request: Request) => createNoahLeagueApi(noahForecastLeagueDependencies())(request);
