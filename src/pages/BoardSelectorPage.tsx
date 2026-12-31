import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  ChevronDown,
  ChevronRight,
  Cpu,
  Wifi,
  HardDrive,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import { getBoardVisualConfig } from '../lib/boardPinMaps.ts';
import type { BoardPreset, ChipProfile, ChipTarget, ProjectFullState } from '../../shared/types.ts';

interface BoardSelectorPageProps {
  chips: ChipProfile[];
  state: ProjectFullState;
  onSelectBoard: (chipTarget: ChipTarget, boardPreset: string) => Promise<void>;
}

interface BoardCatalogRow {
  chip: ChipProfile;
  board: BoardPreset;
  image: string;
}

type ArchFilter = 'xtensa_dual' | 'riscv_single' | 'riscv_dual';
type RadioFilter = 'wifi4' | 'wifi6_24' | 'wifi6_dual' | 'ieee802154' | 'esp_hosted';
type FeatureFilter = 'usbOtg' | 'usbSerialJtag' | 'mipi' | 'ethernetMac' | 'touch' | 'dac';

export function BoardSelectorPage({ chips, state, onSelectBoard }: BoardSelectorPageProps) {
  const catalog: BoardCatalogRow[] = useMemo(() => {
    const rows: BoardCatalogRow[] = [];
    for (const chip of chips) {
      for (const board of chip.boards) {
        const img = getBoardVisualConfig(chip.id, board.name).image;
        rows.push({ chip, board, image: img });
      }
    }
    return rows;
  }, [chips]);

  const activeRow =
    catalog.find(
      (r) => r.chip.id === state.project.chipTarget && r.board.name === state.project.boardPreset
    ) ||
    catalog.find((r) => r.chip.id === state.project.chipTarget) ||
    catalog[0];

  const [selectedKey, setSelectedKey] = useState<string>(
    activeRow ? `${activeRow.chip.id}::${activeRow.board.id}` : ''
  );
  const [search, setSearch] = useState('');
  const [applying, setApplying] = useState(false);

  const prevProjectTargetRef = useRef(`${state.project.chipTarget}::${state.project.boardPreset}`);

  // Keep featured Board Overview card synchronized when Target dropdown changes in TopBar
  useEffect(() => {
    const currentSig = `${state.project.chipTarget}::${state.project.boardPreset}`;
    if (prevProjectTargetRef.current !== currentSig) {
      prevProjectTargetRef.current = currentSig;
      if (activeRow) {
        setSelectedKey(`${activeRow.chip.id}::${activeRow.board.id}`);
      }
    }
  }, [state.project.chipTarget, state.project.boardPreset, activeRow]);

  // Filter sections (collapsible like STM32CubeMX)
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    arch: true,
    wireless: true,
    memory: true,
    features: false,
  });

  const [archFilters, setArchFilters] = useState<ArchFilter[]>([]);
  const [radioFilters, setRadioFilters] = useState<RadioFilter[]>([]);
  const [requirePsram, setRequirePsram] = useState(false);
  const [minFlashMb, setMinFlashMb] = useState<number>(0);
  const [featureFilters, setFeatureFilters] = useState<FeatureFilter[]>([]);

  const toggleArr = <T,>(arr: T[], val: T): T[] =>
    arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter(({ chip, board }) => {
      if (q) {
        const hay = `${board.name} ${board.module} ${chip.displayName} ${chip.shortName} ${board.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (archFilters.length > 0) {
        const isXtensa = chip.architecture.toLowerCase().includes('xtensa');
        const isRiscv = chip.architecture.toLowerCase().includes('risc-v');
        const matches = archFilters.some((f) => {
          if (f === 'xtensa_dual') return isXtensa && chip.cores >= 2;
          if (f === 'riscv_single') return isRiscv && chip.cores === 1;
          if (f === 'riscv_dual') return isRiscv && chip.cores >= 2;
          return false;
        });
        if (!matches) return false;
      }
      if (radioFilters.length > 0) {
        const matches = radioFilters.some((r) => {
          if (r === 'wifi4') return chip.wireless.wifiGen === 'wifi4';
          if (r === 'wifi6_24') return chip.wireless.wifiGen === 'wifi6_24';
          if (r === 'wifi6_dual') return chip.wireless.wifiGen === 'wifi6_dual';
          if (r === 'ieee802154') return chip.wireless.ieee802154;
          if (r === 'esp_hosted') return chip.wireless.espHostedSupported;
          return false;
        });
        if (!matches) return false;
      }
      const hasPsramOption =
        chip.supportsPsram &&
        (board.psramMode !== 'none' ||
          Boolean(board.memoryVariants?.some((v) => v.psramMode !== 'none')));
      const maxFlashOption = Math.max(
        board.flashSizeMb,
        ...(board.memoryVariants?.map((v) => v.flashSizeMb) || [])
      );
      if (requirePsram && !hasPsramOption) return false;
      if (minFlashMb > 0 && maxFlashOption < minFlashMb) return false;
      if (featureFilters.length > 0) {
        const ok = featureFilters.every((f) => {
          if (f === 'mipi') return Boolean(chip.features.mipiCsi || chip.features.mipiDsi);
          return Boolean(chip.features[f]);
        });
        if (!ok) return false;
      }
      return true;
    });
  }, [catalog, search, archFilters, radioFilters, requirePsram, minFlashMb, featureFilters]);

  const featured =
    filtered.find((r) => `${r.chip.id}::${r.board.id}` === selectedKey) ||
    catalog.find((r) => `${r.chip.id}::${r.board.id}` === selectedKey) ||
    filtered[0] ||
    activeRow;

  const isCurrentActive =
    featured &&
    featured.chip.id === state.project.chipTarget &&
    featured.board.name === state.project.boardPreset;

  const resetFilters = () => {
    setSearch('');
    setArchFilters([]);
    setRadioFilters([]);
    setRequirePsram(false);
    setMinFlashMb(0);
    setFeatureFilters([]);
  };

  const handleApplyBoard = async (row: BoardCatalogRow) => {
    setApplying(true);
    try {
      await onSelectBoard(row.chip.id, row.board.name);
    } finally {
      setApplying(false);
    }
  };

  const hasFilters =
    search.trim() !== '' ||
    archFilters.length > 0 ||
    radioFilters.length > 0 ||
    requirePsram ||
    minFlashMb > 0 ||
    featureFilters.length > 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left Collapsible Board Filters (STM32CubeMX style) */}
      <aside className="lg:col-span-3 nb-card p-3.5 space-y-3 lg:sticky lg:top-3">
        <div className="flex items-center justify-between border-b-2 border-black pb-2">
          <span className="text-sm font-extrabold uppercase tracking-wide">Board Filters</span>
          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-[10.5px] font-mono font-bold px-2 py-0.5 rounded border border-black bg-[#FFE066] flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          )}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Part number, module, chip..."
            className="nb-input w-full pl-9 pr-3 py-1.5 text-xs font-mono"
          />
        </div>

        {/* Architecture Group */}
        <div className="border-2 border-black rounded-lg overflow-hidden bg-white">
          <button
            type="button"
            onClick={() => setOpenGroups((g) => ({ ...g, arch: !g.arch }))}
            className="w-full px-3 py-2 bg-[#E0F7FA] border-b border-black/15 flex items-center justify-between text-xs font-extrabold uppercase"
          >
            <span className="flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5" /> MCU Series / Core
            </span>
            {openGroups.arch ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
          {openGroups.arch && (
            <div className="p-2.5 space-y-1.5 text-xs font-bold">
              {(
                [
                  { id: 'xtensa_dual', label: 'Xtensa Dual-Core (ESP32 / S3)' },
                  { id: 'riscv_single', label: 'RISC-V Single-Core (C3 / C6 / C5)' },
                  { id: 'riscv_dual', label: 'RISC-V Dual-Core HP (P4)' },
                ] as Array<{ id: ArchFilter; label: string }>
              ).map((opt) => (
                <label key={opt.id} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={archFilters.includes(opt.id)}
                    onChange={() => setArchFilters((a) => toggleArr(a, opt.id))}
                    className="w-3.5 h-3.5 accent-black"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        {/* Wireless Group */}
        <div className="border-2 border-black rounded-lg overflow-hidden bg-white">
          <button
            type="button"
            onClick={() => setOpenGroups((g) => ({ ...g, wireless: !g.wireless }))}
            className="w-full px-3 py-2 bg-[#E0F7FA] border-b border-black/15 flex items-center justify-between text-xs font-extrabold uppercase"
          >
            <span className="flex items-center gap-1.5">
              <Wifi className="w-3.5 h-3.5" /> Wireless Radio
            </span>
            {openGroups.wireless ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
          {openGroups.wireless && (
            <div className="p-2.5 space-y-1.5 text-xs font-bold">
              {(
                [
                  { id: 'wifi4', label: 'Wi-Fi 4 (2.4 GHz)' },
                  { id: 'wifi6_24', label: 'Wi-Fi 6 (2.4 GHz)' },
                  { id: 'wifi6_dual', label: 'Wi-Fi 6 Dual-Band (2.4/5 GHz)' },
                  { id: 'ieee802154', label: 'IEEE 802.15.4 (Thread / Zigbee)' },
                  { id: 'esp_hosted', label: 'ESP-Hosted Co-Processor' },
                ] as Array<{ id: RadioFilter; label: string }>
              ).map((opt) => (
                <label key={opt.id} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={radioFilters.includes(opt.id)}
                    onChange={() => setRadioFilters((a) => toggleArr(a, opt.id))}
                    className="w-3.5 h-3.5 accent-black"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        {/* Memory Group */}
        <div className="border-2 border-black rounded-lg overflow-hidden bg-white">
          <button
            type="button"
            onClick={() => setOpenGroups((g) => ({ ...g, memory: !g.memory }))}
            className="w-full px-3 py-2 bg-[#E0F7FA] border-b border-black/15 flex items-center justify-between text-xs font-extrabold uppercase"
          >
            <span className="flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5" /> Memory
            </span>
            {openGroups.memory ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
          {openGroups.memory && (
            <div className="p-2.5 space-y-2 text-xs font-bold">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requirePsram}
                  onChange={(e) => setRequirePsram(e.target.checked)}
                  className="w-3.5 h-3.5 accent-black"
                />
                <span>Includes External PSRAM</span>
              </label>
              <div>
                <div className="text-[10.5px] text-slate-600 mb-1">Minimum Flash</div>
                <select
                  value={minFlashMb}
                  onChange={(e) => setMinFlashMb(Number(e.target.value))}
                  className="nb-select w-full py-1 text-xs font-mono"
                >
                  <option value={0}>Any Flash Size</option>
                  <option value={4}>≥ 4 MB</option>
                  <option value={8}>≥ 8 MB</option>
                  <option value={16}>≥ 16 MB</option>
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Peripheral Features Group */}
        <div className="border-2 border-black rounded-lg overflow-hidden bg-white">
          <button
            type="button"
            onClick={() => setOpenGroups((g) => ({ ...g, features: !g.features }))}
            className="w-full px-3 py-2 bg-[#E0F7FA] border-b border-black/15 flex items-center justify-between text-xs font-extrabold uppercase"
          >
            <span className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> Hardware Features
            </span>
            {openGroups.features ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
          {openGroups.features && (
            <div className="p-2.5 space-y-1.5 text-xs font-bold">
              {(
                [
                  { id: 'usbSerialJtag', label: 'USB-Serial-JTAG' },
                  { id: 'usbOtg', label: 'USB-OTG' },
                  { id: 'mipi', label: 'MIPI-CSI / DSI' },
                  { id: 'ethernetMac', label: 'Ethernet MAC (EMAC)' },
                  { id: 'touch', label: 'Capacitive Touch' },
                  { id: 'dac', label: 'DAC (Analog Out)' },
                ] as Array<{ id: FeatureFilter; label: string }>
              ).map((opt) => (
                <label key={opt.id} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={featureFilters.includes(opt.id)}
                    onChange={() => setFeatureFilters((a) => toggleArr(a, opt.id))}
                    className="w-3.5 h-3.5 accent-black"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      </aside>

      {/* Right Main Area: Featured Board Detail + Selectable Boards Table */}
      <div className="lg:col-span-9 space-y-4">
        {/* Featured Selected Board Panel */}
        {featured && (
          <div className="nb-card overflow-hidden">
            <div className="bg-[#FFD600] px-5 py-3 border-b-2 border-black flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 flex-wrap">
                <h2 className="text-lg font-extrabold tracking-tight">{featured.board.name}</h2>
                <span className="nb-pill bg-white px-2.5 py-0.5 text-[10.5px] font-mono">
                  {featured.chip.displayName}
                </span>
                {isCurrentActive && (
                  <span className="nb-pill bg-[#4ADE80] px-2.5 py-0.5 text-[10.5px] font-mono flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> ACTIVE BOARD
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={applying}
                onClick={() => handleApplyBoard(featured)}
                className="nb-btn bg-[#4ADE80] px-4 py-2 text-xs flex items-center gap-1.5 disabled:opacity-60"
              >
                {isCurrentActive ? 'Open Pinout & Configuration' : 'Start / Apply This Board'}
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={2.6} />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-center bg-white">
              <div className="md:col-span-5 nb-grid-surface rounded-xl border-2 border-black p-3 flex items-center justify-center bg-slate-50 min-h-[240px]">
                <img
                  src={featured.image}
                  alt={featured.board.name}
                  className="max-h-[240px] w-auto object-contain"
                  style={{ mixBlendMode: 'multiply' }}
                />
              </div>

              <div className="md:col-span-7 space-y-4">
                <p className="text-sm text-slate-700 leading-relaxed">{featured.board.description}</p>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs font-mono">
                  <div className="p-2.5 rounded-lg border-2 border-black bg-[#F8FAFC]">
                    <div className="text-[10px] text-slate-500 font-bold uppercase">Module</div>
                    <div className="font-extrabold truncate">{featured.board.module}</div>
                  </div>
                  <div className="p-2.5 rounded-lg border-2 border-black bg-[#F8FAFC]">
                    <div className="text-[10px] text-slate-500 font-bold uppercase">CPU / Clock</div>
                    <div className="font-extrabold">
                      {featured.chip.cores}C · {featured.chip.maxCpuFreqMhz} MHz
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg border-2 border-black bg-[#F8FAFC]">
                    <div className="text-[10px] text-slate-500 font-bold uppercase">Flash / PSRAM</div>
                    <div className="font-extrabold">
                      {featured.board.flashSizeMb}MB /{' '}
                      {featured.board.psramSizeMb > 0
                        ? `${featured.board.psramSizeMb}MB ${featured.board.psramMode.toUpperCase()}`
                        : featured.board.memoryVariants?.some((v) => v.psramMode !== 'none')
                        ? 'None (PSRAM opt.)'
                        : 'None'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg border-2 border-black bg-[#F8FAFC]">
                    <div className="text-[10px] text-slate-500 font-bold uppercase">Internal DRAM</div>
                    <div className="font-extrabold">{featured.chip.internalDramKb} KB</div>
                  </div>
                  <div className="p-2.5 rounded-lg border-2 border-black bg-[#F8FAFC]">
                    <div className="text-[10px] text-slate-500 font-bold uppercase">DMA Engine</div>
                    <div className="font-extrabold truncate">{featured.chip.dma.type.toUpperCase()} ({featured.chip.dma.totalChannels}ch)</div>
                  </div>
                  <div className="p-2.5 rounded-lg border-2 border-black bg-[#F8FAFC]">
                    <div className="text-[10px] text-slate-500 font-bold uppercase">ESP-IDF Min</div>
                    <div className="font-extrabold">{featured.chip.recommendedIdfMinVersion}</div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 text-[10.5px] font-mono font-bold">
                  <span className="px-2 py-0.5 rounded border border-black bg-[#38BDF8]/40">
                    {featured.chip.wireless.summary}
                  </span>
                  <span className="px-2 py-0.5 rounded border border-black bg-[#FFE066]/60">
                    {featured.chip.peripheralTree.reduce((s, c) => s + c.items.length, 0)} Peripherals Exposed
                  </span>
                  <span className="px-2 py-0.5 rounded border border-black bg-[#4ADE80]/40">
                    {featured.board.defaultPins.length} Demo Preset Pins
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Boards List Table */}
        <div className="nb-card overflow-hidden">
          <div className="px-4 py-2.5 bg-[#E0F7FA] border-b-2 border-black flex items-center justify-between">
            <h3 className="text-sm font-extrabold uppercase">
              Available Development Boards ({filtered.length})
            </h3>
            <span className="text-[11px] font-mono text-slate-700">
              Click to preview · Double-click to load into Pinout &amp; Configuration
            </span>
          </div>

          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs font-mono text-slate-600 bg-white">
              No boards match the selected filters.
            </div>
          ) : (
            <div className="overflow-x-auto bg-white">
              <table className="w-full text-xs">
                <thead className="border-b-2 border-black bg-slate-50 text-left uppercase text-[10.5px] font-extrabold">
                  <tr>
                    <th className="px-3 py-2 w-16">Board</th>
                    <th className="px-3 py-2">Board Name</th>
                    <th className="px-3 py-2">Target MCU</th>
                    <th className="px-3 py-2">Module</th>
                    <th className="px-3 py-2">Memory</th>
                    <th className="px-3 py-2">Wireless</th>
                    <th className="px-3 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/15">
                  {filtered.map((row) => {
                    const key = `${row.chip.id}::${row.board.id}`;
                    const isSelected = featured && key === `${featured.chip.id}::${featured.board.id}`;
                    const isActive =
                      row.chip.id === state.project.chipTarget &&
                      row.board.name === state.project.boardPreset;
                    return (
                      <tr
                        key={key}
                        onClick={() => setSelectedKey(key)}
                        onDoubleClick={() => handleApplyBoard(row)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-[#FEF9C3]' : 'bg-white hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-3 py-2">
                          <div className="w-12 h-10 rounded border border-black bg-white flex items-center justify-center p-0.5">
                            <img
                              src={row.image}
                              alt={row.board.name}
                              className="max-h-full max-w-full object-contain"
                              style={{ mixBlendMode: 'multiply' }}
                            />
                          </div>
                        </td>
                        <td className="px-3 py-2 font-extrabold whitespace-nowrap">
                          {row.board.name}
                          {isActive && (
                            <span className="ml-2 px-1.5 py-0.5 rounded border border-black bg-[#4ADE80] text-[9.5px] font-mono">
                              ACTIVE
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono font-bold whitespace-nowrap">{row.chip.shortName}</td>
                        <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">{row.board.module}</td>
                        <td className="px-3 py-2 font-mono whitespace-nowrap">
                          {row.board.flashSizeMb}MB Flash
                          {row.board.psramSizeMb > 0
                            ? ` · ${row.board.psramSizeMb}MB PSRAM`
                            : row.board.memoryVariants?.length
                            ? ` · ${row.board.memoryVariants.length} variants`
                            : ''}
                        </td>
                        <td className="px-3 py-2 text-[11px] max-w-[210px] truncate">{row.chip.wireless.summary}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleApplyBoard(row);
                            }}
                            className={`nb-btn px-2.5 py-1 text-[11px] ${
                              isActive ? 'bg-[#4ADE80]' : 'bg-[#FFD600]'
                            }`}
                          >
                            {isActive ? 'Open' : 'Select'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
