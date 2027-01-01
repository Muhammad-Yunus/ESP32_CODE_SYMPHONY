import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  AlertTriangle,
  Check,
  Trash2,
  Move,
} from 'lucide-react';
import { getBoardVisualConfig } from '../lib/boardPinMaps.ts';
import { routeBoardTraces } from '../lib/pcbTraceRouter.ts';
import type {
  ChipProfile,
  DriveStrength,
  PinAssignment,
  PinIoMode,
  ProjectFullState,
  PullMode,
} from '../../shared/types.ts';

interface PinoutPageProps {
  state: ProjectFullState;
  chip: ChipProfile;
  onSavePin: (pin: {
    gpioNum: number;
    peripheral: string;
    signal: string;
    userLabel?: string;
    ioMode: PinIoMode;
    pullMode: PullMode;
    driveStrength: DriveStrength;
    isRtcWakeup: boolean;
  }) => Promise<void>;
  onResetPin: (gpioNum: number) => Promise<void>;
  hideSidebar?: boolean;
  externalSelectedGpio?: number | null;
}

const COLOR_MAP: Record<string, string> = {
  green: 'bg-[#4ADE80]',
  yellow: 'bg-[#FFD600]',
  pink: 'bg-[#FF6B9D]',
  blue: 'bg-[#38BDF8]',
  orange: 'bg-[#FB923C]',
  purple: 'bg-[#A78BFA]',
};

function getPinHexColor(signal: string): string {
  const s = signal.toUpperCase();
  if (s.includes('UART')) return '#4ADE80';
  if (s.includes('I2C')) return '#FFD600';
  if (s.includes('SPI') || s.includes('MIPI')) return '#FF6B9D';
  if (s.includes('ADC') || s.includes('HOSTED') || s.includes('SDIO') || s.includes('SDMMC')) return '#38BDF8';
  if (s.includes('LEDC') || s.includes('DAC') || s.includes('RMT') || s.includes('PWM') || s.includes('MCPWM')) return '#FB923C';
  if (s.includes('USB') || s.includes('EMAC') || s.includes('TWAI')) return '#A78BFA';
  if (s.includes('I2S')) return '#2DD4BF';
  if (s.includes('TOUCH')) return '#FACC15';
  if (s.includes('BOOT')) return '#F87171';
  return '#86EFAC';
}

function formatLabelMacro(raw: string): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return '';
  const safe = /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
  return safe.endsWith('_PIN') ? safe : `${safe}_PIN`;
}

export function PinoutPage({
  state,
  chip,
  onSavePin,
  onResetPin,
  hideSidebar = false,
  externalSelectedGpio = null,
}: PinoutPageProps) {
  const [search, setSearch] = useState('');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [showAllLabels, setShowAllLabels] = useState(true);
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const [selectedGpio, setSelectedGpio] = useState<number>(
    externalSelectedGpio ?? state.pins[0]?.gpioNum ?? chip.pins[0]?.gpio ?? 0
  );
  const visualCfg = getBoardVisualConfig(chip.id, state.project.boardPreset);
  const imgFailed = failedImageUrl === visualCfg.image;

  const pinCap = chip.pins.find((p) => p.gpio === selectedGpio) || chip.pins[0];
  const currentAssignment: PinAssignment | undefined = state.pins.find(
    (p) => p.gpioNum === pinCap?.gpio
  );

  const [draftSignal, setDraftSignal] = useState('');
  const [draftLabel, setDraftLabel] = useState('');
  const [draftMode, setDraftMode] = useState<PinIoMode>('input_output');
  const [draftPull, setDraftPull] = useState<PullMode>('pullup');
  const [draftDrive, setDraftDrive] = useState<DriveStrength>(2);
  const [draftRtc, setDraftRtc] = useState(false);

  const selectPin = (gpio: number) => {
    setSelectedGpio(gpio);
    const existing = state.pins.find((p) => p.gpioNum === gpio);
    const cap = chip.pins.find((p) => p.gpio === gpio);
    const isInputOnly = Boolean(cap?.inputOnly);
    const nextMode: PinIoMode = existing?.ioMode || (isInputOnly ? 'input' : 'input_output');
    setDraftSignal(existing?.signal || cap?.functions[0] || 'GPIO');
    setDraftLabel(existing?.userLabel || '');
    setDraftMode(
      isInputOnly && nextMode !== 'input' && nextMode !== 'analog' ? 'input' : nextMode
    );
    setDraftPull(isInputOnly ? 'none' : existing?.pullMode || 'none');
    setDraftDrive(existing?.driveStrength ?? 2);
    setDraftRtc(cap?.rtcIo ? (existing?.isRtcWakeup ?? false) : false);
  };

  // Keep selected pin & draft fields strictly synchronized on chip/project/assignment changes
  useEffect(() => {
    const capExists = chip.pins.some((p) => p.gpio === selectedGpio);
    const targetGpio = capExists
      ? selectedGpio
      : state.pins[0]?.gpioNum ?? chip.pins[0]?.gpio ?? 0;
    if (targetGpio !== selectedGpio) {
      setSelectedGpio(targetGpio);
      return;
    }
    const cap = chip.pins.find((p) => p.gpio === targetGpio);
    const existing = state.pins.find((p) => p.gpioNum === targetGpio);
    const isInputOnly = Boolean(cap?.inputOnly);
    const nextMode: PinIoMode = existing?.ioMode || (isInputOnly ? 'input' : 'input_output');
    setDraftSignal(existing?.signal || cap?.functions[0] || 'GPIO');
    setDraftLabel(existing?.userLabel || '');
    setDraftMode(
      isInputOnly && nextMode !== 'input' && nextMode !== 'analog' ? 'input' : nextMode
    );
    setDraftPull(isInputOnly ? 'none' : existing?.pullMode || 'none');
    setDraftDrive(existing?.driveStrength ?? 2);
    setDraftRtc(cap?.rtcIo ? (existing?.isRtcWakeup ?? false) : false);
  }, [chip.id, state.project.id, selectedGpio, currentAssignment?.id, currentAssignment?.signal, currentAssignment?.userLabel, currentAssignment?.ioMode, currentAssignment?.pullMode, currentAssignment?.driveStrength, currentAssignment?.isRtcWakeup]);

  useEffect(() => {
    if (
      externalSelectedGpio !== null &&
      externalSelectedGpio !== undefined &&
      chip.pins.some((p) => p.gpio === externalSelectedGpio)
    ) {
      setSelectedGpio(externalSelectedGpio);
    }
  }, [externalSelectedGpio, chip.pins]);

  // Reset pan & zoom smoothly when changing boards
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [chip.id]);

  // Non-passive mouse wheel listener for smooth zoom anchored at cursor
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - rect.left - rect.width / 2;
      const cy = e.clientY - rect.top - rect.height / 2;
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      setZoom((prevZoom) => {
        const nextZoom = Math.max(0.6, Math.min(3.0, Number((prevZoom * factor).toFixed(3))));
        const ratio = nextZoom / prevZoom;
        setPan((prevPan) => ({
          x: cx - (cx - prevPan.x) * ratio,
          y: cy - (cy - prevPan.y) * ratio,
        }));
        return nextZoom;
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as Element;
    if (target.closest('[data-pin-interactive="true"]')) return;
    panStartRef.current = { x: e.clientX, y: e.clientY, ox: pan.x, oy: pan.y };
    setIsPanning(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panStartRef.current) return;
    setPan({
      x: panStartRef.current.ox + (e.clientX - panStartRef.current.x),
      y: panStartRef.current.oy + (e.clientY - panStartRef.current.y),
    });
  };

  const handlePointerUp = () => {
    panStartRef.current = null;
    setIsPanning(false);
  };

  // Route strict 0°/45°/90° max-3-segment PCB traces for visible pins
  const routedTraces = useMemo(() => {
    const visiblePins = visualCfg.pins.filter((anchor) => {
      if (!chip.pins.some((p) => p.gpio === anchor.gpio)) return false;
      const assigned = state.pins.find((a) => a.gpioNum === anchor.gpio);
      return showAllLabels || Boolean(assigned) || anchor.gpio === pinCap?.gpio;
    });
    return routeBoardTraces(visualCfg, visiblePins);
  }, [visualCfg, chip.pins, state.pins, showAllLabels, pinCap?.gpio]);

  // All pads (even if labels are toggled to Active Only, gold pad dots stay clickable)
  const padDots = useMemo(() => {
    return visualCfg.pins
      .filter((a) => chip.pins.some((p) => p.gpio === a.gpio))
      .map((anchor) => ({
        anchor,
        px: visualCfg.imgRect.x + (anchor.x / 100) * visualCfg.imgRect.w,
        py: visualCfg.imgRect.y + (anchor.y / 100) * visualCfg.imgRect.h,
      }));
  }, [visualCfg, chip.pins]);

  // Sync draft when selected pin doesn't match active chip
  const effectiveSignal =
    draftSignal && pinCap?.functions.includes(draftSignal)
      ? draftSignal
      : currentAssignment?.signal || pinCap?.functions[0] || 'GPIO';

  const pinWarnings = state.warnings.filter((w) => w.gpioNum === pinCap?.gpio);

  const derivePeripheral = (sig: string): string => {
    const s = sig.toUpperCase();
    if (s.startsWith('LP_UART')) return 'LP_UART';
    if (s.startsWith('UART2')) return 'UART2';
    if (s.startsWith('UART1')) return 'UART1';
    if (s.startsWith('UART')) return 'UART0';
    if (s.startsWith('LP_I2C')) return 'LP_I2C';
    if (s.startsWith('I2C1')) return 'I2C1';
    if (s.startsWith('I2C')) return 'I2C0';
    if (s.startsWith('SPI3') || s.startsWith('VSPI')) return 'SPI3';
    if (s.startsWith('SPI')) return 'SPI2';
    if (s.startsWith('I2S1')) return 'I2S1';
    if (s.startsWith('I2S')) return 'I2S0';
    if (s.startsWith('TWAI') || s.startsWith('CAN')) return 'TWAI';
    if (s.startsWith('ADC1')) return 'ADC1';
    if (s.startsWith('ADC2')) return 'ADC2';
    if (s.startsWith('DAC')) return 'DAC';
    if (s.startsWith('TOUCH')) return 'TOUCH';
    if (s.startsWith('LEDC') || s.startsWith('PWM')) return 'LEDC';
    if (s.startsWith('MCPWM')) return 'MCPWM';
    if (s.startsWith('RMT')) return 'RMT';
    if (s.startsWith('PCNT')) return 'PCNT';
    if (s.startsWith('LCD') || s.startsWith('CAM')) return 'LCD_CAM';
    if (s.startsWith('HOSTED') || s.startsWith('SDIO')) return 'SDIO';
    if (s.startsWith('SDMMC')) return 'SDMMC';
    if (s.startsWith('RMII') || s.startsWith('EMAC')) return 'EMAC';
    if (s.startsWith('MIPI')) return 'MIPI';
    if (s.startsWith('H264')) return 'H264';
    if (s.startsWith('USB_JTAG') || s.startsWith('USB_D')) return 'USB';
    if (s.startsWith('RTC')) return 'RTC';
    if (s.startsWith('BOOT')) return 'SYS';
    return 'GPIO';
  };

  const handleApply = async () => {
    if (!pinCap) return;
    const isInputOnly = Boolean(pinCap.inputOnly);
    const safeMode: PinIoMode =
      isInputOnly && draftMode !== 'input' && draftMode !== 'analog' ? 'input' : draftMode;
    const safePull: PullMode = isInputOnly ? 'none' : draftPull;
    await onSavePin({
      gpioNum: pinCap.gpio,
      peripheral: derivePeripheral(effectiveSignal),
      signal: effectiveSignal,
      userLabel: draftLabel.trim(),
      ioMode: safeMode,
      pullMode: safePull,
      driveStrength: draftDrive,
      isRtcWakeup: Boolean(pinCap.rtcIo && draftRtc),
    });
  };

  const filteredTree = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return chip.peripheralTree;
    return chip.peripheralTree
      .map((cat) => ({
        ...cat,
        items: cat.items.filter(
          (item) =>
            item.label.toLowerCase().includes(q) || item.id.toLowerCase().includes(q)
        ),
      }))
      .filter((cat) => cat.items.length > 0);
  }, [chip, search]);

  return (
    <div className={`grid grid-cols-1 ${hideSidebar ? 'xl:grid-cols-12' : 'lg:grid-cols-12'} gap-4 items-stretch`}>
      {/* Left Peripheral Config Tree */}
      {!hideSidebar && (
      <aside className="lg:col-span-3 nb-card p-4 flex flex-col gap-3">
        <div className="text-sm font-extrabold uppercase tracking-wide border-b-2 border-black pb-2">
          Peripheral Config
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter peripherals..."
            className="nb-input w-full pl-9 pr-3 py-1.5 text-xs"
          />
        </div>

        <div className="space-y-4 overflow-y-auto pr-1 flex-1">
          {filteredTree.map((cat) => (
            <div key={cat.category} className="space-y-1.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                {cat.category}
              </div>
              {cat.items.map((item) => {
                const count = state.pins.filter((p) => p.peripheral === item.id).length;
                const active = count > 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      const assignedMatch = state.pins.find((p) => p.peripheral === item.id);
                      if (assignedMatch) {
                        selectPin(assignedMatch.gpioNum);
                        return;
                      }
                      const idUpper = item.id.toUpperCase();
                      const compat = chip.pins.find((cp) => {
                        if (idUpper === 'ADC1') return cp.adc?.unit === 'ADC1';
                        if (idUpper === 'ADC2') return cp.adc?.unit === 'ADC2';
                        if (idUpper === 'DAC') return cp.dac !== undefined;
                        if (idUpper === 'TOUCH') return cp.touch !== undefined;
                        if (idUpper === 'RTC') return Boolean(cp.rtcIo);
                        if (idUpper === 'USB' || idUpper === 'USB_JTAG') return Boolean(cp.usbJtag);
                        if (idUpper === 'SYS') return Boolean(cp.strapping);
                        return cp.functions.some((fn) => fn.toUpperCase().includes(idUpper.replace(/[0-9]$/, '')));
                      });
                      const fallback = compat || chip.pins.find((cp) => !cp.flashPsram && !cp.inputOnly) || chip.pins[0];
                      if (fallback) selectPin(fallback.gpio);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border-2 border-black text-xs font-bold transition-colors ${
                      active ? `${COLOR_MAP[item.color] || 'bg-[#FFE066]'}` : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span
                        className={`w-3.5 h-3.5 rounded border border-black flex items-center justify-center ${
                          active ? 'bg-black text-white' : 'bg-white'
                        }`}
                      >
                        {active && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </span>
                    {count > 0 && (
                      <span className="font-mono text-[10px] bg-white/80 px-1.5 rounded border border-black">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* Active Guardrails summary */}
        {state.warnings.length > 0 && (
          <div className="border-t-2 border-black pt-3 space-y-1.5">
            <div className="text-[11px] font-extrabold uppercase flex items-center gap-1.5 text-black">
              <AlertTriangle className="w-3.5 h-3.5 text-[#FB923C]" strokeWidth={2.5} />
              Hardware Guardrails ({state.warnings.length})
            </div>
            <div className="max-h-32 overflow-y-auto space-y-1">
              {state.warnings.slice(0, 5).map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => w.gpioNum !== undefined && selectPin(w.gpioNum)}
                  className={`w-full text-left p-1.5 rounded border border-black text-[10.5px] leading-snug ${
                    w.severity === 'error' ? 'bg-[#FF6B9D]/35' : 'bg-[#FFE066]/45'
                  }`}
                >
                  {w.message}
                </button>
              ))}
            </div>
          </div>
        )}
      </aside>
      )}

      {/* Center Interactive 2D Board / Chip Diagram */}
      <section className={`${hideSidebar ? 'xl:col-span-8' : 'lg:col-span-6'} nb-card nb-grid-surface p-4 flex flex-col relative overflow-hidden min-h-[540px]`}>
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <div className="text-sm font-extrabold">{state.project.boardPreset}</div>
            <div className="text-[11px] font-mono text-slate-600">
              {chip.displayName} · {chip.cores}-Core · {state.project.flashSizeMb}MB Flash
              {chip.supportsPsram && state.project.psramMode !== 'none'
                ? ` · ${state.project.psramMode.toUpperCase()} PSRAM`
                : ''}
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap justify-end">
            <button
              type="button"
              onClick={() => setShowAllLabels((v) => !v)}
              className={`nb-btn px-2.5 py-1.5 text-[11px] ${
                showAllLabels ? 'bg-[#FFE066]' : 'bg-white'
              }`}
              title="Toggle all pin labels vs assigned only"
            >
              {showAllLabels ? 'Labels: All' : 'Labels: Active'}
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
              className="nb-btn bg-white p-1.5"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-xs font-bold w-11 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3.0, Number((z + 0.15).toFixed(2))))}
              className="nb-btn bg-white p-1.5"
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleResetView}
              className="nb-btn bg-white px-2.5 py-1.5 text-xs flex items-center gap-1"
              title="Reset zoom & pan (or double-click canvas)"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          </div>
        </div>

        {/* Interactive Pan & Scroll-Zoom PCB Canvas */}
        <div
          ref={viewportRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDoubleClick={handleResetView}
          className={`flex-1 flex items-center justify-center overflow-hidden relative rounded-lg border-2 border-black/10 select-none min-h-[480px] ${
            isPanning ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          style={{ touchAction: 'none' }}
        >
          {/* Subtle CAD navigation hint */}
          <div className="pointer-events-none absolute bottom-2 right-2 z-10 px-2 py-0.5 rounded bg-white/90 border border-black/30 text-[10px] font-mono text-slate-600 flex items-center gap-1">
            <Move className="w-3 h-3" /> Scroll to zoom · Drag to pan · Dbl-click reset
          </div>

          <div
            className="w-full flex items-center justify-center will-change-transform origin-center"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transition: isPanning ? 'none' : 'transform 60ms ease-out',
            }}
          >
            <svg
              viewBox={`0 0 ${visualCfg.svgWidth} ${visualCfg.svgHeight}`}
              className="w-full h-auto max-h-[680px] select-none overflow-visible"
              role="img"
              aria-label={`${state.project.boardPreset} interactive pinout diagram`}
            >
              {/* Real DevBoard PCB image */}
              {!imgFailed ? (
                <image
                  href={visualCfg.image}
                  x={visualCfg.imgRect.x}
                  y={visualCfg.imgRect.y}
                  width={visualCfg.imgRect.w}
                  height={visualCfg.imgRect.h}
                  preserveAspectRatio="xMidYMid meet"
                  style={{ mixBlendMode: 'multiply' }}
                  onError={() => setFailedImageUrl(visualCfg.image)}
                />
              ) : (
                <g>
                  <rect
                    x={visualCfg.imgRect.x + 80}
                    y={visualCfg.imgRect.y + 40}
                    width={visualCfg.imgRect.w - 160}
                    height={visualCfg.imgRect.h - 80}
                    rx={16}
                    fill="#262A30"
                    stroke="#000"
                    strokeWidth={3}
                  />
                  <text
                    x={visualCfg.imgRect.x + visualCfg.imgRect.w / 2}
                    y={visualCfg.imgRect.y + visualCfg.imgRect.h / 2}
                    textAnchor="middle"
                    fill="#fff"
                    fontSize={18}
                    fontWeight={800}
                    fontFamily="Outfit, sans-serif"
                  >
                    {chip.shortName}
                  </text>
                </g>
              )}

              {/* Layer 1: Strict 0° / 45° / 90° max-3-segment PCB traces (2x thickness, selected drawn last) */}
              {[...routedTraces]
                .sort((a, b) => Number(a.gpio === pinCap?.gpio) - Number(b.gpio === pinCap?.gpio))
                .map((trace) => {
                  const assigned = state.pins.find((a) => a.gpioNum === trace.gpio);
                  const selected = trace.gpio === pinCap?.gpio;
                  const ptsStr = trace.points.map((p) => `${p.x},${p.y}`).join(' ');
                  const strokeColor = selected
                    ? '#FF6B9D'
                    : assigned
                      ? '#000000'
                      : 'rgba(15,23,42,0.58)';
                  return (
                    <polyline
                      key={`line-${trace.gpio}`}
                      points={ptsStr}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={selected ? 5.6 : assigned ? 4.0 : 2.6}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  );
                })}

              {/* Layer 2: Exact Pad Target Dots centered on real gold header pads */}
              {padDots.map(({ anchor, px, py }) => {
                const assigned = state.pins.find((a) => a.gpioNum === anchor.gpio);
                const selected = anchor.gpio === pinCap?.gpio;
                const fill = selected
                  ? '#FF6B9D'
                  : assigned
                    ? getPinHexColor(assigned.signal)
                    : '#FFFFFF';

                return (
                  <g
                    key={`pad-${anchor.gpio}`}
                    data-pin-interactive="true"
                    onClick={() => selectPin(anchor.gpio)}
                    style={{ cursor: 'pointer' }}
                  >
                    <title>
                      {`GPIO${anchor.gpio} (${anchor.silkscreen})${assigned ? ` → ${assigned.userLabel ? `${assigned.userLabel} (${assigned.signal})` : assigned.signal}` : ''}`}
                    </title>
                    {selected && (
                      <circle
                        cx={px}
                        cy={py}
                        r={12.5}
                        fill="rgba(255,107,157,0.35)"
                        stroke="#000"
                        strokeWidth={2.2}
                      />
                    )}
                    <circle
                      cx={px}
                      cy={py}
                      r={selected ? 7.4 : assigned ? 6.2 : 5.0}
                      fill={fill}
                      stroke="#000000"
                      strokeWidth={selected ? 3.0 : 2.2}
                    />
                  </g>
                );
              })}

              {/* Layer 3: 2x Crisp Non-Overlapping Callout Badges (vertical on ESP32-P4 bottom J9 header) */}
              {routedTraces.map((trace) => {
                const anchor = visualCfg.pins.find((p) => p.gpio === trace.gpio);
                const cap = chip.pins.find((p) => p.gpio === trace.gpio);
                if (!anchor || !cap) return null;
                const assigned = state.pins.find((a) => a.gpioNum === trace.gpio);
                const selected = trace.gpio === pinCap?.gpio;
                const isVertical = Boolean(trace.verticalBadge);
                const isTopBottom = trace.side === 'top' || trace.side === 'bottom';
                const { x: bx, y: by, w: badgeW, h: badgeH } = trace.badgeRect;

                const fill = assigned
                  ? getPinHexColor(assigned.signal)
                  : selected
                    ? '#FFE4EE'
                    : '#FFFFFF';
                const shadowFill = selected ? '#FF6B9D' : '#000000';
                const gpioText = `IO${String(trace.gpio).padStart(2, '0')}`;
                const userLbl = assigned?.userLabel?.trim() || '';
                const rawRight = assigned ? (userLbl || assigned.signal) : anchor.silkscreen;
                const rightText = rawRight.length > 13 ? `${rawRight.slice(0, 12)}…` : rawRight;
                const badgeTooltip = assigned
                  ? `GPIO${trace.gpio}${userLbl ? ` · ${userLbl}` : ''} → ${assigned.signal}`
                  : `GPIO${trace.gpio} (${anchor.silkscreen})`;
                const label = isVertical
                  ? `${gpioText} · ${rightText}`
                  : isTopBottom
                    ? `${gpioText} ${rightText}`.slice(0, 16)
                    : `${gpioText} · ${rightText}`;

                const shadowOffset = selected ? 5 : 4;
                const strokeW = selected ? 4.4 : 3.0;

                if (isVertical) {
                  const textCenterX = bx + badgeW / 2;
                  const textStartY = by + badgeH - (cap.strapping ? 34 : 14);
                  return (
                    <g
                      key={`badge-${trace.gpio}`}
                      data-pin-interactive="true"
                      onClick={() => selectPin(trace.gpio)}
                      style={{ cursor: 'pointer' }}
                    >
                      <title>{badgeTooltip}</title>
                      <rect
                        x={bx + shadowOffset}
                        y={by + shadowOffset}
                        width={badgeW}
                        height={badgeH}
                        rx={9}
                        fill={shadowFill}
                      />
                      <rect
                        x={bx}
                        y={by}
                        width={badgeW}
                        height={badgeH}
                        rx={9}
                        fill={fill}
                        stroke="#000000"
                        strokeWidth={strokeW}
                      />
                      {cap.strapping && (
                        <circle
                          cx={bx + badgeW / 2}
                          cy={by + badgeH - 18}
                          r={5.8}
                          fill="#EF4444"
                          stroke="#000"
                          strokeWidth={1.8}
                        />
                      )}
                      <text
                        x={textCenterX}
                        y={textStartY}
                        textAnchor="start"
                        dominantBaseline="central"
                        transform={`rotate(-90 ${textCenterX} ${textStartY})`}
                        fill="#000000"
                        fontSize={16.5}
                        fontWeight={700}
                        fontFamily="JetBrains Mono, ui-monospace, monospace"
                      >
                        {label}
                      </text>
                    </g>
                  );
                }

                return (
                  <g
                    key={`badge-${trace.gpio}`}
                    data-pin-interactive="true"
                    onClick={() => selectPin(trace.gpio)}
                    style={{ cursor: 'pointer' }}
                  >
                    <title>{badgeTooltip}</title>
                    <rect
                      x={bx + shadowOffset}
                      y={by + shadowOffset}
                      width={badgeW}
                      height={badgeH}
                      rx={9}
                      fill={shadowFill}
                    />
                    <rect
                      x={bx}
                      y={by}
                      width={badgeW}
                      height={badgeH}
                      rx={9}
                      fill={fill}
                      stroke="#000000"
                      strokeWidth={strokeW}
                    />
                    {cap.strapping && (
                      <circle
                        cx={bx + (trace.side === 'right' ? badgeW - 18 : 18)}
                        cy={by + badgeH / 2}
                        r={5.8}
                        fill="#EF4444"
                        stroke="#000"
                        strokeWidth={1.8}
                      />
                    )}
                    <text
                      x={
                        trace.side === 'left'
                          ? bx + badgeW - 14
                          : trace.side === 'right'
                            ? bx + 14
                            : bx + badgeW / 2
                      }
                      y={by + badgeH / 2}
                      textAnchor={
                        trace.side === 'left'
                          ? 'end'
                          : trace.side === 'right'
                            ? 'start'
                            : 'middle'
                      }
                      dominantBaseline="central"
                      fill="#000000"
                      fontSize={isTopBottom ? 16.5 : 18}
                      fontWeight={700}
                      fontFamily="JetBrains Mono, ui-monospace, monospace"
                    >
                      {label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </section>

      {/* Right Pin Configuration Inspector */}
      <aside className={`${hideSidebar ? 'xl:col-span-4' : 'lg:col-span-3'} nb-card p-4 flex flex-col gap-3`}>
        <div className="flex items-center justify-between border-b-2 border-black pb-2">
          <span className="text-sm font-extrabold uppercase">Pin Config</span>
          <span className="nb-pill bg-[#FF6B9D] px-3 py-0.5 font-mono text-xs">
            GPIO{String(pinCap?.gpio ?? 0).padStart(2, '0')}
          </span>
        </div>

        {pinCap && (
          <div className="space-y-3 flex-1">
            <div>
              <label className="block text-[11px] font-extrabold uppercase mb-1">
                Signal / Function
              </label>
              <select
                value={effectiveSignal}
                onChange={(e) => setDraftSignal(e.target.value)}
                className="nb-select w-full font-mono text-xs bg-[#FFE066]"
              >
                {!pinCap.functions.includes(effectiveSignal) && (
                  <option value={effectiveSignal} className="bg-white">
                    {effectiveSignal}
                  </option>
                )}
                {pinCap.functions.map((fn) => (
                  <option key={fn} value={fn} className="bg-white">
                    {fn}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-extrabold uppercase mb-1">
                User Label (Optional)
              </label>
              <input
                type="text"
                maxLength={32}
                value={draftLabel}
                onChange={(e) => setDraftLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleApply();
                  }
                }}
                placeholder="e.g. STATUS_LED, BTN_OK"
                className="nb-input w-full font-mono text-xs bg-white"
              />
              {draftLabel.trim() && formatLabelMacro(draftLabel) && (
                <div className="text-[10px] font-mono text-slate-600 mt-1 truncate">
                  C macro: <code className="font-bold text-black">#define {formatLabelMacro(draftLabel)} GPIO_NUM_{pinCap.gpio}</code>
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-extrabold uppercase mb-1">I/O Mode</label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['open_drain', 'input_output', 'output', 'input', 'analog'] as PinIoMode[]).map(
                  (m) => {
                    const disallowed = Boolean(pinCap.inputOnly && m !== 'input' && m !== 'analog');
                    return (
                      <button
                        key={m}
                        type="button"
                        disabled={disallowed}
                        onClick={() => setDraftMode(m)}
                        title={disallowed ? 'Disabled: hardware input-only pin' : undefined}
                        className={`px-2 py-1.5 rounded-lg border-2 border-black text-[11px] font-bold ${
                          disallowed
                            ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                            : draftMode === m
                            ? 'bg-[#38BDF8]'
                            : 'bg-white'
                        }`}
                      >
                        {m.replace('_', ' ')}
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-extrabold uppercase mb-1">
                Pull Mode {pinCap.inputOnly ? '(No internal pull)' : ''}
              </label>
              <select
                value={pinCap.inputOnly ? 'none' : draftPull}
                disabled={Boolean(pinCap.inputOnly)}
                onChange={(e) => setDraftPull(e.target.value as PullMode)}
                className="nb-select w-full text-xs disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <option value="none">None (Floating)</option>
                <option value="pullup">Pull-up [ON]</option>
                <option value="pulldown">Pull-down [ON]</option>
                <option value="pullup_pulldown">Pull-up + Pull-down</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-extrabold uppercase mb-1">
                Drive Strength {pinCap.inputOnly ? '(N/A input-only)' : ''}
              </label>
              <select
                value={draftDrive}
                disabled={Boolean(pinCap.inputOnly)}
                onChange={(e) => setDraftDrive(Number(e.target.value) as DriveStrength)}
                className="nb-select w-full text-xs disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <option value={0}>5mA (Weak)</option>
                <option value={1}>10mA (Medium)</option>
                <option value={2}>20mA (Default)</option>
                <option value={3}>40mA (Strong)</option>
              </select>
            </div>

            {/* Hardware Capability & RTC IO Callout */}
            <div className="rounded-lg border-2 border-black bg-[#FFE066]/40 p-2.5 text-xs space-y-1">
              <div className="font-extrabold flex items-center justify-between">
                <span>RTC IO Wake-up</span>
                <input
                  type="checkbox"
                  disabled={!pinCap.rtcIo}
                  checked={Boolean(pinCap.rtcIo && draftRtc)}
                  onChange={(e) => setDraftRtc(e.target.checked)}
                  className="w-4 h-4 accent-black cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
              <p className="text-[11px] leading-snug text-black/80">
                {pinCap.rtcIo
                  ? `Wake-up compatible on Sleep Domain (${[
                      chip.features.supportsExt0 ? 'EXT0' : null,
                      chip.features.supportsExt1 ? 'EXT1' : null,
                      chip.features.supportsGpioDeepSleepWakeup ? 'GPIO Deep-Sleep' : null,
                    ]
                      .filter(Boolean)
                      .join('/') || 'RTC'}).`
                  : 'Not an RTC IO pin — deep-sleep wake-up is unavailable on this pin.'}
              </p>
              {pinCap.adc && (
                <div className="font-mono text-[10.5px] font-bold pt-1">
                  Analog: {pinCap.adc.unit}_CH{pinCap.adc.channel}
                  {pinCap.adc.unit === 'ADC2'
                    ? chip.id === 'esp32c3'
                      ? ' (ESP32-C3 ADC2 errata — avoid)'
                      : chip.wireless.internalRadio
                      ? ' (conflicts w/ Wi-Fi)'
                      : ''
                    : ' (Wi-Fi safe)'}
                  <div className="font-sans font-normal text-[10px] text-black/70">
                    Auto-syncs with ADC tab (<code className="font-mono">adc_oneshot</code>) when saved as analog/ADC.
                  </div>
                </div>
              )}
              {pinCap.inputOnly && (
                <div className="font-mono text-[10.5px] font-bold text-red-900">
                  Hardware constraint: Input-only pin (no output driver or internal pull-up/down).
                </div>
              )}
            </div>

            {/* Per-pin Guardrail Alerts */}
            {pinWarnings.map((w) => (
              <div
                key={w.id}
                className={`rounded-lg border-2 border-black p-2.5 text-[11px] font-semibold flex items-start gap-2 ${
                  w.severity === 'error' ? 'bg-[#FF6B9D]/40' : 'bg-[#FB923C]/35'
                }`}
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2.5} />
                <span>{w.message}</span>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2 pt-2">
          <button
            type="button"
            onClick={handleApply}
            className="nb-btn flex-1 bg-[#4ADE80] py-2 text-xs uppercase tracking-wide"
          >
            Apply Settings
          </button>
          {currentAssignment && (
            <button
              type="button"
              onClick={() => onResetPin(pinCap.gpio)}
              title="Unassign Pin"
              className="nb-btn bg-white p-2"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
