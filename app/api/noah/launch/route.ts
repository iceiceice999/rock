import { createNoahLaunchApi } from '@/lib/noah-launch';
import { noahLinkUseRecorder } from '@/lib/noah-link-use-server';
import { noahReleaseDependencies } from '@/lib/noah-release-server';
export const GET=(r:Request)=>createNoahLaunchApi(noahReleaseDependencies())(r);
export const POST=(r:Request)=>createNoahLaunchApi({ ...noahReleaseDependencies(), linkUse: noahLinkUseRecorder() })(r);
