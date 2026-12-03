import type { Metadata } from 'next';
import NoahWorkspace from '@/components/noah-workspace';
export const metadata: Metadata = {title:'Agentを作る — Eve / Noah',robots:{index:false,follow:false}};
export default function Page(){return <NoahWorkspace/>;}
