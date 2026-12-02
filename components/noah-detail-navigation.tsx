'use client';
import { createContext } from 'react';
import type { NoahDetailPreview } from '@/lib/noah-detail-preview';
import type { NoahMotionRect } from '@/lib/noah-motion';
export const NoahDetailNavigation = createContext<(href: string, card: NoahDetailPreview, origin?: NoahMotionRect) => void>(() => {});
