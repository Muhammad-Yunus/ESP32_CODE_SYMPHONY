import { useMemo, useState } from 'react';
import {
  Plus,
  Upload,
  Search,
  FolderOpen,
  Trash2,
  ArrowRight,
  HardDrive,
} from 'lucide-react';
import { getBoardVisualConfig } from '../lib/boardPinMaps.ts';
import type { ChipProfile, ProjectRecord } from '../../shared/types.ts';

interface ProjectsHomePageProps {
  projects: ProjectRecord[];
  chips: ChipProfile[];
  activeProjectId: string | null;
  isBusy?: boolean;
  onOpenProject: (id: string) => void;
  onCreateEmpty: () => void;
  onCreateImport: () => void;
  onDeleteProject: (id: string) => Promise<void>;
}

function formatUpdatedAt(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ProjectsHomePage({
  projects,
  chips,
  activeProjectId,
  isBusy = false,
  onOpenProject,
  onCreateEmpty,
  onCreateImport,
  onDeleteProject,
}: ProjectsHomePageProps) {
  const [search, setSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const chipMap = useMemo(() => {
    const m = new Map<string, ChipProfile>();
    for (const c of chips) m.set(c.id, c);
    return m;
  }, [chips]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((p) => {
      const chip = chipMap.get(p.chipTarget);
      const hay = `${p.name} ${p.chipTarget} ${p.boardPreset} ${p.workspacePath} ${chip?.shortName || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [projects, search, chipMap]);

  const handleConfirmDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDeleteProject(id);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Start / Launcher Hero Band (STM32CubeMX-style) */}
      <section className="nb-card bg-white overflow-hidden">
        <div className="px-6 py-5 bg-[#FFD600] flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h1 className="text-2xl font-extrabold tracking-tight leading-tight">
              ESP-IDF Project Workspace
            </h1>
            <p className="text-xs md:text-sm font-medium text-black/80">
              Start a new multi-target ESP32 project, import an existing configuration, or resume a saved workspace.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onCreateImport}
              className="nb-btn h-10 bg-white text-black px-4 text-xs inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Upload className="w-4 h-4" strokeWidth={2.5} />
              Import Config Project
            </button>
            <button
              type="button"
              onClick={onCreateEmpty}
              className="nb-btn h-10 bg-[#4ADE80] text-black px-5 text-xs inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" strokeWidth={2.75} />
              Create New Project
            </button>
          </div>
        </div>
      </section>

      {/* Saved Projects List */}
      <section className="nb-card bg-white overflow-hidden">
        <div className="px-5 py-3 bg-[#E0F7FA] border-b-2 border-black flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-extrabold uppercase tracking-wide">
              Saved Projects
            </h2>
            <span className="text-xs font-mono text-black/70 tabular-nums">
              {filtered.length} / {projects.length}
            </span>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search project, chip, board..."
              className="nb-input w-full pl-9 pr-3 py-1.5 text-xs font-mono bg-white"
            />
          </div>
        </div>

        {projects.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <div className="text-sm font-extrabold">No projects yet</div>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              Use <span className="font-bold text-black">Create New Project</span> or <span className="font-bold text-black">Import Config Project</span> above to start designing pinouts and clock trees.
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-xs font-mono text-slate-600">
            No projects match "{search}".
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="border-b-2 border-black bg-slate-50 text-left uppercase text-[10.5px] font-extrabold">
                <tr>
                  <th className="px-4 py-2.5 w-14">Board</th>
                  <th className="px-4 py-2.5">Project Name</th>
                  <th className="px-4 py-2.5">Target MCU &amp; Board</th>
                  <th className="px-4 py-2.5">Memory</th>
                  <th className="px-4 py-2.5">Workspace Path</th>
                  <th className="px-4 py-2.5">Last Updated</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/15">
                {filtered.map((proj) => {
                  const chip = chipMap.get(proj.chipTarget);
                  const img = getBoardVisualConfig(proj.chipTarget, proj.boardPreset).image;
                  const isCurrent = proj.id === activeProjectId;
                  const shortPath = proj.workspacePath.replace(/^\/(home|root)\/[^/]+/, '~');
                  const isConfirming = confirmDeleteId === proj.id;

                  return (
                    <tr
                      key={proj.id}
                      onDoubleClick={() => { if (!isBusy) onOpenProject(proj.id); }}
                      className={`cursor-pointer transition-colors ${
                        isCurrent ? 'bg-[#FEF9C3]/60 hover:bg-[#FEF9C3]' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <td className="px-4 py-2.5">
                        <div className="w-11 h-9 rounded border border-black bg-white flex items-center justify-center p-0.5">
                          <img
                            src={img}
                            alt={proj.boardPreset}
                            className="max-h-full max-w-full object-contain"
                            style={{ mixBlendMode: 'multiply' }}
                          />
                        </div>
                      </td>

                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <div className="font-mono font-extrabold text-sm text-black">
                          {proj.name}
                        </div>
                        {isCurrent && (
                          <div className="text-[10px] font-mono text-black/60">
                            Last opened
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <div className="font-extrabold">
                          {chip?.shortName || proj.chipTarget.toUpperCase()}
                        </div>
                        <div className="text-[11px] font-mono text-slate-600">
                          {proj.boardPreset}
                        </div>
                      </td>

                      <td className="px-4 py-2.5 font-mono whitespace-nowrap tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <HardDrive className="w-3.5 h-3.5 text-slate-500" />
                          {proj.flashSizeMb} MB Flash
                        </span>
                        <div className="text-[10.5px] text-slate-600">
                          PSRAM: {proj.psramMode === 'none' ? 'None' : proj.psramMode.toUpperCase()}
                        </div>
                      </td>

                      <td
                        className="px-4 py-2.5 font-mono text-[11px] text-slate-600 max-w-[240px] truncate"
                        title={proj.workspacePath}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <FolderOpen className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                          <span className="truncate">{shortPath}</span>
                        </span>
                      </td>

                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 whitespace-nowrap tabular-nums">
                        {formatUpdatedAt(proj.updatedAt)}
                      </td>

                      <td
                        className="px-4 py-2.5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          {isConfirming ? (
                            <>
                              <button
                                type="button"
                                disabled={deletingId === proj.id}
                                onClick={() => handleConfirmDelete(proj.id)}
                                className="nb-btn bg-[#FF6B9D] px-2.5 py-1 text-[11px]"
                              >
                                {deletingId === proj.id ? 'Deleting...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="nb-btn bg-white px-2.5 py-1 text-[11px]"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => onOpenProject(proj.id)}
                                className="nb-btn bg-[#FFD600] px-3 py-1.5 text-[11px] inline-flex items-center gap-1 disabled:opacity-60"
                              >
                                Open
                                <ArrowRight className="w-3 h-3" strokeWidth={2.75} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(proj.id)}
                                title={`Delete ${proj.name}`}
                                aria-label={`Delete ${proj.name}`}
                                className="nb-btn p-1.5 bg-white text-black hover:bg-[#FF6B9D]"
                              >
                                <Trash2 className="w-3.5 h-3.5" strokeWidth={2.5} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
