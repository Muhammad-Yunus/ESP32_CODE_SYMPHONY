import {
  Cpu,
  FolderOpen,
  Terminal,
  Lock,
  LayoutGrid,
} from 'lucide-react';
import type { ChipProfile, ChipTarget, ProjectRecord } from '../../shared/types.ts';

interface TopBarProps {
  viewMode: 'home' | 'workspace';
  chips: ChipProfile[];
  activeProject: ProjectRecord | null;
  targetLocked: boolean;
  terminalOpen: boolean;
  onGoHome: () => void;
  onChangeChip: (target: ChipTarget) => void;
  onToggleTerminal: () => void;
}

export function TopBar({
  viewMode,
  chips,
  activeProject,
  targetLocked,
  terminalOpen,
  onGoHome,
  onChangeChip,
  onToggleTerminal,
}: TopBarProps) {
  const shortWorkspace = activeProject
    ? activeProject.workspacePath.replace(/^\/(home|root)\/[^/]+/, '~')
    : '';

  return (
    <header className="nb-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
      {/* Left Zone: Brand + Back to Projects (when inside workspace) */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onGoHome}
          className="flex items-center gap-2 cursor-pointer text-left"
          title="Return to Projects Workspace"
        >
          <div className="w-9 h-9 rounded-lg border-2 border-black bg-[#FFE066] flex items-center justify-center shadow-[2px_2px_0_#000]">
            <Cpu className="w-5 h-5 text-black" strokeWidth={2.5} />
          </div>
          <span className="text-lg font-extrabold tracking-tight leading-none whitespace-nowrap">
            ESP32 CODE SYMPHONY
          </span>
        </button>

        {viewMode === 'workspace' && (
          <button
            type="button"
            onClick={onGoHome}
            className="nb-btn h-8 bg-white text-black px-3 text-[11px] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            title="Back to Projects List"
          >
            <LayoutGrid className="w-3.5 h-3.5" strokeWidth={2.5} />
            Projects
          </button>
        )}
      </div>

      {/* Center Zone: Static Active Project Name + Target Chip Selector (only in workspace mode) */}
      {viewMode === 'workspace' && activeProject && (
        <div className="flex items-center gap-2 flex-wrap">
          <div
            className="inline-flex items-center gap-1.5 h-9 rounded-lg border-2 border-black bg-slate-100 px-3 font-mono text-xs font-extrabold max-w-[240px]"
            title={`Currently open project: ${activeProject.name}`}
          >
            <FolderOpen className="w-3.5 h-3.5 shrink-0 text-black/70" strokeWidth={2.5} />
            <span className="truncate">{activeProject.name}</span>
          </div>

          <label
            className="flex items-center gap-1.5"
            title={
              targetLocked
                ? 'Target MCU locked outside Board Selector — open Board Selector to change target board.'
                : 'Select target MCU'
            }
          >
            <span className="text-[11px] font-bold uppercase tracking-wide text-black/70 hidden xl:inline">
              Target
            </span>
            <div className="relative flex items-center">
              {targetLocked && (
                <Lock
                  className="w-3.5 h-3.5 text-black/60 pointer-events-none absolute left-2.5"
                  strokeWidth={2.5}
                />
              )}
              <select
                aria-label="Target Chip"
                value={activeProject.chipTarget}
                disabled={targetLocked}
                onChange={(e) => {
                  if (!targetLocked) onChangeChip(e.target.value as ChipTarget);
                }}
                className={`h-9 rounded-lg border-2 border-black text-xs font-extrabold uppercase tracking-wide outline-none transition-colors ${
                  targetLocked
                    ? 'bg-[#FF6B9D]/45 text-black/80 pl-7 pr-3 cursor-not-allowed appearance-none'
                    : 'bg-[#FF6B9D] text-black px-3 pr-7 focus:shadow-[3px_3px_0_#000] cursor-pointer'
                }`}
              >
                {chips.map((c) => (
                  <option key={c.id} value={c.id} className="bg-white text-black font-semibold">
                    {c.shortName} ({c.cores}C · {c.maxCpuFreqMhz}MHz)
                  </option>
                ))}
              </select>
            </div>
          </label>

          <div
            className="hidden 2xl:inline-flex items-center gap-1.5 h-9 rounded-lg border-2 border-black bg-white px-3 text-xs font-mono font-semibold max-w-[240px]"
            title={activeProject.workspacePath}
          >
            <span className="truncate">{shortWorkspace}</span>
          </div>
        </div>
      )}

      {/* Right Zone: Terminal console toggle */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleTerminal}
          title="Toggle Generation & Validation Console"
          aria-label="Toggle Generation Console"
          className={`nb-btn h-9 w-9 text-xs inline-flex items-center justify-center shrink-0 ${
            terminalOpen ? 'bg-black text-[#4ADE80]' : 'bg-white text-black'
          }`}
        >
          <Terminal className="w-4 h-4" strokeWidth={2.5} />
        </button>
      </div>
    </header>
  );
}
