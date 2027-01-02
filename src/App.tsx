import { useCallback, useEffect, useRef, useState } from 'react';
import { api, connectStudioWs, type WsConnectionState } from './lib/api.ts';
import { TopBar } from './components/TopBar.tsx';
import { ModuleTabs, type StudioTab } from './components/ModuleTabs.tsx';
import { BottomTerminal, type TerminalLine } from './components/BottomTerminal.tsx';
import { CodePreviewModal } from './components/CodePreviewModal.tsx';
import { ReverseSyncModal } from './components/ReverseSyncModal.tsx';
import { GenerateSkillsModal } from './components/GenerateSkillsModal.tsx';
import { NewProjectModal, type CreateProjectPayload, type NewProjectMode } from './components/NewProjectModal.tsx';
import { ProjectsHomePage } from './pages/ProjectsHomePage.tsx';
import { BoardSelectorPage } from './pages/BoardSelectorPage.tsx';
import { PinoutConfigPage } from './pages/PinoutConfigPage.tsx';
import { ClockTreePage } from './pages/ClockTreePage.tsx';
import { ProjectManagerPage } from './pages/ProjectManagerPage.tsx';
import type {
  ChipProfile,
  ChipTarget,
  GeneratedArtifact,
  IdfEnvStatus,
  ProjectFullState,
  ProjectRecord,
  SkillsInstallOptions,
  WsServerMessage,
} from '../shared/types.ts';

export default function App() {
  const [env, setEnv] = useState<IdfEnvStatus | null>(null);
  const [chips, setChips] = useState<ChipProfile[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [state, setState] = useState<ProjectFullState | null>(null);
  const [artifacts, setArtifacts] = useState<GeneratedArtifact[]>([]);
  const [viewMode, setViewMode] = useState<'home' | 'workspace'>('home');
  const [activeTab, setActiveTab] = useState<StudioTab>('pinout');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' } | null>(null);

  const [terminalOpen, setTerminalOpen] = useState(false);
  const [terminalLines, setTerminalLines] = useState<TerminalLine[]>([]);
  const [wsState, setWsState] = useState<WsConnectionState>('connecting');
  const [isBusy, setIsBusy] = useState(false);

  const [preserveUserCode, setPreserveUserCode] = useState(true);
  const [previewArtifact, setPreviewArtifact] = useState<GeneratedArtifact | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [skillsModalOpen, setSkillsModalOpen] = useState(false);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [newProjectMode, setNewProjectMode] = useState<NewProjectMode>('empty');

  const lineIdRef = useRef(1);

  const pushTerminalLine = useCallback((stream: 'stdout' | 'stderr' | 'system', text: string) => {
    setTerminalLines((prev) => [
      ...prev.slice(-400),
      { id: lineIdRef.current++, stream, text, timestamp: new Date().toISOString() },
    ]);
  }, []);

  const showToast = useCallback((msg: string, tone: 'info' | 'error' = 'info') => {
    setToast({ msg, tone });
    setTimeout(() => setToast((prev) => (prev?.msg === msg ? null : prev)), tone === 'error' ? 5000 : 3200);
  }, []);

  const refreshArtifacts = useCallback(async (projectId: string, preserve: boolean) => {
    try {
      const res = await api.getArtifacts(projectId, preserve);
      setArtifacts(res.artifacts);
      if (res.workspaceWarning) {
        pushTerminalLine('stderr', `[ARTIFACTS WARNING] ${res.workspaceWarning}`);
        showToast(res.workspaceWarning, 'error');
      }
    } catch (err) {
      const msg = (err as Error).message;
      pushTerminalLine('stderr', `[ARTIFACTS ERROR] ${msg}`);
      showToast(`Artifact preview failed: ${msg}`, 'error');
    }
  }, [pushTerminalLine, showToast]);

  const loadProject = useCallback(async (id: string) => {
    try {
      const [full, envRes] = await Promise.all([api.getProject(id), api.getEnv(id)]);
      setState(full);
      setEnv(envRes);
      await refreshArtifacts(id, preserveUserCode);
    } catch (err) {
      const msg = (err as Error).message;
      pushTerminalLine('stderr', `[LOAD ERROR] ${msg}`);
      showToast(`Failed to load project: ${msg}`, 'error');
    }
  }, [preserveUserCode, pushTerminalLine, refreshArtifacts, showToast]);

  const bootstrap = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [chipsRes, projRes] = await Promise.all([api.getChips(), api.getProjects()]);
      setChips(chipsRes);
      setProjects(projRes);
      const envRes = await api.getEnv(projRes[0]?.id);
      setEnv(envRes);
      if (projRes.length > 0) {
        const full = await api.getProject(projRes[0].id);
        setState(full);
        const artRes = await api.getArtifacts(projRes[0].id, true);
        setArtifacts(artRes.artifacts);
        if (artRes.workspaceWarning) {
          pushTerminalLine('stderr', `[ARTIFACTS WARNING] ${artRes.workspaceWarning}`);
        }
      } else {
        setState(null);
        setArtifacts([]);
        setViewMode('home');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [pushTerminalLine]);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    const cleanup = connectStudioWs(
      (msg: WsServerMessage) => {
        if (msg.type === 'log' && msg.text) {
          pushTerminalLine(msg.stream || 'stdout', msg.text);
        }
      },
      (status, detail) => {
        setWsState(status);
        if (detail) {
          pushTerminalLine('stderr', `[WS] ${detail}`);
        }
      }
    );
    return cleanup;
  }, [pushTerminalLine]);

  useEffect(() => {
    if (state && activeTab === 'project') {
      refreshArtifacts(state.project.id, preserveUserCode);
    }
  }, [activeTab, preserveUserCode, state?.project.updatedAt, state?.project.id, refreshArtifacts]);

  const activeChip = chips.find((c) => c.id === state?.project.chipTarget) || chips[0];

  const handleStateUpdate = async (promise: Promise<ProjectFullState>, successMsg?: string) => {
    try {
      const updated = await promise;
      setState(updated);
      setProjects((prev) =>
        prev.map((p) => (p.id === updated.project.id ? updated.project : p))
      );
      if (successMsg) showToast(successMsg);
    } catch (err) {
      const msg = (err as Error).message;
      pushTerminalLine('stderr', `[API ERROR] ${msg}`);
      showToast(`Error: ${msg}`, 'error');
    }
  };

  const handleSelectBoard = async (chipTarget: ChipTarget, boardPreset: string) => {
    if (!state) return;
    const isSame =
      state.project.chipTarget === chipTarget && state.project.boardPreset === boardPreset;
    if (!isSame) {
      const targetChip = chips.find((c) => c.id === chipTarget);
      const boardObj = targetChip?.boards.find((b) => b.name === boardPreset);
      await handleStateUpdate(
        api.updateProject(state.project.id, {
          chipTarget,
          boardPreset,
          ...(boardObj && chipTarget === state.project.chipTarget
            ? { flashSizeMb: boardObj.flashSizeMb, psramMode: boardObj.psramMode }
            : {}),
        }),
        `Loaded ${boardPreset} (${chipTarget.toUpperCase()})`
      );
    }
    setActiveTab('pinout');
  };

  const handleGenerateCode = async () => {
    if (!state) return;
    setSkillsModalOpen(true);
  };

  const executeGenerateCode = async (skills: SkillsInstallOptions) => {
    if (!state) return;
    setIsBusy(true);
    setTerminalOpen(true);
    try {
      const res = await api.syncWorkspace(state.project.id, preserveUserCode, skills);
      const updated = await api.getProject(state.project.id);
      setState(updated);
      await refreshArtifacts(state.project.id, preserveUserCode);
      const extra: string[] = [];
      if (res.installedSkills?.length) extra.push(`+${res.installedSkills.length} skill file(s)`);
      if (res.removedFiles?.length) extra.push(`${res.removedFiles.length} removed`);
      if (res.backedUpFiles?.length) extra.push(`${res.backedUpFiles.length} backed up`);
      if (res.skippedFiles?.length) extra.push(`${res.skippedFiles.length} skipped`);
      const suffix = extra.length > 0 ? ` · ${extra.join(', ')}` : '';
      showToast(
        res.warnings?.length
          ? `Generated ${res.writtenFiles.length} files with ${res.warnings.length} warning(s)${suffix}`
          : `Generated ${res.writtenFiles.length} ESP-IDF files (${res.preservedBlocksCount} user block(s) kept)${suffix}`,
        res.skippedFiles?.length ? 'error' : 'info'
      );
    } catch (err) {
      const msg = (err as Error).message;
      pushTerminalLine('stderr', `[GENERATE ERROR] ${msg}`);
      showToast(`Generation failed: ${msg}`, 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDownloadZip = async () => {
    if (!state) return;
    setIsBusy(true);
    try {
      const url = api.getDownloadUrl(state.project.id, preserveUserCode);
      const res = await fetch(url);
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = `${state.project.name.replace(/[^a-zA-Z0-9_-]/g, '_') || 'esp32_project'}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);

      const updated = await api.getProject(state.project.id);
      setState(updated);
      pushTerminalLine('system', `[GENERATE OK] Downloaded ${a.download} (${blob.size} bytes) — extract & open in VS Code`);
      showToast(`Exported ${a.download}`);
    } catch (err) {
      const msg = (err as Error).message;
      pushTerminalLine('stderr', `[EXPORT ERROR] ${msg}`);
      showToast(`Export failed: ${msg}`, 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const openNewProjectWizard = (mode: NewProjectMode) => {
    setNewProjectMode(mode);
    setNewProjectOpen(true);
  };

  const handleOpenProjectFromHome = async (id: string) => {
    setIsBusy(true);
    try {
      await loadProject(id);
      setActiveTab('pinout');
      setViewMode('workspace');
    } finally {
      setIsBusy(false);
    }
  };

  const handleCreateProject = async (payload: CreateProjectPayload) => {
    const created = await api.createProject({
      name: payload.name,
      chipTarget: payload.target,
      boardPreset: payload.boardPreset,
      flashSizeMb: payload.flashSizeMb,
      psramMode: payload.psramMode,
      presetId: payload.mode === 'preset' ? payload.presetId : 'empty',
    });
    let finalState = created;
    let importWarnings: string[] = [];
    if (payload.mode === 'import' && payload.importConfig) {
      try {
        const imp = await api.importConfig(created.project.id, {
          kind: payload.importConfig.kind,
          content: payload.importConfig.content,
        });
        finalState = imp.state;
        importWarnings = imp.summary.warnings || [];
      } catch (err) {
        // Avoid leaving an orphaned empty project behind if import validation fails
        await api.deleteProject(created.project.id).catch(() => {});
        throw err;
      }
    }
    setProjects((prev) => [finalState.project, ...prev]);
    setState(finalState);
    const envRes = await api.getEnv(finalState.project.id);
    setEnv(envRes);
    await refreshArtifacts(finalState.project.id, preserveUserCode);
    setActiveTab('pinout');
    setViewMode('workspace');
    if (importWarnings.length > 0) {
      setTerminalOpen(true);
      importWarnings.forEach((w) => pushTerminalLine('system', `[IMPORT WARNING] ${w}`));
      showToast(`Created ${finalState.project.name} with ${importWarnings.length} import warning(s)`, 'error');
    } else {
      const label =
        payload.mode === 'import'
          ? `Created & imported ${finalState.project.name}`
          : payload.mode === 'preset'
          ? `Created ${finalState.project.name} from preset`
          : `Created empty project ${finalState.project.name}`;
      showToast(`${label} (${payload.target.toUpperCase()})`);
    }
  };

  const handleDeleteProjectById = async (targetId: string) => {
    const targetName = projects.find((p) => p.id === targetId)?.name || 'project';
    try {
      await api.deleteProject(targetId);
      const remaining = projects.filter((p) => p.id !== targetId);
      setProjects(remaining);
      if (state?.project.id === targetId) {
        if (remaining.length > 0) {
          await loadProject(remaining[0].id);
        } else {
          setState(null);
          setArtifacts([]);
          setViewMode('home');
        }
      }
      showToast(`Deleted project ${targetName}`);
    } catch (err) {
      const msg = (err as Error).message;
      pushTerminalLine('stderr', `[DELETE ERROR] ${msg}`);
      showToast(`Delete failed: ${msg}`, 'error');
    }
  };

  const handleDeleteProject = async () => {
    if (!state) return;
    await handleDeleteProjectById(state.project.id);
    setViewMode('home');
  };

  const handleImport = async (body: { kind: 'sdkconfig' | 'partitions'; content?: string; fromWorkspace?: boolean }) => {
    if (!state) return;
    const res = await api.importConfig(state.project.id, body);
    setState(res.state);
    await refreshArtifacts(state.project.id, preserveUserCode);
    setTerminalOpen(true);
    const warnings = res.summary.warnings || [];
    if (warnings.length > 0) {
      warnings.forEach((w) => pushTerminalLine('system', `[IMPORT WARNING] ${w}`));
      showToast(`Imported ${body.kind} with ${warnings.length} warning(s)`, 'error');
    } else {
      showToast(`Imported ${body.kind} successfully`);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="nb-card px-8 py-6 text-center space-y-2">
          <div className="text-xl font-extrabold">ESP32 Code Symphony</div>
          <div className="text-xs font-mono text-slate-600">
            Loading SQLite workspace &amp; 6 chip hardware profiles...
          </div>
        </div>
      </div>
    );
  }

  if (error || chips.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="nb-card p-6 max-w-md space-y-3 bg-white">
          <div className="text-lg font-extrabold">Failed to initialize Studio</div>
          <div className="text-xs font-mono text-red-700">{error || 'Missing chip profiles'}</div>
          <button type="button" onClick={bootstrap} className="nb-btn bg-[#FFD600] px-4 py-2 text-xs">
            Retry
          </button>
        </div>
      </div>
    );
  }

  const inWorkspace = viewMode === 'workspace' && Boolean(state) && Boolean(activeChip);

  return (
    <div className={`min-h-screen flex flex-col gap-3 p-3 md:p-4 max-w-[1680px] mx-auto ${terminalOpen ? 'pb-60' : 'pb-6'}`}>
      {/* Pure STM32CubeMX-Style Persistent Top Bar */}
      <TopBar
        viewMode={inWorkspace ? 'workspace' : 'home'}
        chips={chips}
        activeProject={state?.project ?? null}
        targetLocked={activeTab !== 'boards'}
        terminalOpen={terminalOpen}
        onGoHome={() => setViewMode('home')}
        onChangeChip={(chipTarget) => {
          if (activeTab !== 'boards' || !state) return;
          handleStateUpdate(
            api.updateProject(state.project.id, { chipTarget }),
            `Switched target to ${chipTarget.toUpperCase()}`
          );
        }}
        onToggleTerminal={() => setTerminalOpen((o) => !o)}
      />

      {/* 4 STM32CubeMX-Style Top-Level Menus (only when a project is open) */}
      {inWorkspace && state && (
        <ModuleTabs
          activeTab={activeTab}
          onSelect={setActiveTab}
          warningCount={state.warnings.length}
        />
      )}

      {/* Active Studio View */}
      <main className="flex-1">
        {!inWorkspace && (
          <ProjectsHomePage
            projects={projects}
            chips={chips}
            activeProjectId={state?.project.id ?? null}
            isBusy={isBusy}
            onOpenProject={handleOpenProjectFromHome}
            onCreateEmpty={() => openNewProjectWizard('empty')}
            onCreateImport={() => openNewProjectWizard('import')}
            onDeleteProject={handleDeleteProjectById}
          />
        )}

        {inWorkspace && state && activeTab === 'boards' && (
          <BoardSelectorPage
            chips={chips}
            state={state}
            onSelectBoard={handleSelectBoard}
          />
        )}

        {inWorkspace && state && activeChip && activeTab === 'pinout' && (
          <PinoutConfigPage
            state={state}
            chip={activeChip}
            onSavePin={(pin) =>
              handleStateUpdate(
                api.upsertPin(state.project.id, pin),
                `Applied ${pin.signal} on GPIO${pin.gpioNum}`
              )
            }
            onResetPin={(gpio) =>
              handleStateUpdate(
                api.deletePin(state.project.id, gpio),
                `Cleared GPIO${gpio}`
              )
            }
            onSetKconfig={(key, value, category) =>
              handleStateUpdate(api.upsertKconfig(state.project.id, { key, value, category }))
            }
            onAddComponent={(registryName, versionConstraint) =>
              handleStateUpdate(
                api.addComponent(state.project.id, { registryName, versionConstraint }),
                `Added ${registryName}`
              )
            }
            onDeleteComponent={(compId) =>
              handleStateUpdate(api.deleteComponent(state.project.id, compId))
            }
            onCreateTask={(body) =>
              handleStateUpdate(api.createTask(state.project.id, body), `Added task ${body.name}`)
            }
            onUpdateTask={(taskId, body) =>
              handleStateUpdate(api.updateTask(state.project.id, taskId, body))
            }
            onDeleteTask={(taskId) =>
              handleStateUpdate(api.deleteTask(state.project.id, taskId), 'Removed task')
            }
            onCreateSync={(body) =>
              handleStateUpdate(api.createSyncObject(state.project.id, body), `Added ${body.name}`)
            }
            onDeleteSync={(syncId) =>
              handleStateUpdate(api.deleteSyncObject(state.project.id, syncId))
            }
            onCreateDma={(body) =>
              handleStateUpdate(api.createDma(state.project.id, body), `Allocated DMA for ${body.peripheral}`)
            }
            onDeleteDma={(dmaId) =>
              handleStateUpdate(api.deleteDma(state.project.id, dmaId))
            }
            onCreateLedcTimer={(body) =>
              handleStateUpdate(api.createLedcTimer(state.project.id, body), `Added LEDC Timer ${body.timerIdx}`)
            }
            onUpdateLedcTimer={(timerId, body) =>
              handleStateUpdate(api.updateLedcTimer(state.project.id, timerId, body), 'Updated LEDC timer')
            }
            onDeleteLedcTimer={(timerId) =>
              handleStateUpdate(api.deleteLedcTimer(state.project.id, timerId), 'Removed LEDC timer')
            }
            onCreateLedcChannel={(body) =>
              handleStateUpdate(api.createLedcChannel(state.project.id, body), `Bound LEDC CH${body.channelIdx}`)
            }
            onDeleteLedcChannel={(chId) =>
              handleStateUpdate(api.deleteLedcChannel(state.project.id, chId))
            }
            onCreateAdc={(body) =>
              handleStateUpdate(api.createAdc(state.project.id, body), `Added ${body.unit}_CH${body.channel}`)
            }
            onUpdateAdc={(adcId, body) =>
              handleStateUpdate(api.updateAdc(state.project.id, adcId, body))
            }
            onDeleteAdc={(adcId) =>
              handleStateUpdate(api.deleteAdc(state.project.id, adcId))
            }
            onUpdateSleep={(cfg) => handleStateUpdate(api.updateSleep(state.project.id, cfg))}
          />
        )}

        {inWorkspace && state && activeChip && activeTab === 'clock' && (
          <ClockTreePage
            state={state}
            chip={activeChip}
            onUpdateClock={(cfg) =>
              handleStateUpdate(api.updateClock(state.project.id, cfg), 'Clock tree updated')
            }
          />
        )}

        {inWorkspace && state && activeChip && activeTab === 'project' && (
          <ProjectManagerPage
            state={state}
            chip={activeChip}
            env={env}
            artifacts={artifacts}
            preserveUserCode={preserveUserCode}
            canDelete={true}
            isBusy={isBusy}
            onTogglePreserve={setPreserveUserCode}
            onUpdateProject={async (patch) => {
              const { name: _lockedName, chipTarget: _lockedChip, boardPreset: _lockedBoard, ...safePatch } = patch;
              void _lockedName;
              void _lockedChip;
              void _lockedBoard;
              if (Object.keys(safePatch).length === 0) return;
              await handleStateUpdate(api.updateProject(state.project.id, safePatch), 'Project saved');
              if (safePatch.idfPath !== undefined) {
                api.getEnv(state.project.id).then(setEnv).catch((err) => {
                  showToast(`Env check failed: ${(err as Error).message}`, 'error');
                });
              }
            }}
            onDeleteProject={handleDeleteProject}
            onPreviewArtifact={setPreviewArtifact}
            onOpenImport={() => setImportOpen(true)}
            onGenerateCode={handleGenerateCode}
            onDownloadZip={handleDownloadZip}
            onSetKconfig={(key, value, category) =>
              handleStateUpdate(api.upsertKconfig(state.project.id, { key, value, category }))
            }
            onCreatePartition={(body) =>
              handleStateUpdate(api.createPartition(state.project.id, body), `Added partition ${body.name}`)
            }
            onUpdatePartition={(partId, body) =>
              handleStateUpdate(api.updatePartition(state.project.id, partId, body), 'Partition updated')
            }
            onDeletePartition={(partId) =>
              handleStateUpdate(api.deletePartition(state.project.id, partId))
            }
            onResetPartitions={() =>
              handleStateUpdate(api.resetPartitions(state.project.id), 'Partitions reset to default')
            }
          />
        )}
      </main>

      {/* Subtle Real Workspace Footer Bar */}
      <footer className="nb-card-sm px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono bg-white">
        {state && activeChip ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>Target: <strong>{activeChip.shortName}</strong></span>
            <span>·</span>
            <span>Board: <strong>{state.project.boardPreset}</strong></span>
            <span>·</span>
            <span>Flash: <strong>{state.project.flashSizeMb}MB</strong></span>
            <span>·</span>
            <span>DRAM Free (est.): <strong>{state.estimates.internalDramFreeKb} KB</strong></span>
            {state.estimates.psramTotalMb > 0 && (
              <>
                <span>·</span>
                <span>PSRAM: <strong>{state.estimates.psramTotalMb}MB {state.project.psramMode.toUpperCase()}</strong></span>
              </>
            )}
          </div>
        ) : (
          <div className="text-slate-600">
            No project saved yet · Click <strong>Create New Project</strong> to get started
          </div>
        )}
        {env?.detected && (
          <div className="text-slate-600">
            {`ESP-IDF ${env.idfVersion || ''} detected · Open generated project in VS Code to build/flash`}
          </div>
        )}
      </footer>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-20 right-5 z-50 nb-card-sm px-4 py-2 text-xs font-extrabold ${
            toast.tone === 'error' ? 'bg-[#FF6B9D] text-black' : 'bg-[#FFD600] text-black'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Collapsible Generation & Validation Console */}
      <BottomTerminal
        open={terminalOpen}
        lines={terminalLines}
        wsState={wsState}
        onClear={() => setTerminalLines([])}
        onClose={() => setTerminalOpen(false)}
      />

      {/* Modals */}
      <CodePreviewModal artifact={previewArtifact} onClose={() => setPreviewArtifact(null)} />
      {state && activeChip && (
        <GenerateSkillsModal
          open={skillsModalOpen}
          project={state.project}
          chip={activeChip}
          isBusy={isBusy}
          onClose={() => setSkillsModalOpen(false)}
          onConfirm={executeGenerateCode}
        />
      )}
      {state && (
        <ReverseSyncModal
          open={importOpen}
          workspacePath={state.project.workspacePath}
          onClose={() => setImportOpen(false)}
          onImport={handleImport}
        />
      )}
      <NewProjectModal
        open={newProjectOpen}
        initialMode={newProjectMode}
        chips={chips}
        onClose={() => setNewProjectOpen(false)}
        onCreate={handleCreateProject}
      />
    </div>
  );
}
