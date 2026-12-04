import type { ReactNode } from 'react';
import { MusicSectionNav } from '@/components/music-section-nav';
import './music-experience.css';
import './record-store.css';

export default function MusicLayout({ children }: { children: ReactNode }) {
  return <div data-music-experience><MusicSectionNav />{children}</div>;
}
