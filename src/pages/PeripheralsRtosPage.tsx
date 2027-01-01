import { useEffect, useState } from 'react';
import {
  Plus,
  Trash2,
  Cpu,
  Layers,
  Activity,
  Gauge,
  AlertTriangle,
  Zap,
  Pencil,
  Check,
  X,
  LayoutGrid,
  ArrowUpRight,
} from 'lucide-react';
import type { ChipProfile, KconfigCategory, LedcTimerConfig, ProjectFullState } from '../../shared/types.ts';

interface PeripheralsRtosPageProps {
  state: ProjectFullState;
  chip: ChipProfile;
  onJumpToPinout: () => void;
  onSetKconfig: (key: string, value: string, category: KconfigCategory) => Promise<void>;
  onCreateTask: (body: {
    name: string;
    coreAffinity: number;
    stackSize: number;
    priority: number;
    isStaticAlloc?: boolean;
  }) => Promise<void>;
  onUpdateTask: (taskId: string, body: Record<string, unknown>) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onCreateSync: (body: { name: string; type: string; length: number; itemSize: number }) => Promise<void>;
  onDeleteSync: (syncId: string) => Promise<void>;
  onCreateDma: (body: { channelIdx: number; peripheral: string; direction: string; priority: number }) => Promise<void>;
  onDeleteDma: (dmaId: string) => Promise<void>;
  onCreateLedcTimer: (body: {
    timerIdx: number;
    speedMode: string;
    dutyResolution: number;
    freqHz: number;
  }) => Promise<void>;
  onUpdateLedcTimer: (timerId: string, body: Record<string, unknown>) => Promise<void>;
  onDeleteLedcTimer: (timerId: string) => Promise<void>;
  onCreateLedcChannel: (body: { channelIdx: number; timerIdx: number; gpioNum: number; defaultDuty: number }) => Promise<void>;
  onDeleteLedcChannel: (chId: string) => Promise<void>;
  onCreateAdc: (body: {
    unit: 'ADC1' | 'ADC2';
    channel: number;
    gpioNum: number;
    attenuation: string;
    bitWidth: number;
    enableCali: boolean;
  }) => Promise<void>;
  onUpdateAdc: (adcId: string, body: Record<string, unknown>) => Promise<void>;
  onDeleteAdc: (adcId: string) => Promise<void>;
  forcedSubView?: SubView;
  embedded?: boolean;
}

export type SubView = 'matrix' | 'rtos' | 'dma' | 'ledc' | 'adc';

const PERIPH_KCONFIG_MAP: Record<string, { key: string; label: string }> = {
  GPIO: { key: 'CONFIG_GPIO_CTRL_FUNC_IN_IRAM', label: 'GPIO in IRAM' },
  UART0: { key: 'CONFIG_UART_ISR_IN_IRAM', label: 'UART ISR in IRAM' },
  UART1: { key: 'CONFIG_UART_ISR_IN_IRAM', label: 'UART ISR in IRAM' },
  UART2: { key: 'CONFIG_UART_ISR_IN_IRAM', label: 'UART ISR in IRAM' },
  I2C0: { key: 'CONFIG_I2C_ENABLE_SLAVE_DRIVER_VERSION_2', label: 'I2C Slave v2' },
  I2C1: { key: 'CONFIG_I2C_ENABLE_SLAVE_DRIVER_VERSION_2', label: 'I2C Slave v2' },
  SPI2: { key: 'CONFIG_SPI_MASTER_IN_IRAM', label: 'SPI Master IRAM' },
  SPI3: { key: 'CONFIG_SPI_MASTER_IN_IRAM', label: 'SPI Master IRAM' },
  RMT: { key: 'CONFIG_RMT_ISR_IRAM_SAFE', label: 'RMT IRAM-safe' },
  TWAI: { key: 'CONFIG_TWAI_ISR_IN_IRAM', label: 'TWAI ISR IRAM' },
  GPTIMER: { key: 'CONFIG_GPTIMER_CTRL_FUNC_IN_IRAM', label: 'GPTimer IRAM' },
  LEDC: { key: 'CONFIG_LEDC_CTRL_FUNC_IN_IRAM', label: 'LEDC IRAM' },
  ADC1: { key: 'CONFIG_ADC_ONESHOT_CTRL_FUNC_IN_IRAM', label: 'ADC IRAM' },
  ADC2: { key: 'CONFIG_ADC_ONESHOT_CTRL_FUNC_IN_IRAM', label: 'ADC IRAM' },
  WIFI: { key: 'CONFIG_ESP_WIFI_ENABLED', label: 'Enable Wi-Fi' },
  BT: { key: 'CONFIG_BT_ENABLED', label: 'Enable BT/BLE' },
  IEEE802154: { key: 'CONFIG_IEEE802154_ENABLED', label: 'Enable 802.15.4' },
  SDIO: { key: 'CONFIG_ESP_HOSTED_ENABLED', label: 'ESP-Hosted' },
};

export function PeripheralsRtosPage({
  state,
  chip,
  onJumpToPinout,
  onSetKconfig,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onCreateSync,
  onDeleteSync,
  onCreateDma,
  onDeleteDma,
  onCreateLedcTimer,
  onUpdateLedcTimer,
  onDeleteLedcTimer,
  onCreateLedcChannel,
  onDeleteLedcChannel,
  onCreateAdc,
  onUpdateAdc,
  onDeleteAdc,
  forcedSubView,
  embedded = false,
}: PeripheralsRtosPageProps) {
  const [internalSubView, setSubView] = useState<SubView>('rtos');
  const subView = forcedSubView ?? internalSubView;
  const [newTaskName, setNewTaskName] = useState('');
  const [newTaskCore, setNewTaskCore] = useState<number>(chip.cores === 1 ? 0 : 1);
  const [newTaskStack, setNewTaskStack] = useState(4096);
  const [newTaskPrio, setNewTaskPrio] = useState(3);
  const [newTaskStatic, setNewTaskStatic] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTaskStack, setEditTaskStack] = useState(4096);
  const [editTaskPrio, setEditTaskPrio] = useState(3);

  const [newSyncName, setNewSyncName] = useState('');
  const [newSyncType, setNewSyncType] = useState<'queue' | 'mutex' | 'semaphore' | 'event_group'>('queue');
  const [newSyncLength, setNewSyncLength] = useState(16);
  const [newSyncItemSize, setNewSyncItemSize] = useState(8);

  const [newDmaPeriph, setNewDmaPeriph] = useState(chip.dma.peripherals[0] || 'SPI2');
  const [newDmaDir, setNewDmaDir] = useState<'tx' | 'rx' | 'both'>('both');

  const [newLedcGpio, setNewLedcGpio] = useState(chip.pins[0]?.gpio ?? 0);
  const [newLedcTimer, setNewLedcTimer] = useState(state.ledcTimers[0]?.timerIdx ?? 0);
  const [newTimerMode, setNewTimerMode] = useState<'LOW_SPEED' | 'HIGH_SPEED'>('LOW_SPEED');
  const [newTimerRes, setNewTimerRes] = useState(13);
  const [newTimerFreq, setNewTimerFreq] = useState(5000);
  const [editingTimerId, setEditingTimerId] = useState<string | null>(null);
  const [editTimerMode, setEditTimerMode] = useState<string>('LOW_SPEED');
  const [editTimerRes, setEditTimerRes] = useState<number>(13);
  const [editTimerFreq, setEditTimerFreq] = useState<number>(5000);

  const adcPins = chip.pins.filter((p) => p.adc);
  const [newAdcGpio, setNewAdcGpio] = useState(adcPins[0]?.gpio ?? chip.pins[0]?.gpio ?? 1);
  const [newAdcAtten, setNewAdcAtten] = useState('12dB');
  const [newAdcBitWidth, setNewAdcBitWidth] = useState(12);
  const [newAdcCali, setNewAdcCali] = useState(true);

  useEffect(() => {
    setNewTaskCore(chip.cores === 1 ? 0 : 1);
    setNewDmaPeriph(chip.dma.peripherals[0] || '');
    const safeGpio =
      chip.pins.find((p) => !p.inputOnly && !p.flashPsram)?.gpio ?? chip.pins[0]?.gpio ?? 0;
    setNewLedcGpio(safeGpio);
    setNewTimerMode('LOW_SPEED');
    const firstAdc = chip.pins.find((p) => p.adc)?.gpio ?? chip.pins[0]?.gpio ?? 0;
    setNewAdcGpio(firstAdc);
    setEditingTimerId(null);
    setEditingTaskId(null);
  }, [chip.id, state.project.id]);

  useEffect(() => {
    if (state.ledcTimers.length > 0 && !state.ledcTimers.some((t) => t.timerIdx === newLedcTimer)) {
      setNewLedcTimer(state.ledcTimers[0].timerIdx);
    }
  }, [state.ledcTimers, newLedcTimer]);

  const startEditTimer = (t: LedcTimerConfig) => {
    setEditingTimerId(t.id);
    setEditTimerMode(t.speedMode);
    setEditTimerRes(t.dutyResolution);
    setEditTimerFreq(t.freqHz);
  };

  const nextAvailableTimerIdx = () => {
    for (let i = 0; i < chip.features.ledcTimers; i++) {
      if (!state.ledcTimers.some((t) => t.timerIdx === i)) return i;
    }
    return -1;
  };

  const nextAvailableLedcChannelIdx = () => {
    for (let i = 0; i < chip.features.ledcChannels; i++) {
      if (!state.ledcChannels.some((c) => c.channelIdx === i)) return i;
    }
    return state.ledcChannels.length;
  };

  const { estimates } = state;
  const dramPct = Math.min(100, Math.round((estimates.internalDramUsedKb / estimates.internalDramTotalKb) * 100));
  const psramPct =
    estimates.psramTotalMb > 0
      ? Math.min(100, Math.round((estimates.psramUsedMb / estimates.psramTotalMb) * 100))
      : 0;

  return (
    <div className={embedded ? 'space-y-4' : 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-start'}>
      {/* Left Module Sub-nav */}
      {!embedded && (
      <aside className="lg:col-span-3 nb-card p-3 space-y-2">
        <div className="text-xs font-extrabold uppercase tracking-wide border-b-2 border-black pb-2 px-1">
          Module Categories
        </div>
        {[
          {
            id: 'matrix' as SubView,
            label: 'All Peripherals Matrix',
            icon: LayoutGrid,
            count: chip.peripheralTree.reduce((sum, c) => sum + c.items.length, 0),
          },
          { id: 'rtos' as SubView, label: 'FreeRTOS Tasks & IPC', icon: Layers, count: state.rtosTasks.length },
          { id: 'dma' as SubView, label: chip.dma.type === 'gdma' ? 'GDMA Crossbar Matrix' : 'Legacy DMA Links', icon: Zap, count: state.dmaChannels.length },
          { id: 'ledc' as SubView, label: `LEDC PWM (0–${chip.features.ledcTimers - 1})`, icon: Activity, count: state.ledcChannels.length },
          { id: 'adc' as SubView, label: 'ADC1 / ADC2 Calibrated', icon: Gauge, count: state.adcConfigs.length },
        ].map((item) => {
          const Icon = item.icon;
          const active = subView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubView(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg border-2 border-black text-xs font-bold transition-all ${
                active ? 'bg-[#38BDF8] shadow-[3px_3px_0_#000]' : 'bg-white hover:bg-slate-50'
              }`}
            >
              <span className="flex items-center gap-2">
                <Icon className="w-4 h-4 shrink-0" strokeWidth={2.4} />
                <span>{item.label}</span>
              </span>
              <span className="font-mono text-[10px] bg-white px-1.5 py-0.5 rounded border border-black">
                {item.count}
              </span>
            </button>
          );
        })}

        {/* Chip Architecture Highlights */}
        <div className="mt-3 p-3 rounded-lg border-2 border-black bg-[#FFE066]/45 text-xs space-y-1">
          <div className="font-extrabold flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5" /> {chip.shortName} Capabilities
          </div>
          <div className="font-mono text-[11px]">
            Cores: {chip.cores} {chip.hasLpCore ? '+ LP Core' : ''}
          </div>
          <div className="font-mono text-[11px]">
            RMT: {chip.features.rmtChannels}ch · PCNT: {chip.features.pcntUnits}u
          </div>
          <div className="font-mono text-[11px]">
            Touch: {chip.features.touch ? 'Yes' : 'No'} · DAC: {chip.features.dac ? 'Yes' : 'No'}
          </div>
          <div className="font-mono text-[11px]">
            ADC Cali: {chip.adcCaliScheme === 'line_fitting' ? 'Line Fitting' : 'Curve Fitting'}
          </div>
          {chip.features.mipiCsi && (
            <div className="font-mono text-[10.5px] font-bold pt-1">
              High-Speed: MIPI-CSI, MIPI-DSI, USB 2.0 HS, H.264/PPA
            </div>
          )}
        </div>
      </aside>
      )}

      {/* Main Content Panel */}
      <div className={embedded ? 'space-y-4' : 'lg:col-span-9 space-y-4'}>
        {/* DRAM vs PSRAM Budget Estimator Bar */}
        {!embedded && (
        <div className="nb-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-extrabold uppercase">
                Memory Budget Estimator (Internal DRAM vs PSRAM)
              </div>
              <div className="text-xs text-slate-600">
                Pre-Build Static Estimate (exact values from <code>idf.py size</code>)
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="nb-pill bg-[#FFE066] px-2.5 py-0.5 text-[10.5px] font-mono">
                DMA Used (est.): {estimates.dmaCapableUsedKb} KB
              </span>
              <span
                className={`nb-pill px-2.5 py-0.5 text-[10.5px] font-mono ${
                  dramPct > 85 ? 'bg-[#FF6B9D]' : 'bg-[#4ADE80]'
                }`}
              >
                {dramPct > 85 ? 'Tight Margin' : 'Safe Memory Margin'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <div className="flex justify-between text-xs font-bold font-mono">
                <span>Internal DRAM (est.)</span>
                <span>{estimates.internalDramTotalKb} KB</span>
              </div>
              <div className="h-5 w-full rounded-md border-2 border-black bg-[#FEF9C3] overflow-hidden">
                <div
                  className={`h-full border-r-2 border-black transition-all ${
                    dramPct > 85 ? 'bg-[#FF6B9D]' : 'bg-[#FFD600]'
                  }`}
                  style={{ width: `${dramPct}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] font-mono text-slate-700">
                <span>{estimates.internalDramUsedKb} KB Used ({dramPct}%)</span>
                <span>{estimates.internalDramFreeKb} KB Free</span>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs font-bold font-mono">
                <span>External PSRAM ({state.project.psramMode.toUpperCase()})</span>
                <span>{estimates.psramTotalMb} MB</span>
              </div>
              <div className="h-5 w-full rounded-md border-2 border-black bg-[#E0F2FE] overflow-hidden">
                <div
                  className="h-full bg-[#38BDF8] border-r-2 border-black transition-all"
                  style={{ width: `${psramPct}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] font-mono text-slate-700">
                <span>
                  {estimates.psramTotalMb > 0
                    ? `${estimates.psramUsedMb} MB Used (est.)`
                    : 'Not supported / disabled'}
                </span>
                <span>{estimates.psramFreeMb} MB Free</span>
              </div>
            </div>
          </div>
        </div>
        )}

        {/* SubView 0: Complete Exposed Hardware Peripheral Matrix */}
        {subView === 'matrix' && (
          <div className="space-y-4">
            {chip.peripheralTree.map((cat) => (
              <div key={cat.category} className="nb-card p-4 space-y-3">
                <div className="flex items-center justify-between border-b-2 border-black pb-2">
                  <h3 className="text-sm font-extrabold uppercase">{cat.category}</h3>
                  <span className="font-mono text-[10.5px] font-bold">
                    {cat.items.length} peripheral(s)
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                  {cat.items.map((item) => {
                    const assignedPins = state.pins.filter((p) => p.peripheral === item.id);
                    const kcOpt = PERIPH_KCONFIG_MAP[item.id];
                    const kcVal = kcOpt
                      ? state.kconfigOverrides.find((k) => k.key === kcOpt.key)?.value === 'y'
                      : false;
                    return (
                      <div
                        key={item.id}
                        className="p-3 rounded-lg border-2 border-black bg-white flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-extrabold text-xs truncate">{item.label}</div>
                            <div className="font-mono text-[10px] text-slate-600">{item.id}</div>
                          </div>
                          <button
                            type="button"
                            onClick={onJumpToPinout}
                            title="Assign pins in Pinout & Chip View"
                            className="p-1 rounded border border-black bg-[#F8FAFC] hover:bg-[#FFE066] shrink-0"
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="text-[10.5px] font-mono text-slate-700">
                          {assignedPins.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {assignedPins.map((p) => (
                                <span
                                  key={p.id}
                                  className="px-1.5 py-0.5 rounded bg-[#4ADE80]/40 border border-black font-bold"
                                >
                                  IO{p.gpioNum}:{p.signal}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-slate-400">No pins mapped yet</span>
                          )}
                        </div>

                        {kcOpt && (
                          <button
                            type="button"
                            onClick={async () => {
                              const nextVal = kcVal ? 'n' : 'y';
                              const cat =
                                item.id === 'WIFI' || item.id === 'BT' || item.id === 'IEEE802154' || item.id === 'SDIO'
                                  ? 'wireless'
                                  : 'system';
                              await onSetKconfig(kcOpt.key, nextVal, cat);
                              if (kcOpt.key === 'CONFIG_ESP_HOSTED_ENABLED') {
                                await onSetKconfig('CONFIG_ESP_HOSTED_SDIO_HOST_INTERFACE', nextVal, 'wireless');
                              } else if (kcOpt.key === 'CONFIG_BT_ENABLED' && nextVal === 'y') {
                                const hasBluedroid =
                                  state.kconfigOverrides.find((k) => k.key === 'CONFIG_BT_BLUEDROID_ENABLED')?.value === 'y';
                                if (!hasBluedroid) {
                                  await onSetKconfig('CONFIG_BT_NIMBLE_ENABLED', 'y', 'wireless');
                                  await onSetKconfig('CONFIG_BT_BLUEDROID_ENABLED', 'n', 'wireless');
                                }
                              }
                            }}
                            className={`w-full px-2 py-1 rounded border-2 border-black text-[10px] font-mono font-bold flex items-center justify-between ${
                              kcVal ? 'bg-[#4ADE80]' : 'bg-slate-100 hover:bg-slate-200'
                            }`}
                          >
                            <span>{kcOpt.label}</span>
                            <span>{kcVal ? 'ON' : 'OFF'}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* SubView 1: FreeRTOS Tasks & Sync */}
        {subView === 'rtos' && (
          <div className="space-y-4">
            <div className="nb-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-extrabold">FreeRTOS Task Architect</h3>
                  <p className="text-xs text-slate-600">
                    {chip.cores === 1
                      ? `${chip.shortName} is single-core — Core Affinity is locked to Core 0.`
                      : `Dual-core SMP enabled — assign tasks to Core 0, Core 1, or Any Core.`}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto border-2 border-black rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-[#E0F7FA] border-b-2 border-black">
                    <tr className="text-left uppercase text-[11px] font-extrabold">
                      <th className="px-3 py-2">Task Name</th>
                      <th className="px-3 py-2">Core Affinity</th>
                      <th className="px-3 py-2">Stack Size</th>
                      <th className="px-3 py-2">Priority</th>
                      <th className="px-3 py-2">Alloc</th>
                      <th className="px-3 py-2">Enabled</th>
                      <th className="px-3 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y-2 divide-black/10">
                    {state.rtosTasks.map((task) => {
                      const isEditing = editingTaskId === task.id;
                      return (
                      <tr key={task.id} className="bg-white">
                        <td className="px-3 py-2 font-mono font-bold">{task.name}</td>
                        <td className="px-3 py-2">
                          <select
                            value={chip.cores === 1 ? 0 : task.coreAffinity}
                            disabled={chip.cores === 1}
                            onChange={(e) =>
                              onUpdateTask(task.id, { coreAffinity: Number(e.target.value) })
                            }
                            className={`nb-select py-1 text-[11px] font-mono ${
                              task.coreAffinity === 0
                                ? 'bg-[#FF6B9D]'
                                : task.coreAffinity === 1
                                ? 'bg-[#4ADE80]'
                                : 'bg-[#7DD3FC]'
                            } disabled:opacity-80`}
                          >
                            <option value={0} className="bg-white">
                              CORE 0
                            </option>
                            {chip.cores > 1 && (
                              <>
                                <option value={1} className="bg-white">
                                  CORE 1
                                </option>
                                <option value={-1} className="bg-white">
                                  ANY CORE
                                </option>
                              </>
                            )}
                          </select>
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {isEditing ? (
                            <input
                              type="number"
                              step={512}
                              min={1024}
                              max={65536}
                              value={editTaskStack}
                              onChange={(e) => setEditTaskStack(Number(e.target.value))}
                              className="nb-input w-24 py-0.5 px-1.5 text-[11px] font-mono"
                              aria-label={`${task.name} stack size`}
                            />
                          ) : (
                            `${task.stackSize} B`
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {isEditing ? (
                            <input
                              type="number"
                              min={0}
                              max={24}
                              value={editTaskPrio}
                              onChange={(e) => setEditTaskPrio(Number(e.target.value))}
                              className="nb-input w-16 py-0.5 px-1.5 text-[11px] font-mono"
                              aria-label={`${task.name} priority`}
                            />
                          ) : (
                            `Priority: ${task.priority}`
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateTask(task.id, { isStaticAlloc: !task.isStaticAlloc })
                            }
                            title="Toggle xTaskCreateStaticPinnedToCore vs dynamic"
                            className={`px-2 py-0.5 rounded border-2 border-black text-[10px] font-mono font-bold ${
                              task.isStaticAlloc ? 'bg-[#FFE066]' : 'bg-white'
                            }`}
                          >
                            {task.isStaticAlloc ? 'STATIC' : 'DYNAMIC'}
                          </button>
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => onUpdateTask(task.id, { enabled: !task.enabled })}
                            className={`px-2.5 py-0.5 rounded-full border-2 border-black text-[10.5px] font-bold ${
                              task.enabled ? 'bg-[#4ADE80]' : 'bg-slate-200'
                            }`}
                          >
                            {task.enabled ? 'ON' : 'OFF'}
                          </button>
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                title="Save stack & priority"
                                onClick={async () => {
                                  const safeStack = Math.min(65536, Math.max(1024, Math.round(Number(editTaskStack) || 1024)));
                                  const safePrio = Math.min(24, Math.max(0, Math.round(Number(editTaskPrio) || 0)));
                                  await onUpdateTask(task.id, { stackSize: safeStack, priority: safePrio });
                                  setEditingTaskId(null);
                                }}
                                className="p-1 rounded border border-black bg-[#4ADE80]"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Cancel edit"
                                onClick={() => setEditingTaskId(null)}
                                className="p-1 rounded border border-black bg-white"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                title="Edit stack size & priority"
                                onClick={() => {
                                  setEditingTaskId(task.id);
                                  setEditTaskStack(task.stackSize);
                                  setEditTaskPrio(task.priority);
                                }}
                                className="p-1 rounded border border-black hover:bg-[#FFE066]"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteTask(task.id)}
                                className="p-1 rounded border border-black hover:bg-[#FF6B9D]"
                                title="Delete task"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Add Task Form */}
              <div className="flex flex-wrap items-end gap-2 pt-2 border-t border-black/15">
                <div className="flex-1 min-w-[140px]">
                  <label className="block text-[10px] font-extrabold uppercase mb-1">Name</label>
                  <input
                    value={newTaskName}
                    onChange={(e) => setNewTaskName(e.target.value)}
                    placeholder="TelemetryTask"
                    className="nb-input w-full py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-extrabold uppercase mb-1">Core</label>
                  <select
                    value={chip.cores === 1 ? 0 : newTaskCore}
                    disabled={chip.cores === 1}
                    onChange={(e) => setNewTaskCore(Number(e.target.value))}
                    className="nb-select py-1.5 text-xs font-mono"
                  >
                    <option value={0}>Core 0</option>
                    {chip.cores > 1 && <option value={1}>Core 1</option>}
                    {chip.cores > 1 && <option value={-1}>Any</option>}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-extrabold uppercase mb-1">Stack (B)</label>
                  <input
                    type="number"
                    step={512}
                    min={1024}
                    value={newTaskStack}
                    onChange={(e) => setNewTaskStack(Number(e.target.value))}
                    className="nb-input w-24 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-extrabold uppercase mb-1">Prio</label>
                  <input
                    type="number"
                    min={0}
                    max={24}
                    value={newTaskPrio}
                    onChange={(e) => setNewTaskPrio(Number(e.target.value))}
                    className="nb-input w-16 py-1.5 text-xs font-mono"
                  />
                </div>
                <label className="flex items-center gap-1.5 px-2 py-1.5 rounded border-2 border-black bg-white text-[11px] font-mono font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newTaskStatic}
                    onChange={(e) => setNewTaskStatic(e.target.checked)}
                    className="accent-black"
                  />
                  Static
                </label>
                <button
                  type="button"
                  onClick={async () => {
                    if (!newTaskName.trim()) return;
                    await onCreateTask({
                      name: newTaskName.trim(),
                      coreAffinity: chip.cores === 1 ? 0 : newTaskCore,
                      stackSize: newTaskStack,
                      priority: newTaskPrio,
                      isStaticAlloc: newTaskStatic,
                    });
                    setNewTaskName('');
                  }}
                  className="nb-btn bg-[#FF6B9D] px-3 py-1.5 text-xs flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={2.5} /> Add Task
                </button>
              </div>
            </div>

            {/* IPC Sync Objects */}
            <div className="nb-card p-4 space-y-3">
              <div className="text-sm font-extrabold">IPC Synchronization Objects</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                {state.rtosSyncObjects.map((s) => (
                  <div
                    key={s.id}
                    className="p-2.5 rounded-lg border-2 border-black bg-[#F8FAFC] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-bold text-xs truncate">{s.name}</div>
                      <div className="text-[10.5px] font-mono text-slate-600">
                        {s.type.toUpperCase()} · len={s.length} · {s.itemSize}B
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteSync(s.id)}
                      className="p-1 rounded border border-black hover:bg-[#FF6B9D]"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-end gap-2 pt-1">
                <div className="flex-1 min-w-[140px]">
                  <label className="block text-[10px] font-extrabold uppercase mb-1">Name</label>
                  <input
                    value={newSyncName}
                    onChange={(e) => setNewSyncName(e.target.value)}
                    placeholder="xDataQueue"
                    className="nb-input w-full py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-extrabold uppercase mb-1">Type</label>
                  <select
                    value={newSyncType}
                    onChange={(e) => {
                      const next = e.target.value as 'queue' | 'mutex' | 'semaphore' | 'event_group';
                      setNewSyncType(next);
                      if (next === 'queue') {
                        setNewSyncLength(16);
                        setNewSyncItemSize(8);
                      } else if (next === 'semaphore') {
                        setNewSyncLength(1);
                        setNewSyncItemSize(0);
                      } else {
                        setNewSyncLength(1);
                        setNewSyncItemSize(0);
                      }
                    }}
                    className="nb-select py-1.5 text-xs"
                  >
                    <option value="queue">Queue</option>
                    <option value="mutex">Mutex</option>
                    <option value="semaphore">Semaphore</option>
                    <option value="event_group">Event Group</option>
                  </select>
                </div>
                {(newSyncType === 'queue' || newSyncType === 'semaphore') && (
                  <div>
                    <label className="block text-[10px] font-extrabold uppercase mb-1">
                      {newSyncType === 'queue' ? 'Length' : 'Max Count'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={1024}
                      value={newSyncLength}
                      onChange={(e) => setNewSyncLength(Number(e.target.value))}
                      className="nb-input w-20 py-1.5 text-xs font-mono"
                    />
                  </div>
                )}
                {newSyncType === 'queue' && (
                  <div>
                    <label className="block text-[10px] font-extrabold uppercase mb-1">Item (B)</label>
                    <input
                      type="number"
                      min={1}
                      max={4096}
                      value={newSyncItemSize}
                      onChange={(e) => setNewSyncItemSize(Number(e.target.value))}
                      className="nb-input w-20 py-1.5 text-xs font-mono"
                    />
                  </div>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    if (!newSyncName.trim()) return;
                    const len =
                      newSyncType === 'queue' || newSyncType === 'semaphore'
                        ? Math.min(1024, Math.max(1, Math.round(Number(newSyncLength) || 1)))
                        : 1;
                    const itemSz =
                      newSyncType === 'queue'
                        ? Math.min(4096, Math.max(1, Math.round(Number(newSyncItemSize) || 1)))
                        : 0;
                    await onCreateSync({
                      name: newSyncName.trim(),
                      type: newSyncType,
                      length: len,
                      itemSize: itemSz,
                    });
                    setNewSyncName('');
                  }}
                  className="nb-btn bg-[#FFE066] px-3 py-1.5 text-xs flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add IPC
                </button>
              </div>
            </div>
          </div>
        )}

        {/* SubView 2: DMA / GDMA Channel Matrix */}
        {subView === 'dma' && (
          <div className="nb-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold">{chip.dma.label}</h3>
                <p className="text-xs text-slate-600">{chip.dma.note}</p>
              </div>
              <span
                className={`nb-pill px-3 py-1 font-mono text-xs ${
                  estimates.dmaChannelsUsed > estimates.dmaChannelsMax
                    ? 'bg-[#FF6B9D]'
                    : 'bg-[#4ADE80]'
                }`}
              >
                {estimates.dmaChannelsUsed} / {estimates.dmaChannelsMax} USED
              </span>
            </div>

            {estimates.dmaChannelsUsed > estimates.dmaChannelsMax && (
              <div className="p-2.5 rounded-lg border-2 border-black bg-[#FF6B9D]/40 text-xs font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                DMA channel overflow on {chip.shortName}! Remove unused channel assignments.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {state.dmaChannels.map((ch) => (
                <div
                  key={ch.id}
                  className="p-3 rounded-lg border-2 border-black bg-white flex items-center justify-between"
                >
                  <div>
                    <div className="font-mono font-bold text-xs">
                      CH{ch.channelIdx} → {ch.peripheral}
                    </div>
                    <div className="text-[11px] font-mono text-slate-600">
                      DIR: {ch.direction.toUpperCase()} · PRIO: {ch.priority}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteDma(ch.id)}
                    className="p-1.5 rounded border border-black hover:bg-[#FF6B9D]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-black/15">
              <select
                value={chip.dma.peripherals.includes(newDmaPeriph) ? newDmaPeriph : chip.dma.peripherals[0] || ''}
                onChange={(e) => setNewDmaPeriph(e.target.value)}
                className="nb-select py-1.5 text-xs font-mono"
              >
                {chip.dma.peripherals.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <select
                value={newDmaDir}
                onChange={(e) => setNewDmaDir(e.target.value as 'tx' | 'rx' | 'both')}
                className="nb-select py-1.5 text-xs font-mono"
              >
                <option value="both">TX + RX</option>
                <option value="tx">TX Only</option>
                <option value="rx">RX Only</option>
              </select>
              <button
                type="button"
                disabled={chip.dma.peripherals.length === 0}
                onClick={() =>
                  onCreateDma({
                    channelIdx: state.dmaChannels.length,
                    peripheral: chip.dma.peripherals.includes(newDmaPeriph)
                      ? newDmaPeriph
                      : chip.dma.peripherals[0],
                    direction: newDmaDir,
                    priority: 2,
                  })
                }
                className="nb-btn bg-[#FFD600] px-3 py-1.5 text-xs flex items-center gap-1 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" /> Allocate Channel
              </button>
            </div>
          </div>
        )}

        {/* SubView 3: LEDC Timer-Channel Mapper */}
        {subView === 'ledc' && (
          <div className="nb-card p-4 space-y-3">
            <div>
              <h3 className="text-base font-extrabold">LEDC PWM Timer → Channel Mapper</h3>
              <p className="text-xs text-slate-600">
                {chip.features.ledcTimers} timers · {chip.features.ledcChannels} channels ·{' '}
                {chip.features.ledcHighSpeed ? 'High-Speed & Low-Speed modes' : 'Low-Speed mode only'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {state.ledcTimers.map((t) => {
                const boundChannels = state.ledcChannels.filter((c) => c.timerIdx === t.timerIdx);
                const isEditing = editingTimerId === t.id;
                return (
                  <div key={t.id} className="p-3 rounded-lg border-2 border-black bg-[#FFF7ED] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-extrabold text-xs">
                        TIMER {t.timerIdx} ({t.speedMode})
                      </span>
                      <div className="flex items-center gap-1">
                        {!isEditing && (
                          <>
                            <span className="nb-pill bg-[#FB923C] px-2 py-0.5 font-mono text-[10px]">
                              {t.freqHz} Hz · {t.dutyResolution}-bit
                            </span>
                            <button
                              type="button"
                              onClick={() => startEditTimer(t)}
                              title="Edit timer"
                              className="p-1 rounded border border-black bg-white hover:bg-[#FFE066]"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteLedcTimer(t.id)}
                              title="Delete timer"
                              className="p-1 rounded border border-black bg-white hover:bg-[#FF6B9D]"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {isEditing && (
                      <div className="grid grid-cols-3 gap-1.5 bg-white p-2 rounded border border-black">
                        <select
                          value={chip.features.ledcHighSpeed ? editTimerMode : 'LOW_SPEED'}
                          disabled={!chip.features.ledcHighSpeed}
                          onChange={(e) => setEditTimerMode(e.target.value)}
                          className="nb-select py-1 text-[10.5px] font-mono"
                        >
                          <option value="LOW_SPEED">LOW_SPEED</option>
                          {chip.features.ledcHighSpeed && <option value="HIGH_SPEED">HIGH_SPEED</option>}
                        </select>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={editTimerRes}
                          onChange={(e) => setEditTimerRes(Number(e.target.value))}
                          className="nb-input py-1 px-1.5 text-[10.5px] font-mono"
                          title="Duty resolution bits (1-20)"
                        />
                        <input
                          type="number"
                          min={1}
                          value={editTimerFreq}
                          onChange={(e) => setEditTimerFreq(Number(e.target.value))}
                          className="nb-input py-1 px-1.5 text-[10.5px] font-mono"
                          title="Frequency Hz"
                        />
                        <div className="col-span-3 flex justify-end gap-1 pt-1">
                          <button
                            type="button"
                            onClick={async () => {
                              await onUpdateLedcTimer(t.id, {
                                speedMode: chip.features.ledcHighSpeed ? editTimerMode : 'LOW_SPEED',
                                dutyResolution: editTimerRes,
                                freqHz: editTimerFreq,
                              });
                              setEditingTimerId(null);
                            }}
                            className="px-2 py-0.5 rounded border border-black bg-[#4ADE80] text-[10.5px] font-bold flex items-center gap-1"
                          >
                            <Check className="w-3 h-3" /> Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTimerId(null)}
                            className="px-2 py-0.5 rounded border border-black bg-white text-[10.5px] font-bold flex items-center gap-1"
                          >
                            <X className="w-3 h-3" /> Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      {boundChannels.length === 0 ? (
                        <div className="text-[11px] text-slate-500 italic">No channels bound</div>
                      ) : (
                        boundChannels.map((c) => (
                          <div
                            key={c.id}
                            className="flex items-center justify-between px-2.5 py-1.5 rounded border border-black bg-white font-mono text-[11px]"
                          >
                            <span>
                              CH{c.channelIdx} → GPIO{c.gpioNum} (duty={c.defaultDuty})
                            </span>
                            <button
                              type="button"
                              onClick={() => onDeleteLedcChannel(c.id)}
                              className="hover:text-red-600"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Add Timer */}
            <div className="flex flex-wrap items-end gap-2 pt-2 border-t border-black/15">
              <div>
                <label className="block text-[10px] font-extrabold uppercase mb-1">Mode</label>
                <select
                  value={chip.features.ledcHighSpeed ? newTimerMode : 'LOW_SPEED'}
                  disabled={!chip.features.ledcHighSpeed}
                  onChange={(e) => setNewTimerMode(e.target.value as 'LOW_SPEED' | 'HIGH_SPEED')}
                  className="nb-select py-1.5 text-xs font-mono"
                >
                  <option value="LOW_SPEED">LOW_SPEED</option>
                  {chip.features.ledcHighSpeed && <option value="HIGH_SPEED">HIGH_SPEED</option>}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-extrabold uppercase mb-1">Res (bits)</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={newTimerRes}
                  onChange={(e) => setNewTimerRes(Number(e.target.value))}
                  className="nb-input w-20 py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-extrabold uppercase mb-1">Freq (Hz)</label>
                <input
                  type="number"
                  min={1}
                  value={newTimerFreq}
                  onChange={(e) => setNewTimerFreq(Number(e.target.value))}
                  className="nb-input w-28 py-1.5 text-xs font-mono"
                />
              </div>
              <button
                type="button"
                disabled={nextAvailableTimerIdx() < 0}
                onClick={() => {
                  const idx = nextAvailableTimerIdx();
                  if (idx < 0) return;
                  onCreateLedcTimer({
                    timerIdx: idx,
                    speedMode: chip.features.ledcHighSpeed ? newTimerMode : 'LOW_SPEED',
                    dutyResolution: Math.min(20, Math.max(1, newTimerRes)),
                    freqHz: Math.max(1, newTimerFreq),
                  });
                }}
                className="nb-btn bg-[#FFE066] px-3 py-1.5 text-xs flex items-center gap-1 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" /> Add Timer
              </button>
            </div>

            {/* Bind Channel */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-black/15">
              <select
                value={newLedcTimer}
                onChange={(e) => setNewLedcTimer(Number(e.target.value))}
                className="nb-select py-1.5 text-xs font-mono"
              >
                {state.ledcTimers.map((t) => (
                  <option key={t.id} value={t.timerIdx}>
                    Timer {t.timerIdx} ({t.freqHz}Hz)
                  </option>
                ))}
              </select>
              <select
                value={newLedcGpio}
                onChange={(e) => setNewLedcGpio(Number(e.target.value))}
                className="nb-select py-1.5 text-xs font-mono"
              >
                {chip.pins.filter((p) => !p.inputOnly).map((p) => (
                  <option key={p.gpio} value={p.gpio}>
                    GPIO{p.gpio}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={state.ledcTimers.length === 0}
                onClick={() => {
                  const matchedTimer = state.ledcTimers.find((t) => t.timerIdx === newLedcTimer);
                  const resBits = Math.min(20, Math.max(1, matchedTimer?.dutyResolution ?? 13));
                  const halfDuty = Math.floor(Math.pow(2, resBits) / 2);
                  onCreateLedcChannel({
                    channelIdx: nextAvailableLedcChannelIdx(),
                    timerIdx: newLedcTimer,
                    gpioNum: newLedcGpio,
                    defaultDuty: halfDuty,
                  });
                }}
                className="nb-btn bg-[#FB923C] px-3 py-1.5 text-xs flex items-center gap-1 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" /> Bind PWM Channel
              </button>
            </div>
          </div>
        )}

        {/* SubView 4: ADC Calibration & Attenuation */}
        {subView === 'adc' && (
          <div className="nb-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold">ADC Calibration &amp; Attenuation</h3>
                <p className="text-xs text-slate-600">
                  Configure 0dB / 2.5dB / 6dB / 12dB attenuation, bit width, and ESP-IDF v5 calibration.
                </p>
              </div>
              <span className="nb-pill bg-[#38BDF8] px-3 py-1 font-mono text-[11px]">
                Scheme: {chip.adcCaliScheme === 'line_fitting' ? 'Line Fitting' : 'Curve Fitting'}
              </span>
            </div>
            <div className="space-y-2">
              {state.adcConfigs.map((a) => (
                <div
                  key={a.id}
                  className="p-3 rounded-lg border-2 border-black bg-white flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="font-mono text-xs font-bold">
                    {a.unit}_CH{a.channel} · GPIO{a.gpioNum}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={a.attenuation}
                      onChange={(e) => onUpdateAdc(a.id, { attenuation: e.target.value })}
                      className="nb-select py-1 text-[11px] font-mono"
                    >
                      <option value="0dB">0dB</option>
                      <option value="2.5dB">2.5dB</option>
                      <option value="6dB">6dB</option>
                      <option value="12dB">12dB</option>
                    </select>
                    <select
                      value={a.bitWidth}
                      onChange={(e) => onUpdateAdc(a.id, { bitWidth: Number(e.target.value) })}
                      className="nb-select py-1 text-[11px] font-mono"
                    >
                      <option value={9}>9-bit</option>
                      <option value={10}>10-bit</option>
                      <option value={11}>11-bit</option>
                      <option value={12}>12-bit</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => onUpdateAdc(a.id, { enableCali: !a.enableCali })}
                      className={`px-2.5 py-1 rounded border-2 border-black font-mono text-[10.5px] font-bold ${
                        a.enableCali ? 'bg-[#4ADE80]' : 'bg-slate-200'
                      }`}
                    >
                      {a.enableCali ? 'CALI ON' : 'RAW'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteAdc(a.id)}
                      className="p-1.5 rounded border border-black hover:bg-[#FF6B9D]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-black/15">
              <select
                value={newAdcGpio}
                onChange={(e) => setNewAdcGpio(Number(e.target.value))}
                className="nb-select py-1.5 text-xs font-mono"
              >
                {adcPins.map((p) => (
                  <option key={p.gpio} value={p.gpio}>
                    GPIO{p.gpio} ({p.adc?.unit}_CH{p.adc?.channel})
                  </option>
                ))}
              </select>
              <select
                value={newAdcAtten}
                onChange={(e) => setNewAdcAtten(e.target.value)}
                className="nb-select py-1.5 text-xs font-mono"
              >
                <option value="0dB">0dB (~0.95V)</option>
                <option value="2.5dB">2.5dB (~1.25V)</option>
                <option value="6dB">6dB (~1.75V)</option>
                <option value="12dB">12dB (~3.1V Full)</option>
              </select>
              <select
                value={newAdcBitWidth}
                onChange={(e) => setNewAdcBitWidth(Number(e.target.value))}
                className="nb-select py-1.5 text-xs font-mono"
              >
                <option value={9}>9-bit</option>
                <option value={10}>10-bit</option>
                <option value={11}>11-bit</option>
                <option value={12}>12-bit</option>
              </select>
              <label className="flex items-center gap-1.5 px-2 py-1.5 rounded border-2 border-black bg-white text-[11px] font-mono font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={newAdcCali}
                  onChange={(e) => setNewAdcCali(e.target.checked)}
                  className="accent-black"
                />
                Cali
              </label>
              <button
                type="button"
                onClick={() => {
                  const found = adcPins.find((p) => p.gpio === newAdcGpio) || adcPins[0];
                  if (!found?.adc) return;
                  onCreateAdc({
                    unit: found.adc.unit,
                    channel: found.adc.channel,
                    gpioNum: found.gpio,
                    attenuation: newAdcAtten,
                    bitWidth: newAdcBitWidth,
                    enableCali: newAdcCali,
                  });
                }}
                className="nb-btn bg-[#38BDF8] px-3 py-1.5 text-xs flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add ADC Channel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
