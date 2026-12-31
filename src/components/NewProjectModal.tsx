import { useEffect, useState } from 'react';
import {
  X,
  Cpu,
  Plus,
  Upload,
  FileUp,
  Layers,
  ArrowLeft,
  ArrowRight,
  Check,
  HardDrive,
} from 'lucide-react';
import {
  PROJECT_PRESETS,
  isPresetCompatible,
  type ProjectPresetId,
} from '../../shared/projectPresets.ts';
import { getBoardVisualConfig } from '../lib/boardPinMaps.ts';
import type { ChipProfile, ChipTarget } from '../../shared/types.ts';

export type NewProjectMode = 'empty' | 'preset' | 'import';

export interface CreateProjectPayload {
  mode: NewProjectMode;
  name: string;
  target: ChipTarget;
  boardPreset: string;
  flashSizeMb?: number;
  psramMode?: 'none' | 'quad' | 'octal' | 'hex';
  presetId?: ProjectPresetId;
  importConfig?: {
    kind: 'sdkconfig' | 'partitions';
    content: string;
  };
}

interface NewProjectModalProps {
  open: boolean;
  initialMode?: NewProjectMode;
  chips: ChipProfile[];
  onClose: () => void;
  onCreate: (payload: CreateProjectPayload) => Promise<void>;
}

type WizardStep = 1 | 2 | 3;

export function NewProjectModal({
  open,
  initialMode = 'empty',
  chips,
  onClose,
  onCreate,
}: NewProjectModalProps) {
  const [step, setStep] = useState<WizardStep>(1);
  const [mode, setMode] = useState<NewProjectMode>(initialMode);
  const [name, setName] = useState('my_esp32_project');
  const [target, setTarget] = useState<ChipTarget>('esp32s3');
  const [boardPreset, setBoardPreset] = useState('');
  const [memoryVariantId, setMemoryVariantId] = useState('');
  const [selectedPresetId, setSelectedPresetId] = useState<Exclude<ProjectPresetId, 'empty'>>('blink_led');
  const [importKind, setImportKind] = useState<'sdkconfig' | 'partitions'>('sdkconfig');
  const [importContent, setImportContent] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      // Jump straight to step 2 when launched directly via Import Config button
      setStep(initialMode === 'import' ? 2 : 1);
      setName('my_esp32_project');
      setMemoryVariantId('');
      setSelectedPresetId('blink_led');
      setFormError(null);
      setImportContent('');
    }
  }, [open, initialMode]);

  const selectedProfile = chips.find((c) => c.id === target) || chips[0];
  const resolvedBoardObj =
    selectedProfile?.boards.find((b) => b.name === boardPreset) ||
    selectedProfile?.boards.find((b) => b.name === selectedProfile.defaultBoardPreset) ||
    selectedProfile?.boards[0];
  const resolvedBoard = resolvedBoardObj?.name || '';
  const variants = resolvedBoardObj?.memoryVariants || [];
  const defaultVariant =
    variants.find((v) => v.isDefault) || variants[0];
  const selectedVariant =
    variants.find((v) => v.id === memoryVariantId) || defaultVariant;
  const effectiveFlashMb = selectedVariant?.flashSizeMb ?? resolvedBoardObj?.flashSizeMb;
  const effectivePsramMode = selectedVariant?.psramMode ?? resolvedBoardObj?.psramMode;
  const effectivePsramSizeMb = selectedVariant?.psramSizeMb ?? resolvedBoardObj?.psramSizeMb ?? 0;

  const activePresetObj = PROJECT_PRESETS.find((p) => p.id === selectedPresetId) || PROJECT_PRESETS[0];
  const activePresetCompatible = selectedProfile
    ? isPresetCompatible(activePresetObj, selectedProfile)
    : true;

  if (!open) return null;

  const step3Title =
    mode === 'preset' ? 'Select Preset' : mode === 'import' ? 'Import Config' : 'Review & Create';

  const modeLabel =
    mode === 'preset' ? 'From Preset' : mode === 'import' ? 'Import Config' : 'Empty Project';

  const handleSelectChip = (chip: ChipProfile) => {
    setTarget(chip.id);
    setBoardPreset(chip.defaultBoardPreset || chip.boards[0]?.name || '');
    setMemoryVariantId('');
    const currentPreset = PROJECT_PRESETS.find((p) => p.id === selectedPresetId);
    if (currentPreset && !isPresetCompatible(currentPreset, chip)) {
      setSelectedPresetId('blink_led');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.csv')) {
      setImportKind('partitions');
    } else if (file.name.toLowerCase().includes('sdkconfig')) {
      setImportKind('sdkconfig');
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImportContent(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsText(file);
  };

  const handleNext = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.preventDefault();
    e?.stopPropagation();
    setFormError(null);
    if (step === 1) {
      setStep(2);
    } else if (step === 2) {
      if (!selectedProfile || !resolvedBoard) {
        setFormError('Please select a target chip and board preset.');
        return;
      }
      setStep(3);
    }
  };

  const handleBack = () => {
    setFormError(null);
    if (step === 2) setStep(1);
    else if (step === 3) setStep(2);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 3) {
      handleNext();
      return;
    }
    setFormError(null);
    if (!name.trim()) {
      setFormError('Project name is required.');
      return;
    }
    if (mode === 'preset' && !activePresetCompatible) {
      setFormError(`Preset "${activePresetObj.name}" is not supported on ${selectedProfile?.shortName}.`);
      return;
    }
    if (mode === 'import' && !importContent.trim()) {
      setFormError('Upload a file or paste sdkconfig / partitions.csv content to import.');
      return;
    }
    setBusy(true);
    try {
      await onCreate({
        mode,
        name: name.trim(),
        target,
        boardPreset: resolvedBoard,
        flashSizeMb: effectiveFlashMb,
        psramMode: effectivePsramMode,
        presetId: mode === 'preset' ? selectedPresetId : 'empty',
        ...(mode === 'import'
          ? { importConfig: { kind: importKind, content: importContent } }
          : {}),
      });
      onClose();
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const boardImg = selectedProfile
    ? getBoardVisualConfig(selectedProfile.id, resolvedBoard).image
    : '/assets/boards/esp32-s3-devkitc-1.jpeg';

  const steps: Array<{ num: WizardStep; label: string }> = [
    { num: 1, label: 'Project Type' },
    { num: 2, label: 'Target Board' },
    { num: 3, label: step3Title },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4">
      <form
        onSubmit={handleSubmit}
        className="nb-card w-full max-w-2xl bg-white overflow-hidden max-h-[92vh] flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 bg-[#FFE066] border-b-2 border-black shrink-0">
          <div className="flex items-center gap-2 font-extrabold text-sm">
            <Cpu className="w-4 h-4" strokeWidth={2.5} />
            Create New ESP-IDF Project
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close modal"
            className="nb-btn bg-white p-1 disabled:opacity-50"
          >
            <X className="w-4 h-4" strokeWidth={2.5} />
          </button>
        </div>

        {/* 3-Step Progress Bar */}
        <div className="px-5 py-2.5 bg-slate-50 border-b-2 border-black shrink-0">
          <div className="flex items-center justify-between gap-2">
            {steps.map((s, idx) => {
              const isDone = step > s.num;
              const isActive = step === s.num;
              const canJump = s.num < step && !busy;
              return (
                <div key={s.num} className="flex items-center gap-2 flex-1 min-w-0">
                  <button
                    type="button"
                    disabled={!canJump}
                    onClick={() => canJump && setStep(s.num)}
                    className={`flex items-center gap-2 min-w-0 text-left ${
                      canJump ? 'cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-md border-2 border-black text-[11px] font-extrabold flex items-center justify-center shrink-0 tabular-nums ${
                        isDone
                          ? 'bg-[#4ADE80] text-black'
                          : isActive
                          ? 'bg-[#FFD600] text-black shadow-[2px_2px_0_#000]'
                          : 'bg-white text-slate-500'
                      }`}
                    >
                      {isDone ? <Check className="w-3.5 h-3.5" strokeWidth={3} /> : s.num}
                    </span>
                    <span
                      className={`text-[11px] sm:text-xs font-extrabold truncate ${
                        isActive ? 'text-black' : isDone ? 'text-black/80' : 'text-slate-500'
                      }`}
                    >
                      {s.label}
                    </span>
                  </button>
                  {idx < steps.length - 1 && (
                    <div
                      className={`hidden sm:block flex-1 h-0.5 min-w-[12px] ${
                        step > s.num ? 'bg-black' : 'bg-black/20'
                      }`}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Body Content */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* STEP 1: Select Project Type */}
          {step === 1 && (
            <div className="space-y-3">
              <div>
                <h3 className="text-sm font-extrabold">Choose how to start your project</h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Start plain with core silicon defaults, apply a curated starter preset, or import an existing configuration.
                </p>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setMode('empty');
                    setFormError(null);
                  }}
                  className={`w-full p-4 rounded-xl border-2 border-black text-left transition-all cursor-pointer flex items-start justify-between gap-3 ${
                    mode === 'empty'
                      ? 'bg-[#4ADE80] shadow-[3px_3px_0_#000]'
                      : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold uppercase">
                      <Plus className="w-4 h-4 shrink-0" strokeWidth={2.75} />
                      Empty Project
                    </div>
                    <p className="text-xs text-black/80 mt-1">
                      Plain core IC &amp; memory only (Flash/PSRAM, clocks, partition table). No I2C, SPI, UART, ADC, LEDC, Wi-Fi, or BLE pre-activated.
                    </p>
                  </div>
                  {mode === 'empty' && <Check className="w-5 h-5 shrink-0 mt-0.5" strokeWidth={3} />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMode('preset');
                    setFormError(null);
                  }}
                  className={`w-full p-4 rounded-xl border-2 border-black text-left transition-all cursor-pointer flex items-start justify-between gap-3 ${
                    mode === 'preset'
                      ? 'bg-[#FFE066] shadow-[3px_3px_0_#000]'
                      : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold uppercase">
                      <Layers className="w-4 h-4 shrink-0" strokeWidth={2.5} />
                      From Preset
                    </div>
                    <p className="text-xs text-black/80 mt-1">
                      Pick a starter template in Step 3: Blink LED, Hello World, IoT Sensor Node, Wi-Fi + BLE, Thread / Zigbee, Ethernet Gateway, or Board Starter Demo.
                    </p>
                  </div>
                  {mode === 'preset' && <Check className="w-5 h-5 shrink-0 mt-0.5" strokeWidth={3} />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMode('import');
                    setFormError(null);
                  }}
                  className={`w-full p-4 rounded-xl border-2 border-black text-left transition-all cursor-pointer flex items-start justify-between gap-3 ${
                    mode === 'import'
                      ? 'bg-[#38BDF8] shadow-[3px_3px_0_#000]'
                      : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold uppercase">
                      <Upload className="w-4 h-4 shrink-0" strokeWidth={2.5} />
                      Import Config
                    </div>
                    <p className="text-xs text-black/80 mt-1">
                      Create a clean project and import an existing <code className="font-mono font-bold">sdkconfig</code>, <code className="font-mono font-bold">sdkconfig.defaults</code>, or <code className="font-mono font-bold">partitions.csv</code> in Step 3.
                    </p>
                  </div>
                  {mode === 'import' && <Check className="w-5 h-5 shrink-0 mt-0.5" strokeWidth={3} />}
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Select Target Chip & Board */}
          {step === 2 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-extrabold">Select target chip &amp; development board</h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Mode: <strong className="text-black">{modeLabel}</strong> — choose the silicon family and board preset.
                </p>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold uppercase mb-2">
                  Target Chip Architecture
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {chips.map((c) => {
                    const active = target === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleSelectChip(c)}
                        className={`text-left p-2.5 rounded-lg border-2 border-black transition-all cursor-pointer ${
                          active
                            ? 'bg-[#FF6B9D] shadow-[3px_3px_0_#000]'
                            : 'bg-white hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-extrabold text-xs">{c.shortName}</span>
                          {active && <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={3} />}
                        </div>
                        <div className="text-[11px] font-medium text-black/80">{c.architecture}</div>
                        <div className="text-[10px] font-mono mt-0.5 text-black/70">
                          {c.cores}C · {c.maxCpuFreqMhz}MHz · {c.wireless.summary}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-3.5 rounded-xl border-2 border-black bg-slate-50 flex flex-col sm:flex-row items-start sm:items-center gap-3.5">
                <div className="w-20 h-16 rounded-lg border-2 border-black bg-white flex items-center justify-center p-1 shrink-0">
                  <img
                    src={boardImg}
                    alt={resolvedBoard}
                    className="max-h-full max-w-full object-contain"
                    style={{ mixBlendMode: 'multiply' }}
                  />
                </div>
                <div className="flex-1 w-full space-y-1.5">
                  <label className="block text-[11px] font-extrabold uppercase">
                    Board Preset ({selectedProfile?.shortName})
                  </label>
                  <select
                    value={resolvedBoard}
                    onChange={(e) => {
                      setBoardPreset(e.target.value);
                      setMemoryVariantId('');
                    }}
                    className="nb-select w-full font-mono text-xs bg-white"
                  >
                    {(selectedProfile?.boards || []).map((b) => (
                      <option key={b.id} value={b.name}>
                        {b.name}
                        {b.memoryVariants?.length
                          ? ` (${b.memoryVariants.length} memory variants)`
                          : ` (${b.flashSizeMb}MB${b.psramSizeMb > 0 ? ` · ${b.psramSizeMb}MB PSRAM` : ''})`}
                      </option>
                    ))}
                  </select>
                  {variants.length > 0 ? (
                    <div className="pt-1.5 space-y-1">
                      <label className="block text-[10.5px] font-extrabold uppercase text-slate-700">
                        Memory Variant (Flash / PSRAM)
                      </label>
                      <select
                        value={selectedVariant?.id || ''}
                        onChange={(e) => setMemoryVariantId(e.target.value)}
                        className="nb-select w-full font-mono text-xs bg-white"
                      >
                        {variants.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                      <p className="text-[10.5px] text-slate-600 leading-snug">
                        {selectedVariant?.note
                          ? selectedVariant.note
                          : effectivePsramMode && effectivePsramMode !== 'none'
                          ? `Enables ${effectivePsramSizeMb}MB ${effectivePsramMode.toUpperCase()} PSRAM — make sure your module physically includes it to prevent boot loops.`
                          : 'No external PSRAM enabled.'}
                      </p>
                    </div>
                  ) : (
                    resolvedBoardObj && (
                      <div className="space-y-1 pt-0.5">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] font-mono text-slate-600 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <HardDrive className="w-3 h-3" />
                            Flash {resolvedBoardObj.flashSizeMb} MB
                          </span>
                          <span>
                            PSRAM: {resolvedBoardObj.psramMode === 'none' ? 'None' : `${resolvedBoardObj.psramSizeMb} MB (${resolvedBoardObj.psramMode.toUpperCase()})`}
                          </span>
                          <span className="text-slate-500">· Fixed SKU</span>
                        </div>
                        {selectedProfile?.id === 'esp32p4' && (
                          <div className="text-[10.5px] font-mono text-slate-700">
                            Default Silicon Rev:{' '}
                            <strong>
                              {resolvedBoardObj.defaultKconfigOverrides?.CONFIG_ESP32P4_SELECTS_REV_LESS_V3 === 'y'
                                ? 'v1.0 / v1.3 (< v3.0 · max 360 MHz)'
                                : 'v3.1+ (Latest Gen · default 360 MHz, up to 400 MHz)'}
                            </strong>
                          </div>
                        )}
                      </div>
                    )
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Mode-specific Setup + Project Name + Create */}
          {step === 3 && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-extrabold uppercase mb-1">Project Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="nb-input w-full font-mono text-sm"
                  placeholder="my_esp32_project"
                  required
                  autoFocus
                />
              </div>

              {/* Empty Mode: Plain Summary Ready to Create */}
              {mode === 'empty' && (
                <div className="space-y-3">
                  <div className="p-4 rounded-xl border-2 border-black bg-[#F0FDF4] space-y-2.5">
                    <div className="text-xs font-extrabold uppercase tracking-wide">
                      Ready to Create Plain Project
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                      <div>
                        <span className="text-slate-600 block text-[10px] uppercase">Target MCU</span>
                        <strong>{selectedProfile?.shortName}</strong>
                      </div>
                      <div>
                        <span className="text-slate-600 block text-[10px] uppercase">Board</span>
                        <strong>{resolvedBoard}</strong>
                      </div>
                      <div>
                        <span className="text-slate-600 block text-[10px] uppercase">Flash / PSRAM</span>
                        <strong>
                          {effectiveFlashMb}MB /{' '}
                          {!effectivePsramMode || effectivePsramMode === 'none'
                            ? 'None'
                            : `${effectivePsramSizeMb > 0 ? `${effectivePsramSizeMb}MB ` : ''}${effectivePsramMode.toUpperCase()}`}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-600 block text-[10px] uppercase">Peripherals</span>
                        <strong>None (0 active)</strong>
                      </div>
                    </div>
                    <p className="text-[11.5px] text-slate-700 leading-relaxed pt-1 border-t border-black/15">
                      Only essential core settings are initialized (Flash/PSRAM sizing, core clocks, and standard partition table). No I2C, SPI, UART, ADC, LEDC, DMA, Wi-Fi, or BLE peripherals are turned on until you configure them.
                    </p>
                  </div>
                </div>
              )}

              {/* Preset Mode: Starter Template Picker */}
              {mode === 'preset' && (
                <div className="space-y-2">
                  <label className="block text-xs font-extrabold uppercase">
                    Select Starter Preset for {selectedProfile?.shortName}
                  </label>
                  <div className="grid grid-cols-1 gap-2">
                    {PROJECT_PRESETS.map((preset) => {
                      const compatible = selectedProfile ? isPresetCompatible(preset, selectedProfile) : true;
                      const active = selectedPresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          disabled={!compatible}
                          onClick={() => {
                            setSelectedPresetId(preset.id);
                            setFormError(null);
                          }}
                          className={`text-left p-3 rounded-lg border-2 border-black transition-all ${
                            !compatible
                              ? 'bg-slate-100 text-slate-400 border-slate-400 cursor-not-allowed'
                              : active
                              ? 'bg-[#FEF08A] shadow-[3px_3px_0_#000] cursor-pointer'
                              : 'bg-white hover:bg-slate-50 cursor-pointer'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="font-extrabold text-xs">{preset.name}</span>
                              <span className="text-[10.5px] font-mono text-black/65">
                                {preset.tagline}
                              </span>
                            </div>
                            {!compatible ? (
                              <span className="text-[10px] font-mono uppercase font-bold">
                                Requires IEEE 802.15.4
                              </span>
                            ) : active ? (
                              <Check className="w-4 h-4 shrink-0" strokeWidth={3} />
                            ) : null}
                          </div>
                          <p className="text-[11px] text-black/75 mt-1 leading-snug">
                            {preset.description}
                          </p>
                          <div className="text-[10px] font-mono text-black/70 mt-1.5">
                            Enables: {preset.includes.join(' · ')}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Import Mode: Upload / Paste Config */}
              {mode === 'import' && (
                <div className="p-3.5 rounded-xl border-2 border-black bg-[#E0F2FE]/60 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setImportKind('sdkconfig')}
                        className={`nb-btn px-3 py-1 text-[11px] ${
                          importKind === 'sdkconfig' ? 'bg-[#FFD600]' : 'bg-white'
                        }`}
                      >
                        sdkconfig / defaults
                      </button>
                      <button
                        type="button"
                        onClick={() => setImportKind('partitions')}
                        className={`nb-btn px-3 py-1 text-[11px] ${
                          importKind === 'partitions' ? 'bg-[#FFD600]' : 'bg-white'
                        }`}
                      >
                        partitions.csv
                      </button>
                    </div>

                    <label className="nb-btn bg-white px-3 py-1 text-[11px] inline-flex items-center gap-1.5 cursor-pointer">
                      <FileUp className="w-3.5 h-3.5" strokeWidth={2.5} />
                      Upload File
                      <input
                        type="file"
                        accept=".csv,.defaults,.txt,*"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <textarea
                    value={importContent}
                    onChange={(e) => setImportContent(e.target.value)}
                    rows={6}
                    placeholder={
                      importKind === 'sdkconfig'
                        ? 'CONFIG_ESP_WIFI_ENABLED=y\nCONFIG_PM_ENABLE=y\nCONFIG_FREERTOS_HZ=1000'
                        : 'nvs, data, nvs, 0x11000, 24K,\nphy_init, data, phy, 0x17000, 4K,\notadata, data, ota, 0x18000, 8K,\nfactory, app, factory, 0x20000, 2M,'
                    }
                    className="nb-input w-full font-mono text-[11px] bg-white"
                  />
                </div>
              )}
            </div>
          )}

          {formError && (
            <div className="p-2.5 rounded-lg border-2 border-black bg-[#FF6B9D] text-xs font-bold">
              {formError}
            </div>
          )}
        </div>

        {/* Footer Navigation */}
        <div className="px-5 py-3 bg-slate-50 border-t-2 border-black flex items-center justify-between gap-2 shrink-0">
          <div>
            {step > 1 ? (
              <button
                type="button"
                disabled={busy}
                onClick={handleBack}
                className="nb-btn bg-white px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <ArrowLeft className="w-3.5 h-3.5" strokeWidth={2.5} />
                Back
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className="nb-btn bg-white px-4 py-2 text-xs disabled:opacity-50"
              >
                Cancel
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {step < 3 ? (
              <button
                key="wizard-next"
                type="button"
                onClick={handleNext}
                className="nb-btn bg-[#FFD600] px-5 py-2 text-xs inline-flex items-center gap-1.5"
              >
                Next
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={2.5} />
              </button>
            ) : (
              <button
                key="wizard-submit"
                type="submit"
                disabled={busy}
                className="nb-btn bg-[#4ADE80] px-5 py-2 text-xs inline-flex items-center gap-1.5"
              >
                {mode === 'import' ? (
                  <>
                    <Upload className="w-3.5 h-3.5" strokeWidth={2.5} />
                    {busy ? 'Creating & Importing...' : 'Create & Import'}
                  </>
                ) : mode === 'preset' ? (
                  <>
                    <Layers className="w-3.5 h-3.5" strokeWidth={2.5} />
                    {busy ? 'Creating...' : 'Create from Preset'}
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" strokeWidth={2.75} />
                    {busy ? 'Creating...' : 'Create Empty Project'}
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
