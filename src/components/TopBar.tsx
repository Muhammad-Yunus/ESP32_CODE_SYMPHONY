import {
  Cpu,
  FolderOpen,
  FileCode2,
  Download,
  Upload,
  Terminal,
  Plus,
  Lock,
} from 'lucide-react';
import type { ChipProfile, ChipTarget, ProjectRecord } from '../../shared/types.ts';

interface TopBarProps {
  chips: ChipProfile[];
  projects: ProjectRecord[];
  activeProject: ProjectRecord;
  locked: boolean;
  terminalOpen: boolean;
  isBusy: boolean;
  onSelectProject: (id: string) => void;
  onNewProject: () => void;
  onChangeChip: (target: ChipTarget) => void;
  onOpenImport: () => void;
  onDownloadZip: () => void;
  onGenerateCode: () => void;
  onToggleTerminal: () => void;
}

export function TopBar({
  chips,
  projects,
  activeProject,
  locked,
  terminalOpen,
  isBusy,
  onSelectProject,
  onNewProject,
  onChangeChip,
  onOpenImport,
  onDownloadZip,
  onGenerateCode,
  onToggleTerminal,
}: TopBarProps) {
  const shortWorkspace = activeProject.workspacePath.replace(/^\/(home|root)\/[^/]+/, '~');

  return (
    <header className="nb-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
      {/* Brand + Mode Pill */}
      <div className="flex items-center gap-3 shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-lg border-2 border-black bg-[#FFE066] flex items-center justify-center shadow-[2px_2px_0_#000]">
            <Cpu className="w-5 h-5 text-black" strokeWidth={2.5} />
          </div>
          <span className="text-lg font-extrabold tracking-tight leading-none whitespace-nowrap">
            ESP32 CODE SYMPHONY
          </span>
        </div>

        <span
          className="nb-pill bg-[#4ADE80] px-3 py-1 text-[11px] whitespace-nowrap font-extrabold"
          title="Visual hardware & menuconfig generator for ESP-IDF v5 — compile & flash in VS Code or CLI"
        >
          CODEGEN READY
        </span>
      </div>

      {/* Project & Target Selectors + Workspace (unified h-9 rounded-lg border-2 border-black) */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <div
            className="relative flex items-center"
            title={
              locked
                ? 'Project locked outside Board Selector — return to Board Selector to switch or create a project.'
                : 'Select active project'
            }
          >
            {locked && (
              <Lock
                className="w-3.5 h-3.5 text-black/60 pointer-events-none absolute left-2.5"
                strokeWidth={2.5}
              />
            )}
            <select
              aria-label="Active Project"
              value={activeProject.id}
              disabled={locked}
              onChange={(e) => {
                if (!locked) onSelectProject(e.target.value);
              }}
              className={`h-9 rounded-lg border-2 border-black font-mono text-xs font-semibold max-w-[190px] truncate outline-none transition-colors ${
                locked
                  ? 'bg-slate-100 text-black/80 pl-7 pr-3 cursor-not-allowed appearance-none'
                  : 'bg-white text-black px-3 pr-7 hover:bg-slate-50 focus:shadow-[3px_3px_0_#000] cursor-pointer'
              }`}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={locked}
            onClick={() => {
              if (!locked) onNewProject();
            }}
            title={
              locked
                ? 'Return to Board Selector to create a new project.'
                : 'Create new project'
            }
            aria-label="Create new project"
            className={`h-9 w-9 shrink-0 rounded-lg border-2 border-black inline-flex items-center justify-center transition-colors ${
              locked
                ? 'bg-slate-100 text-black/40 cursor-not-allowed'
                : 'bg-white text-black hover:bg-[#FFE066] cursor-pointer'
            }`}
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} />
          </button>
        </div>

        <label
          className="flex items-center gap-1.5"
          title={
            locked
              ? 'DevBoard locked after leaving Board Selector — return to Board Selector to change target board.'
              : 'Select target MCU'
          }
        >
          <span className="text-[11px] font-bold uppercase tracking-wide text-black/70 hidden xl:inline">
            Target
          </span>
          <div className="relative flex items-center">
            {locked && (
              <Lock
                className="w-3.5 h-3.5 text-black/60 pointer-events-none absolute left-2.5"
                strokeWidth={2.5}
              />
            )}
            <select
              aria-label="Target Chip"
              value={activeProject.chipTarget}
              disabled={locked}
              onChange={(e) => {
                if (!locked) onChangeChip(e.target.value as ChipTarget);
              }}
              className={`h-9 rounded-lg border-2 border-black text-xs font-extrabold uppercase tracking-wide outline-none transition-colors ${
                locked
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
          <FolderOpen className="w-3.5 h-3.5 shrink-0" strokeWidth={2.25} />
          <span className="truncate">{shortWorkspace}</span>
        </div>
      </div>

      {/* Pure STM32CubeMX-Style Actions (NO Build/Flash/Monitor) */}
      <div className="flex items-center gap-2 shrink-0 flex-wrap">
        <button
          type="button"
          onClick={onOpenImport}
          disabled={isBusy}
          title="Reverse-Sync existing sdkconfig or partitions.csv"
          className="nb-btn h-9 bg-white text-black px-3 text-xs inline-flex items-center gap-1.5"
        >
          <Upload className="w-3.5 h-3.5" strokeWidth={2.5} />
          IMPORT
        </button>
        <button
          type="button"
          onClick={onDownloadZip}
          disabled={isBusy}
          title="Download complete ESP-IDF project archive (.zip) for VS Code"
          className="nb-btn h-9 bg-[#38BDF8] text-black px-3 text-xs inline-flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" strokeWidth={2.5} />
          EXPORT .ZIP
        </button>
        <button
          type="button"
          onClick={onGenerateCode}
          disabled={isBusy}
          title="Write generated ESP-IDF project files to external workspace (preserves USER CODE)"
          className="nb-btn h-9 bg-[#FFD600] text-black px-3.5 text-xs inline-flex items-center gap-1.5"
        >
          <FileCode2 className="w-3.5 h-3.5" strokeWidth={2.5} />
          GENERATE CODE
        </button>
        <button
          type="button"
          onClick={onToggleTerminal}
          title="Toggle Generation & Validation Console"
          aria-label="Toggle Generation Console"
          className={`nb-btn h-9 w-9 text-xs inline-flex items-center justify-center ${
            terminalOpen ? 'bg-black text-[#4ADE80]' : 'bg-white text-black'
          }`}
        >
          <Terminal className="w-4 h-4" strokeWidth={2.5} />
        </button>
      </div>
    </header>
  );
}
