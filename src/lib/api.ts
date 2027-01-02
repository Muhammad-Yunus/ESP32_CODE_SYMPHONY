import type {
  ChipProfile,
  ChipTarget,
  GeneratedArtifact,
  IdfEnvStatus,
  ProjectFullState,
  ProjectRecord,
  SkillsInstallOptions,
  WsServerMessage,
} from '../../shared/types.ts';
import type { ProjectPresetId } from '../../shared/projectPresets.ts';

export type WsConnectionState = 'connecting' | 'open' | 'reconnecting' | 'closed';

async function jsonReq<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text.trim()) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new Error(
        res.ok
          ? `Server returned invalid JSON for ${url}`
          : `HTTP ${res.status}: ${text.slice(0, 180)}`
      );
    }
  }
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `HTTP ${res.status} on ${url}`);
  }
  return data as T;
}

export const api = {
  getEnv: (projectId?: string) =>
    jsonReq<IdfEnvStatus>(projectId ? `/api/env?projectId=${encodeURIComponent(projectId)}` : '/api/env'),
  getChips: () => jsonReq<ChipProfile[]>('/api/chips'),
  getProjects: () => jsonReq<ProjectRecord[]>('/api/projects'),
  createProject: (body: {
    name: string;
    chipTarget: ChipTarget;
    boardPreset?: string;
    flashSizeMb?: number;
    psramMode?: 'none' | 'quad' | 'octal' | 'hex';
    presetId?: ProjectPresetId;
  }) => jsonReq<ProjectFullState>('/api/projects', { method: 'POST', body: JSON.stringify(body) }),
  getProject: (id: string) => jsonReq<ProjectFullState>(`/api/projects/${id}`),
  updateProject: (id: string, body: Partial<ProjectRecord>) =>
    jsonReq<ProjectFullState>(`/api/projects/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteProject: (id: string) =>
    jsonReq<{ ok: boolean; deletedId: string }>(`/api/projects/${id}`, { method: 'DELETE' }),

  upsertPin: (projectId: string, body: {
    gpioNum: number;
    peripheral: string;
    signal: string;
    userLabel?: string;
    ioMode: string;
    pullMode: string;
    driveStrength: number;
    isRtcWakeup: boolean;
  }) => jsonReq<ProjectFullState>(`/api/projects/${projectId}/pins`, { method: 'PUT', body: JSON.stringify(body) }),
  deletePin: (projectId: string, gpio: number) =>
    jsonReq<ProjectFullState>(`/api/projects/${projectId}/pins/${gpio}`, { method: 'DELETE' }),

  createTask: (projectId: string, body: {
    name: string;
    coreAffinity: number;
    stackSize: number;
    priority: number;
    entryFn?: string;
    isStaticAlloc?: boolean;
  }) => jsonReq<ProjectFullState>(`/api/projects/${projectId}/tasks`, { method: 'POST', body: JSON.stringify(body) }),
  updateTask: (projectId: string, taskId: string, body: Record<string, unknown>) =>
    jsonReq<ProjectFullState>(`/api/projects/${projectId}/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteTask: (projectId: string, taskId: string) =>
    jsonReq<ProjectFullState>(`/api/projects/${projectId}/tasks/${taskId}`, { method: 'DELETE' }),

  createSyncObject: (projectId: string, body: {
    name: string;
    type: string;
    length: number;
    itemSize: number;
  }) => jsonReq<ProjectFullState>(`/api/projects/${projectId}/sync-objects`, { method: 'POST', body: JSON.stringify(body) }),
  deleteSyncObject: (projectId: string, syncId: string) =>
    jsonReq<ProjectFullState>(`/api/projects/${projectId}/sync-objects/${syncId}`, { method: 'DELETE' }),

  createPartition: (projectId: string, body: {
    name: string;
    type: 'app' | 'data';
    subtype: string;
    sizeBytes: number;
    flags?: string;
  }) => jsonReq<ProjectFullState>(`/api/projects/${projectId}/partitions`, { method: 'POST', body: JSON.stringify(body) }),
  updatePartition: (projectId: string, partId: string, body: Record<string, unknown>) =>
    jsonReq<ProjectFullState>(`/api/projects/${projectId}/partitions/${partId}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deletePartition: (projectId: string, partId: string) =>
    jsonReq<ProjectFullState>(`/api/projects/${projectId}/partitions/${partId}`, { method: 'DELETE' }),
  resetPartitions: (projectId: string) =>
    jsonReq<ProjectFullState>(`/api/projects/${projectId}/partitions/reset`, { method: 'POST' }),

  updateClock: (projectId: string, body: {
    xtalMhz: number;
    cpuFreqMhz: number;
    apbFreqMhz: number;
    rtcFastSrc: string;
    rtcSlowSrc: string;
    flashFreqMhz: number;
    flashMode: string;
  }) => jsonReq<ProjectFullState>(`/api/projects/${projectId}/clock`, { method: 'PUT', body: JSON.stringify(body) }),

  createDma: (projectId: string, body: {
    channelIdx: number;
    peripheral: string;
    direction: string;
    priority: number;
  }) => jsonReq<ProjectFullState>(`/api/projects/${projectId}/dma`, { method: 'POST', body: JSON.stringify(body) }),
  deleteDma: (projectId: string, dmaId: string) =>
    jsonReq<ProjectFullState>(`/api/projects/${projectId}/dma/${dmaId}`, { method: 'DELETE' }),

  createLedcTimer: (projectId: string, body: {
    timerIdx: number;
    speedMode: string;
    dutyResolution: number;
    freqHz: number;
  }) => jsonReq<ProjectFullState>(`/api/projects/${projectId}/ledc/timers`, { method: 'POST', body: JSON.stringify(body) }),
  updateLedcTimer: (projectId: string, timerId: string, body: Record<string, unknown>) =>
    jsonReq<ProjectFullState>(`/api/projects/${projectId}/ledc/timers/${timerId}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteLedcTimer: (projectId: string, timerId: string) =>
    jsonReq<ProjectFullState>(`/api/projects/${projectId}/ledc/timers/${timerId}`, { method: 'DELETE' }),

  createLedcChannel: (projectId: string, body: {
    channelIdx: number;
    timerIdx: number;
    gpioNum: number;
    defaultDuty: number;
    hpoint?: number;
  }) => jsonReq<ProjectFullState>(`/api/projects/${projectId}/ledc/channels`, { method: 'POST', body: JSON.stringify(body) }),
  deleteLedcChannel: (projectId: string, chId: string) =>
    jsonReq<ProjectFullState>(`/api/projects/${projectId}/ledc/channels/${chId}`, { method: 'DELETE' }),

  createAdc: (projectId: string, body: {
    unit: 'ADC1' | 'ADC2';
    channel: number;
    gpioNum: number;
    attenuation: string;
    bitWidth: number;
    enableCali: boolean;
  }) => jsonReq<ProjectFullState>(`/api/projects/${projectId}/adc`, { method: 'POST', body: JSON.stringify(body) }),
  updateAdc: (projectId: string, adcId: string, body: Record<string, unknown>) =>
    jsonReq<ProjectFullState>(`/api/projects/${projectId}/adc/${adcId}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteAdc: (projectId: string, adcId: string) =>
    jsonReq<ProjectFullState>(`/api/projects/${projectId}/adc/${adcId}`, { method: 'DELETE' }),

  updateSleep: (projectId: string, body: {
    mode: 'light' | 'deep';
    wakeupSourcesJson: string;
    batteryMah: number;
    activeCurrentMa: number;
    sleepCurrentUa: number;
    activeMs: number;
    sleepMs: number;
  }) => jsonReq<ProjectFullState>(`/api/projects/${projectId}/sleep`, { method: 'PUT', body: JSON.stringify(body) }),

  upsertKconfig: (projectId: string, body: {
    key: string;
    value: string;
    category: string;
  }) => jsonReq<ProjectFullState>(`/api/projects/${projectId}/kconfig`, { method: 'PUT', body: JSON.stringify(body) }),

  addComponent: (projectId: string, body: { registryName: string; versionConstraint: string }) =>
    jsonReq<ProjectFullState>(`/api/projects/${projectId}/components`, { method: 'POST', body: JSON.stringify(body) }),
  deleteComponent: (projectId: string, compId: string) =>
    jsonReq<ProjectFullState>(`/api/projects/${projectId}/components/${compId}`, { method: 'DELETE' }),

  getArtifacts: (projectId: string, preserve = true) =>
    jsonReq<{ artifacts: GeneratedArtifact[]; workspacePath: string; workspaceWarning?: string }>(
      `/api/projects/${projectId}/artifacts?preserve=${preserve}`
    ),
  syncWorkspace: (projectId: string, preserveUserCode = true, skills?: SkillsInstallOptions) =>
    jsonReq<{
      ok: boolean;
      workspacePath: string;
      writtenFiles: string[];
      removedFiles?: string[];
      backedUpFiles?: string[];
      skippedFiles?: string[];
      orphanedUserBlocks?: string[];
      preservedBlocksCount: number;
      installedSkills?: string[];
      staleSdkconfig?: boolean;
      backupDir?: string;
      warnings?: string[];
    }>(
      `/api/projects/${projectId}/sync`,
      { method: 'POST', body: JSON.stringify({ preserveUserCode, ...(skills ? { skills } : {}) }) }
    ),
  getDownloadUrl: (projectId: string, preserve = true) =>
    `/api/projects/${encodeURIComponent(projectId)}/download?preserve=${preserve}`,
  importConfig: (projectId: string, body: { kind: 'sdkconfig' | 'partitions'; content?: string; fromWorkspace?: boolean }) =>
    jsonReq<{
      ok: boolean;
      summary: { warnings?: string[]; skippedLines?: number; importedKeys?: number; importedCount?: number };
      state: ProjectFullState;
    }>(
      `/api/projects/${projectId}/import`,
      { method: 'POST', body: JSON.stringify(body) }
    ),
};

export function connectStudioWs(
  onMessage: (msg: WsServerMessage) => void,
  onStatus?: (state: WsConnectionState, detail?: string) => void
): () => void {
  let ws: WebSocket | null = null;
  let closed = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const connect = (isRetry: boolean) => {
    if (closed) return;
    onStatus?.(isRetry ? 'reconnecting' : 'connecting');
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    ws.onopen = () => {
      onStatus?.('open');
    };
    ws.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(ev.data) as WsServerMessage;
        onMessage(parsed);
      } catch (err) {
        onStatus?.('open', `Malformed WS frame ignored: ${(err as Error).message}`);
      }
    };
    ws.onerror = () => {
      onStatus?.('reconnecting', 'WebSocket stream error');
    };
    ws.onclose = () => {
      if (!closed) {
        onStatus?.('reconnecting', 'Connection lost — retrying in 2s');
        retryTimer = setTimeout(() => connect(true), 2000);
      } else {
        onStatus?.('closed');
      }
    };
  };

  connect(false);

  return () => {
    closed = true;
    if (retryTimer) clearTimeout(retryTimer);
    ws?.close();
  };
}
