import { env } from 'cloudflare:workers';
import { requestUser } from '@/lib/request-auth';
import { motorPollChoices, motorPollVoter, readMotorPoll, saveMotorPollVote, type MotorPollChoice } from '@/lib/noah-public-activity';

const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } });

function bucket() {
  const value = (env as unknown as { BUCKET?: R2Bucket }).BUCKET;
  if (!value) throw new Error('STORAGE_UNAVAILABLE');
  return value;
}

async function voter(request: Request) {
  try {
    return await motorPollVoter(await requestUser(request, { allowDeviceSession: false }));
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return undefined;
    throw error;
  }
}

export async function GET(request: Request) {
  try {
    return json(await readMotorPoll(bucket(), await voter(request)));
  } catch {
    return json({ error: '投票結果を読み込めませんでした。' }, 503);
  }
}

export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return json({ error: 'Noahから投票してください。' }, 403);
  }
  try {
    const account = await voter(request);
    if (!account) return json({ error: 'サインインすると投票できます。' }, 401);

    const body: unknown = await request.json().catch(() => null);
    const choice = (body as { choice?: MotorPollChoice } | null)?.choice;
    if (!choice || !motorPollChoices.includes(choice)) {
      return json({ error: '投票の選択肢を確認してください。' }, 400);
    }

    const storage = bucket();
    await saveMotorPollVote(storage, account, choice);
    return json(await readMotorPoll(storage, account));
  } catch {
    return json({ error: '投票を確認できませんでした。もう一度お試しください。' }, 503);
  }
}
