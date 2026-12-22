import { useEffect, useState, type ReactNode } from 'react';
import {
  BarChart3,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Gamepad2,
  GraduationCap,
  Grid3X3,
  Hand,
  Link2,
  Sparkles,
  Target,
} from 'lucide-react';
import { LOGO_URL, type AppTab } from '../cube/types';

export interface NavItem {
  id: AppTab;
  label: string;
  shortLabel: string;
  icon: typeof Gamepad2;
}

const PAGE_1: NavItem[] = [
  { id: 'play', label: 'Play', shortLabel: 'Play', icon: Gamepad2 },
  { id: 'solver', label: 'Solver', shortLabel: 'Solver', icon: Sparkles },
  { id: 'patterns', label: 'Patterns', shortLabel: 'Patterns', icon: Grid3X3 },
  { id: 'practice', label: 'Practice', shortLabel: 'Practice', icon: Target },
];

const PAGE_2_USER: NavItem[] = [
  { id: 'algorithms', label: 'OLL & PLL', shortLabel: 'Algs', icon: BookOpen },
  { id: 'finger-tricks', label: 'Finger Tricks', shortLabel: 'Tricks', icon: Hand },
  { id: 'guide', label: 'Guide', shortLabel: 'Guide', icon: GraduationCap },
  { id: 'stats', label: 'Stats', shortLabel: 'Stats', icon: BarChart3 },
];

const PAGE_2_ADMIN: NavItem[] = [
  { id: 'algorithms', label: 'OLL & PLL', shortLabel: 'Algs', icon: BookOpen },
  { id: 'create-video', label: 'Create Video', shortLabel: 'Studio', icon: Clapperboard },
  { id: 'guide', label: 'Guide', shortLabel: 'Guide', icon: GraduationCap },
  { id: 'connections', label: 'Connections', shortLabel: 'Links', icon: Link2 },
];

interface AppHeaderProps {
  onSelectHome: () => void;
  rightSlot?: ReactNode;
}

/** Minimal clean top brand bar with optional right-side profile control */
export function AppHeader({ onSelectHome, rightSlot }: AppHeaderProps) {
  return (
    <header className="clay-header fixed top-0 left-0 right-0 h-[56px] flex items-center justify-between gap-3 px-4 sm:px-6 z-30">
      <button
        type="button"
        onClick={onSelectHome}
        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-2xl clay-card-sm clay-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] cursor-pointer"
        aria-label="CubeRush home"
      >
        <img
          src={LOGO_URL}
          alt="CubeRush logo"
          loading="eager"
          decoding="sync"
          className="w-7 h-7 rounded-lg object-contain shrink-0"
        />
        <span className="font-display text-[16.5px] font-bold tracking-tight text-[#1F2937]">
          CubeRush
        </span>
      </button>
      {rightSlot}
    </header>
  );
}

interface BottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  isAdmin?: boolean;
}

/** Clean 5-slot claymorphic bottom navigation bar where the 5th slot ("More"/"Back") swaps the first 4 tabs */
export function BottomNav({ activeTab, onSelectTab, isAdmin = false }: BottomNavProps) {
  const page2 = isAdmin ? PAGE_2_ADMIN : PAGE_2_USER;

  const [page, setPage] = useState<0 | 1>(() =>
    page2.some((i) => i.id === activeTab) ? 1 : 0
  );

  // Automatically reveal the page containing the active tab if changed programmatically
  useEffect(() => {
    if (PAGE_1.some((i) => i.id === activeTab)) setPage(0);
    else if (page2.some((i) => i.id === activeTab)) setPage(1);
  }, [activeTab, page2]);

  const items = page === 0 ? PAGE_1 : page2;

  return (
    <nav
      className="clay-bottom-nav fixed bottom-0 left-0 right-0 z-30 w-full px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] h-[calc(68px+env(safe-area-inset-bottom))] flex items-center justify-center overflow-hidden"
      aria-label="Main navigation"
    >
      <div className="w-full max-w-[660px] grid grid-cols-5 gap-1.5 sm:gap-2">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative min-w-0 min-h-[52px] flex flex-col items-center justify-center gap-0.5 py-2 px-1 rounded-2xl text-[10.5px] sm:text-[11.5px] leading-tight font-bold transition-colors cursor-pointer touch-manipulation whitespace-nowrap overflow-hidden ${
                active
                  ? 'clay-nav-active'
                  : 'text-[#526179] hover:text-[#1F2937] hover:bg-white/45 active:scale-[0.96]'
              }`}
            >
              <Icon className="w-[19px] h-[19px] shrink-0" strokeWidth={active ? 2.4 : 2} />
              <span className="sm:hidden truncate max-w-full">{item.shortLabel}</span>
              <span className="hidden sm:inline truncate max-w-full">{item.label}</span>
            </button>
          );
        })}

        {/* 5th slot: swaps the first 4 tabs between Page 1 and Page 2 */}
        <button
          type="button"
          onClick={() => setPage((p) => (p === 0 ? 1 : 0))}
          className="clay-btn relative min-w-0 min-h-[52px] flex flex-col items-center justify-center gap-0.5 py-2 px-1 rounded-2xl text-[10.5px] sm:text-[11.5px] leading-tight font-bold text-[#37465E] hover:text-[#B45A00] cursor-pointer touch-manipulation whitespace-nowrap overflow-hidden"
          aria-label={page === 0 ? 'Show more tabs' : 'Show previous tabs'}
        >
          {page === 0 ? (
            <ChevronRight className="w-[19px] h-[19px] shrink-0" strokeWidth={2.4} />
          ) : (
            <ChevronLeft className="w-[19px] h-[19px] shrink-0" strokeWidth={2.4} />
          )}
          <span className="truncate max-w-full">{page === 0 ? 'More' : 'Back'}</span>
        </button>
      </div>
    </nav>
  );
}
