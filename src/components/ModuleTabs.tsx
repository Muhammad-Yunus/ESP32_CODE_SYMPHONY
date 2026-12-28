import {
  LayoutGrid,
  Cpu,
  Clock,
  FolderCog,
} from 'lucide-react';

export type StudioTab =
  | 'boards'
  | 'pinout'
  | 'clock'
  | 'project';

interface ModuleTabsProps {
  activeTab: StudioTab;
  onSelect: (tab: StudioTab) => void;
  warningCount: number;
}

const TABS: Array<{ id: StudioTab; label: string; activeBg: string; icon: typeof Cpu }> = [
  { id: 'boards', label: 'Board Selector', activeBg: 'bg-[#FFD600]', icon: LayoutGrid },
  { id: 'pinout', label: 'Pinout & Configuration', activeBg: 'bg-[#38BDF8]', icon: Cpu },
  { id: 'clock', label: 'Clock Configuration', activeBg: 'bg-[#FF6B9D]', icon: Clock },
  { id: 'project', label: 'Project Manager', activeBg: 'bg-[#4ADE80]', icon: FolderCog },
];

export function ModuleTabs({ activeTab, onSelect, warningCount }: ModuleTabsProps) {
  return (
    <nav
      aria-label="STM32CubeMX-style Studio Menus"
      className="grid grid-cols-2 lg:grid-cols-4 gap-2"
    >
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const active = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSelect(tab.id)}
            className={`nb-btn px-4 py-2.5 text-xs md:text-[13px] flex items-center justify-center gap-2 ${
              active ? `${tab.activeBg} text-black` : 'bg-white text-black hover:bg-[#F8FAFC]'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" strokeWidth={2.5} />
            <span className="truncate">{tab.label}</span>
            {tab.id === 'pinout' && warningCount > 0 && (
              <span className="ml-0.5 px-1.5 py-0.5 text-[10px] font-mono bg-[#FF6B9D] text-black border border-black rounded-full leading-none shrink-0">
                {warningCount}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
