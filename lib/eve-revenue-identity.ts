import { requestUser } from './request-auth.ts';

// Use the same verified account as Noah. A browser-only profile is not an account.
export async function revenueAccount(request: Request, authenticate = requestUser) {
  try {
    const owner = await authenticate(request, {
      allowDeviceSession: false,
      allowEsimCloudIdentity: false,
    });
    return owner && !owner.startsWith('noah-browser:') ? owner : null;
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') return null;
    throw error;
  }
}
