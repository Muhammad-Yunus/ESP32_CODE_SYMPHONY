import { useEffect, useState } from 'react';
import {
  FolderCog,
  HardDrive,
  Shield,
  FileCode2,
  Download,
  Upload,
  ShieldCheck,
  Trash2,
  Terminal,
  Copy,
  Check,
  Lock,
} from 'lucide-react';
import { MENUCONFIG_SECTIONS } from '../lib/menuconfigCatalog.ts';
import { KconfigControlList } from '../components/KconfigControlList.tsx';
import { GeneratedArtifactsExplorer } from '../components/GeneratedArtifactsExplorer.tsx';
import { MemoryPartitionsPage } from './MemoryPartitionsPage.tsx';
import type {
  ChipProfile,
  GeneratedArtifact,
  IdfEnvStatus,
  KconfigCategory,
  PartitionType,
  ProjectFullState,
  ProjectRecord,
} from '../../shared/types.ts';

interface ProjectManagerPageProps {
  state: ProjectFullState;
  chip: ChipProfile;
  env: IdfEnvStatus | null;
  artifacts: GeneratedArtifact[];
  preserveUserCode: boolean;
  canDelete: boolean;
  isBusy?: boolean;
  onTogglePreserve: (val: boolean) => void;
  onUpdateProject: (patch: Partial<ProjectRecord>) => Promise<void>;
  onDeleteProject: () => Promise<void>;
  onPreviewArtifact: (art: GeneratedArtifact) => void;
  onOpenImport: () => void;
  onGenerateCode: () => Promise<void>;
  onDownloadZip: () => void;
  onSetKconfig: (key: string, value: string, category: KconfigCategory) => Promise<void>;
  onCreatePartition: (body: { name: string; type: PartitionType; subtype: string; sizeBytes: number }) => Promise<void>;
  onUpdatePartition: (partId: string, body: Record<string, unknown>) => Promise<void>;
  onDeletePartition: (partId: string) => Promise<void>;
  onResetPartitions: () => Promise<void>;
}

type PmSection = 'project' | 'memory' | 'bootloader' | 'codegen';

export function ProjectManagerPage(props: ProjectManagerPageProps) {
  const {
    state,
    chip,
    env,
    artifacts,
    preserveUserCode,
    canDelete,
    isBusy = false,
    onTogglePreserve,
    onUpdateProject,
    onDeleteProject,
    onPreviewArtifact,
    onOpenImport,
    onGenerateCode,
    onDownloadZip,
    onSetKconfig,
  } = props;

  const [section, setSection] = useState<PmSection>('project');
  const [workspacePath, setWorkspacePath] = useState(state.project.workspacePath);
  const [idfPath, setIdfPath] = useState(state.project.idfPath || '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  useEffect(() => {
    setWorkspacePath(state.project.workspacePath);
    setIdfPath(state.project.idfPath || '');
    setConfirmDelete(false);
  }, [state.project.id, state.project.workspacePath, state.project.idfPath]);

  const cliCommands = `idf.py set-target ${state.project.chipTarget}\nidf.py build\nidf.py -p <PORT> flash monitor`;

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText(cliCommands);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Ignore clipboard failure in restricted iframes
    }
  };

  const bootloaderSec = MENUCONFIG_SECTIONS.find((s) => s.id === 'bootloader')!;
  const flasherSec = MENUCONFIG_SECTIONS.find((s) => s.id === 'flasher')!;

  const navItems: Array<{ id: PmSection; label: string; desc: string; icon: typeof FolderCog; bg: string }> = [
    { id: 'project', label: 'Project', desc: 'Name, paths, Flash/PSRAM', icon: FolderCog, bg: 'bg-[#4ADE80]' },
    { id: 'memory', label: 'Memory & Partitions', desc: `${state.partitions.length} partitions · ${state.project.flashSizeMb}MB`, icon: HardDrive, bg: 'bg-[#38BDF8]' },
    { id: 'bootloader', label: 'Bootloader & Flasher', desc: `${bootloaderSec.items.length + flasherSec.items.length} sdkconfig opts`, icon: Shield, bg: 'bg-[#FFE066]' },
    { id: 'codegen', label: 'Code Generator', desc: `${artifacts.length} files · ZIP & Sync`, icon: FileCode2, bg: 'bg-[#FF6B9D]' },
  ];

  const partitionWarningCount = state.warnings.filter((w) => w.area === 'partition').length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left STM32CubeMX Vertical Sub-Tab Sidebar */}
      <aside className="lg:col-span-3 nb-card p-3 space-y-2 lg:sticky lg:top-3">
        <div className="text-xs font-extrabold uppercase tracking-wide border-b-2 border-black pb-2 px-1">
          Project Manager
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-3 rounded-lg border-2 border-black text-left transition-all ${
                active ? `${item.bg} shadow-[3px_3px_0_#000]` : 'bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" strokeWidth={2.5} />
                <div className="min-w-0">
                  <div className="text-xs font-extrabold truncate">{item.label}</div>
                  <div className="text-[10px] font-mono text-black/70 truncate">{item.desc}</div>
                </div>
              </div>
              {item.id === 'memory' && partitionWarningCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-[#FF6B9D] border border-black rounded-full">
                  {partitionWarningCount}
                </span>
              )}
            </button>
          );
        })}

        {/* Quick Export Actions inside Sidebar (hidden on Code Generator tab to avoid duplicate buttons) */}
        {section !== 'codegen' && (
          <div className="pt-2 border-t-2 border-black space-y-1.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={onGenerateCode}
              className="nb-btn w-full bg-[#FFD600] py-2 text-xs flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              <FileCode2 className="w-3.5 h-3.5" strokeWidth={2.5} />
              {isBusy ? 'Working...' : 'Generate Code'}
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={onDownloadZip}
              className="nb-btn w-full bg-[#38BDF8] py-2 text-xs flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={2.5} />
              Export .ZIP
            </button>
          </div>
        )}
      </aside>

      {/* Right Content Pane */}
      <div className="lg:col-span-9 space-y-4">
        {/* SECTION 1: PROJECT SETTINGS */}
        {section === 'project' && (
          <div className="nb-card p-5 space-y-4 bg-white">
            <div className="flex items-center justify-between gap-2 border-b-2 border-black pb-2 flex-wrap">
              <div>
                <h2 className="text-base font-extrabold uppercase">Project Settings</h2>
                <p className="text-xs text-slate-600">
                  Isolated external ESP-IDF workspace metadata, target board &amp; memory sizing
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenImport}
                  className="nb-btn bg-[#38BDF8] px-3 py-1.5 text-xs flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" /> Reverse-Sync Import
                </button>
                {!confirmDelete ? (
                  <button
                    type="button"
                    disabled={!canDelete}
                    onClick={() => setConfirmDelete(true)}
                    title={canDelete ? 'Delete project' : 'Keep at least one project'}
                    className="nb-btn bg-white px-2.5 py-1.5 text-xs flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#FF6B9D]"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                ) : (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={onDeleteProject}
                      className="nb-btn bg-[#FF6B9D] px-2.5 py-1.5 text-xs"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="nb-btn bg-white px-2 py-1.5 text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase mb-1">
                  <Lock className="w-3 h-3 text-slate-600" strokeWidth={2.5} />
                  Project Name
                  <span className="text-[10px] font-mono font-normal normal-case text-slate-500">
                    (Locked outside Board Selector)
                  </span>
                </label>
                <div
                  className="nb-input w-full font-mono text-xs bg-slate-100 text-black/80 cursor-not-allowed truncate"
                  title="Project name is locked outside Board Selector"
                >
                  {state.project.name}
                </div>
              </div>
              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase mb-1">
                  <Lock className="w-3 h-3 text-slate-600" strokeWidth={2.5} />
                  Target MCU &amp; Board
                  <span className="text-[10px] font-mono font-normal normal-case text-slate-500">
                    (Locked outside Board Selector)
                  </span>
                </label>
                <div
                  className="nb-input w-full font-mono text-xs bg-slate-100 text-black/80 cursor-not-allowed truncate"
                  title="DevBoard is locked after leaving Board Selector"
                >
                  {chip.shortName} — {state.project.boardPreset}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-extrabold uppercase mb-1">
                External Workspace Path (Isolated from App Repo)
              </label>
              <div className="flex gap-2">
                <input
                  value={workspacePath}
                  onChange={(e) => setWorkspacePath(e.target.value)}
                  onBlur={() =>
                    workspacePath.trim() &&
                    workspacePath !== state.project.workspacePath &&
                    onUpdateProject({ workspacePath: workspacePath.trim() })
                  }
                  className="nb-input flex-1 font-mono text-xs"
                />
                <button
                  type="button"
                  disabled={!workspacePath.trim() || workspacePath.trim() === state.project.workspacePath || isBusy}
                  onClick={() =>
                    workspacePath.trim() &&
                    workspacePath.trim() !== state.project.workspacePath &&
                    onUpdateProject({ workspacePath: workspacePath.trim() })
                  }
                  className="nb-btn bg-[#FFE066] px-3 text-xs disabled:opacity-50"
                >
                  Apply
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-extrabold uppercase mb-1">
                Local IDF_PATH Reference (optional)
              </label>
              <div className="flex gap-2">
                <input
                  value={idfPath}
                  onChange={(e) => setIdfPath(e.target.value)}
                  onBlur={() =>
                    idfPath.trim() !== (state.project.idfPath || '') &&
                    onUpdateProject({ idfPath: idfPath.trim() })
                  }
                  placeholder="Optional local ESP-IDF directory for version detection"
                  className="nb-input flex-1 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => onUpdateProject({ idfPath: idfPath.trim() })}
                  className="nb-btn bg-white px-3 text-xs"
                >
                  Apply
                </button>
              </div>
              <div className="text-[10.5px] font-mono text-slate-600 mt-1">
                {env?.detected
                  ? `Host ESP-IDF detected: ${env.idfVersion || ''} (${env.idfPath})`
                  : 'Code generation works standalone — compile & flash in VS Code + ESP-IDF or CLI.'}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-extrabold uppercase mb-1">Recommended IDF</label>
                <div className="nb-input w-full font-mono text-xs bg-slate-50 truncate">
                  ESP-IDF {chip.recommendedIdfMinVersion}
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-extrabold uppercase mb-1">Flash Size</label>
                <select
                  value={state.project.flashSizeMb}
                  onChange={(e) => onUpdateProject({ flashSizeMb: Number(e.target.value) })}
                  className="nb-select w-full text-xs font-mono"
                >
                  {chip.flashSizeOptionsMb.map((mb) => (
                    <option key={mb} value={mb}>
                      {mb} MB
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-extrabold uppercase mb-1">PSRAM Mode</label>
                {chip.supportsPsram ? (
                  <select
                    value={state.project.psramMode}
                    onChange={(e) => onUpdateProject({ psramMode: e.target.value })}
                    className="nb-select w-full text-xs font-mono"
                  >
                    {chip.psramModes.map((m) => (
                      <option key={m} value={m}>
                        {m.toUpperCase()}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="nb-input w-full font-mono text-xs bg-slate-50 text-slate-500">
                    Not supported
                  </div>
                )}
              </div>
              {chip.id === 'esp32p4' && (
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-extrabold uppercase mb-1">
                    Silicon Revision (ESP32-P4)
                  </label>
                  <select
                    value={
                      state.kconfigOverrides.find((k) => k.key === 'CONFIG_ESP32P4_SELECTS_REV_LESS_V3')
                        ?.value === 'y'
                        ? 'y'
                        : 'n'
                    }
                    onChange={(e) =>
                      props.onSetKconfig('CONFIG_ESP32P4_SELECTS_REV_LESS_V3', e.target.value, 'system')
                    }
                    className="nb-select w-full text-xs font-mono"
                  >
                    <option value="n">v3.1+ (Latest Gen — IDF v6.x default)</option>
                    <option value="y">v1.0 / v1.3 (Pre-v3.0 silicon)</option>
                  </select>
                  <p className="text-[10px] font-semibold text-slate-600 mt-1">
                    ESP-IDF splits &lt; v3.0 (max 360&nbsp;MHz, auto-clamped) and v3.1+ (up to 400&nbsp;MHz) at compile time. Regenerating backs up &amp; clears any conflicting stale{' '}
                    <code className="font-mono">sdkconfig</code> automatically so your next <code className="font-mono">idf.py build</code> regenerates it cleanly.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* SECTION 2: MEMORY & PARTITIONS */}
        {section === 'memory' && (
          <MemoryPartitionsPage
            state={state}
            chip={chip}
            onCreatePartition={props.onCreatePartition}
            onUpdatePartition={props.onUpdatePartition}
            onDeletePartition={props.onDeletePartition}
            onResetPartitions={props.onResetPartitions}
          />
        )}

        {/* SECTION 3: BOOTLOADER, COMPILER & SERIAL FLASHER (ESP-IDF menuconfig) */}
        {section === 'bootloader' && (
          <div className="space-y-4">
            <KconfigControlList
              title={bootloaderSec.title}
              subtitle={bootloaderSec.subtitle}
              accent={bootloaderSec.accent}
              items={bootloaderSec.items}
              state={state}
              chip={chip}
              onSetKconfig={onSetKconfig}
            />
            <KconfigControlList
              title={flasherSec.title}
              subtitle={flasherSec.subtitle}
              accent={flasherSec.accent}
              items={flasherSec.items}
              state={state}
              chip={chip}
              onSetKconfig={onSetKconfig}
            />
          </div>
        )}

        {/* SECTION 4: CODE GENERATOR & HAND-OFF */}
        {section === 'codegen' && (
          <div className="space-y-4">
            {/* Preserve User Code & Generate */}
            <div className="nb-card p-4 space-y-3 bg-white">
              <div className="p-3 rounded-lg border-2 border-black bg-[#4ADE80]/25 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 shrink-0" strokeWidth={2.5} />
                  <div>
                    <div className="text-xs font-extrabold">
                      PRESERVE USER CODE: {preserveUserCode ? 'ON' : 'OFF'}
                    </div>
                    <div className="text-[11px] font-mono text-black/80">
                      /* USER CODE BEGIN/END */ blocks stay intact on regenerate
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onTogglePreserve(!preserveUserCode)}
                  className={`nb-btn px-3 py-1 text-xs ${
                    preserveUserCode ? 'bg-[#4ADE80]' : 'bg-white'
                  }`}
                >
                  {preserveUserCode ? 'ON' : 'OFF'}
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onGenerateCode}
                  className="nb-btn flex-1 bg-[#FFD600] py-2.5 text-xs flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <FileCode2 className="w-4 h-4" strokeWidth={2.5} />
                  {isBusy ? 'Working...' : 'Generate Code to Workspace'}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onDownloadZip}
                  className="nb-btn flex-1 bg-[#38BDF8] py-2.5 text-xs flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <Download className="w-4 h-4" strokeWidth={2.5} /> Download Project (.zip)
                </button>
              </div>
            </div>

            {/* Generated Artifacts IDE Explorer */}
            <div className="nb-card overflow-hidden bg-white">
              <div className="flex items-center justify-between border-b-2 border-black px-4 py-2.5 bg-white">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-extrabold uppercase">Generated ESP-IDF Artifacts</h2>
                  <span className="text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded border border-black bg-slate-100 text-slate-700">
                    Read-Only
                  </span>
                </div>
                <span className="font-mono text-xs font-bold">{artifacts.length} files</span>
              </div>
              <GeneratedArtifactsExplorer artifacts={artifacts} onExpand={onPreviewArtifact} />
            </div>

            {/* VS Code Hand-Off */}
            <div className="nb-card p-4 space-y-2 bg-[#E0F7FA]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold uppercase flex items-center gap-1.5">
                  <Terminal className="w-4 h-4" strokeWidth={2.5} />
                  Next Step: Compile &amp; Flash in VS Code + ESP-IDF
                </h3>
                <button
                  type="button"
                  onClick={handleCopyCli}
                  className="nb-btn bg-white px-2.5 py-1 text-[11px] flex items-center gap-1"
                >
                  {copiedCmd ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedCmd ? 'Copied' : 'Copy Commands'}
                </button>
              </div>
              <p className="text-xs text-slate-700">
                Open the generated workspace folder or extracted <code>.zip</code> in VS Code with the Espressif IDF extension — target &amp; clangd settings are pre-written in <code>.vscode/settings.json</code>.
              </p>
              <pre className="p-3 rounded-lg border-2 border-black bg-[#0F172A] text-[#4ADE80] font-mono text-xs overflow-x-auto">
{cliCommands}
              </pre>
            </div>

            {/* History Table */}
            <div className="nb-card p-4 space-y-3 bg-white">
              <h3 className="text-sm font-extrabold uppercase">Recent Code Generation &amp; Export History</h3>
              {state.buildLogs.length === 0 ? (
                <div className="text-xs text-slate-600 font-mono py-2">
                  No generations recorded yet. Click Generate Code to Workspace or Download Project (.zip).
                </div>
              ) : (
                <div className="overflow-x-auto border-2 border-black rounded-lg">
                  <table className="w-full text-xs font-mono">
                    <thead className="bg-[#E0F7FA] border-b-2 border-black">
                      <tr className="text-left">
                        <th className="px-3 py-2">Action</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Duration</th>
                        <th className="px-3 py-2">Details</th>
                        <th className="px-3 py-2">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/15">
                      {state.buildLogs.map((log) => (
                        <tr key={log.id} className="bg-white align-top">
                          <td className="px-3 py-2 font-bold whitespace-nowrap">{log.command}</td>
                          <td className="px-3 py-2">
                            <span
                              className={`px-2 py-0.5 rounded border border-black text-[10px] font-bold uppercase ${
                                log.status === 'success'
                                  ? 'bg-[#4ADE80]'
                                  : log.status === 'error'
                                    ? 'bg-[#FF6B9D]'
                                    : 'bg-[#FFE066]'
                              }`}
                            >
                              {log.status}
                            </span>
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">{(log.durationMs / 1000).toFixed(2)}s</td>
                          <td className="px-3 py-2 text-[10.5px] text-slate-700 max-w-md break-words whitespace-pre-wrap">
                            {log.outputSnippet || '—'}
                          </td>
                          <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                            {new Date(log.createdAt).toLocaleTimeString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
