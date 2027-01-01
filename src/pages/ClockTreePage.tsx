import { useState } from 'react';
import { AlertTriangle, Clock, Minus, Plus, RotateCcw } from 'lucide-react';
import { buildChipClockModel, computeRealApbMhz } from '../lib/clockTreeModels.ts';
import type { ChipProfile, ClockConfig, ProjectFullState } from '../../shared/types.ts';

interface ClockTreePageProps {
  state: ProjectFullState;
  chip: ChipProfile;
  onUpdateClock: (cfg: Omit<ClockConfig, 'id' | 'projectId'>) => Promise<void>;
}

const PRESCALER_PILL_W = 52;
const PRESCALER_PILL_H = 24;

function PrescalerBadge({
  cx,
  cy,
  text,
  active = true,
  accentColor = '#FFFFFF',
}: {
  cx: number;
  cy: number;
  text: string;
  active?: boolean;
  accentColor?: string;
}) {
  const x = cx - PRESCALER_PILL_W / 2;
  const y = cy - PRESCALER_PILL_H / 2;
  return (
    <g>
      <rect x={x + 2} y={y + 2} width={PRESCALER_PILL_W} height={PRESCALER_PILL_H} rx={5} fill="#000000" />
      <rect
        x={x}
        y={y}
        width={PRESCALER_PILL_W}
        height={PRESCALER_PILL_H}
        rx={5}
        fill={active ? accentColor : '#F1F5F9'}
        stroke="#000000"
        strokeWidth={1.8}
        strokeDasharray={active ? undefined : '4 2'}
      />
      <text
        x={cx}
        y={cy}
        textAnchor="middle"
        dominantBaseline="central"
        fill={active ? '#000000' : '#64748B'}
        fontSize={10.5}
        fontWeight={800}
        fontFamily="JetBrains Mono, ui-monospace, monospace"
      >
        {text}
      </text>
    </g>
  );
}

function MuxTrapezoid({
  x,
  y,
  w,
  h,
  label,
  ticks,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  ticks?: number[];
}) {
  const inset = 12;
  const pts = `${x},${y} ${x + w},${y + inset} ${x + w},${y + h - inset} ${x},${y + h}`;
  const shadowPts = `${x + 3},${y + 3} ${x + w + 3},${y + inset + 3} ${x + w + 3},${y + h - inset + 3} ${x + 3},${y + h + 3}`;
  const tickList = ticks ?? [y + h * 0.25, y + h * 0.75];
  return (
    <g>
      <text
        x={x + w / 2}
        y={y - 10}
        textAnchor="middle"
        fill="#0F172A"
        fontSize={9.5}
        fontWeight={800}
        fontFamily="Outfit, system-ui, sans-serif"
      >
        {label}
      </text>
      <polygon points={shadowPts} fill="#000000" />
      <polygon
        points={pts}
        fill="#FFFFFF"
        stroke="#000000"
        strokeWidth={2.2}
        strokeLinejoin="round"
      />
      {tickList.map((ty, i) => (
        <line key={i} x1={x + 8} y1={ty} x2={x + 15} y2={ty} stroke="#000" strokeWidth={1.6} />
      ))}
    </g>
  );
}

function SchematicBox({
  x,
  y,
  w,
  h,
  fill,
  title,
  value,
  subtitle,
  active = true,
  onClick,
  clickableHint,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  title?: string;
  value?: string;
  subtitle?: string;
  active?: boolean;
  onClick?: () => void;
  clickableHint?: string;
}) {
  return (
    <g onClick={onClick} style={onClick ? { cursor: 'pointer' } : undefined}>
      {clickableHint && <title>{clickableHint}</title>}
      <rect x={x + 3} y={y + 3} width={w} height={h} rx={8} fill={active ? '#000000' : '#94A3B8'} />
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={8}
        fill={active ? fill : '#E2E8F0'}
        stroke="#000000"
        strokeWidth={active ? 2.2 : 1.7}
        strokeDasharray={active ? undefined : '5 3'}
      />
      {value && title ? (
        <>
          <text
            x={x + w / 2}
            y={y + (subtitle ? h * 0.28 : h * 0.36)}
            textAnchor="middle"
            dominantBaseline="central"
            fill={active ? '#000000' : '#334155'}
            fontSize={10}
            fontWeight={800}
            fontFamily="Outfit, system-ui, sans-serif"
          >
            {title}
          </text>
          <text
            x={x + w / 2}
            y={y + (subtitle ? h * 0.56 : h * 0.7)}
            textAnchor="middle"
            dominantBaseline="central"
            fill={active ? '#000000' : '#475569'}
            fontSize={13.5}
            fontWeight={800}
            fontFamily="JetBrains Mono, ui-monospace, monospace"
          >
            {value}
          </text>
          {subtitle && (
            <text
              x={x + w / 2}
              y={y + h * 0.82}
              textAnchor="middle"
              dominantBaseline="central"
              fill={active ? 'rgba(0,0,0,0.72)' : '#64748B'}
              fontSize={9}
              fontWeight={700}
              fontFamily="JetBrains Mono, ui-monospace, monospace"
            >
              {subtitle}
            </text>
          )}
        </>
      ) : title ? (
        <text
          x={x + w / 2}
          y={y + h / 2}
          textAnchor="middle"
          dominantBaseline="central"
          fill={active ? '#000000' : '#334155'}
          fontSize={10.5}
          fontWeight={800}
          fontFamily="Outfit, system-ui, sans-serif"
        >
          {title}
        </text>
      ) : null}
    </g>
  );
}

function JunctionDot({ cx, cy, color = '#000000' }: { cx: number; cy: number; color?: string }) {
  return <circle cx={cx} cy={cy} r={3.8} fill={color} stroke="#FFFFFF" strokeWidth={1.1} />;
}

export function ClockTreePage({ state, chip, onUpdateClock }: ClockTreePageProps) {
  const cfg = state.clockConfig;
  const [zoom, setZoom] = useState(1);

  const update = (patch: Partial<Omit<ClockConfig, 'id' | 'projectId'>>) => {
    onUpdateClock({
      xtalMhz: cfg.xtalMhz,
      cpuFreqMhz: cfg.cpuFreqMhz,
      apbFreqMhz: cfg.apbFreqMhz,
      rtcFastSrc: cfg.rtcFastSrc,
      rtcSlowSrc: cfg.rtcSlowSrc,
      flashFreqMhz: cfg.flashFreqMhz,
      flashMode: cfg.flashMode,
      ...patch,
    });
  };

  const p4RevLessV3 =
    chip.id === 'esp32p4' &&
    state.kconfigOverrides.find((k) => k.key === 'CONFIG_ESP32P4_SELECTS_REV_LESS_V3')?.value === 'y';
  const effectiveCpuMhz = p4RevLessV3 && cfg.cpuFreqMhz >= 400 ? 360 : cfg.cpuFreqMhz;
  const effectiveCfg = effectiveCpuMhz === cfg.cpuFreqMhz ? cfg : { ...cfg, cpuFreqMhz: effectiveCpuMhz, apbFreqMhz: 90 };
  const model = buildChipClockModel(chip, effectiveCfg, state.project.psramMode);
  const isRcFast = cfg.rtcFastSrc.startsWith('RC_FAST');
  const isXtalSlow = cfg.rtcSlowSrc === 'XTAL_32K';
  const clockWarnings = state.warnings.filter((w) => w.area === 'clock');

  const W = model.svgWidth; // 1580
  const H = model.svgHeight;

  // Lookup key PLLs first so XTAL & CPU MUX align directly with ZERO unnecessary bends
  const primaryPll = model.plls[0];
  const primaryPllCy = primaryPll.y + primaryPll.h / 2;
  const spllBlock = model.plls.find((p) => p.id === 'spll' || p.id === 'bbpll') ?? primaryPll;
  const spllCy = spllBlock.y + spllBlock.h / 2;
  const mpllBlock = model.plls.find((p) => p.id === 'mpll');
  const apllBlock = model.plls.find((p) => p.id === 'apll');

  // Column 1: Oscillators (XTAL aligned straight to bypass corridor or primary PLL)
  const xtalH = 80;
  const xtalOutY = model.bypassRoute === 'corridor' ? model.bypassY : primaryPllCy;
  const xtalBox = { x: 24, y: xtalOutY - xtalH / 2, w: 152, h: xtalH };

  const rcFastBox = { x: 24, y: model.rtcFastY - 10, w: 152, h: 48 };
  const xtal32kBox = { x: 24, y: model.rtcSlowY - 40, w: 152, h: 34 };
  const rcSlowBox = { x: 24, y: model.rtcSlowY + 6, w: 152, h: 34 };

  // Column 2: PLL Domain
  const pllX = 278;
  const pllW = 158;
  const pllRight = pllX + pllW; // 436

  // Dedicated non-overlapping vertical routing channels (generous 20px+ spacing!)
  const tapRtcX = 200;
  const tapXtalBypassX = 220;
  const tapPllX = 240;

  const railSpllX = 460; // Black: SPLL/BBPLL -> USB, I2S, LCD_CAM
  const railMspiX = 482; // Pink:  dedicated MSPI Flash branch from SPLL/BBPLL
  const railMpllX = 504; // Purple: MPLL -> PSRAM/Media, EMAC
  const railApllX = 526; // Amber: APLL -> I2S / Classic EMAC

  // Column 3: CPU & Bus Prescalers (generous 40px+ stubs before every arrowhead!)
  const isCorridor = model.bypassRoute === 'corridor';
  const cpuMux = isCorridor
    ? { x: 556, y: primaryPllCy - 25, w: 36, h: model.bypassY - primaryPllCy + 57 }
    : { x: 556, y: primaryPllCy - 28, w: 36, h: model.bypassY - primaryPllCy + 56 };
  const cpuMuxCy = cpuMux.y + cpuMux.h / 2;
  const cpuMuxTicks = isCorridor ? [primaryPllCy, model.bypassY] : [primaryPllCy, model.bypassY];

  const cpuSel = { x: 696, y: cpuMuxCy - 48, w: 192, h: 96 };
  const cpuClk = { x: 932, y: cpuMuxCy - 38, w: 118, h: 76 };
  const apbClk = { x: 1152, y: cpuMuxCy - 34, w: 96, h: 68 };
  const trunkApbX = 1280;

  // Column 4 (LP / RTC Band): MUX trapezoids
  const rtcFastMux = { x: 760, y: model.rtcFastY - 28, w: 34, h: 56 };
  const rtcSlowMux = { x: 760, y: model.rtcSlowY - 28, w: 34, h: 56 };
  const rtcSlowTurnX = 706;

  // Column 5: Right-side Peripheral & RTC/LP Output Stack
  const outX = 1318;
  const outW = 240;
  const outH = 38;

  // Output groups (separated so NO two signals ever share a vertical wire segment!)
  const apbOutputs = model.outputs.filter((o) => o.sourceGroup === 'apb');
  const spllOutputs = model.outputs.filter((o) => o.sourceGroup === 'spll');
  const mspiOutputs = model.outputs.filter((o) => o.sourceGroup === 'mspi');
  const mpllOutputs = model.outputs.filter((o) => o.sourceGroup === 'mpll');
  const apllOutputs = model.outputs.filter((o) => o.sourceGroup === 'apll');

  const pct = (v: number, total: number) => `${(v / total) * 100}%`;

  const toggleRtcFast = () => {
    update({ rtcFastSrc: isRcFast ? 'XTAL_DIV' : model.rcFastKey });
  };
  const toggleRtcSlow = () => {
    update({ rtcSlowSrc: isXtalSlow ? model.rcSlowKey : 'XTAL_32K' });
  };

  // Strictly <= 2 bends & ZERO collinear segment overlaps across ALL 6 targets!
  const xtalRight = xtalBox.x + xtalBox.w;
  const minPllY = Math.min(...model.plls.map((p) => p.y + p.h / 2));
  const maxPllY = Math.max(...model.plls.map((p) => p.y + p.h / 2));

  // Shared XTAL horizontal trunk (solid black, drawn ONCE)
  const xtalTrunkEnd = isCorridor ? tapPllX : pllX - 5;

  // XTAL Bypass -> CPU MUX starts cleanly from its tap point (never overlaps black trunk!)
  const bypassPath = isCorridor
    ? `M ${tapPllX} ${xtalOutY} H ${cpuMux.x - 5}`
    : `M ${tapXtalBypassX} ${xtalOutY} V ${model.bypassY} H ${cpuMux.x - 5}`;

  // Primary PLL -> CPU MUX (0 bends — dead straight horizontal!)
  const primaryPllPath = `M ${pllRight} ${primaryPllCy} H ${cpuMux.x - 5}`;

  // Detect whether each PLL's horizontal line already feeds directly across its tap rail
  const spllIsPrimary = spllBlock.id === primaryPll.id;
  const spllStraightRow = spllOutputs.find((o) => Math.abs(o.y - spllCy) < 1);
  const spllBranchRows = spllOutputs.filter((o) => Math.abs(o.y - spllCy) >= 1);
  const spllHasLineAtMspi = spllIsPrimary || Boolean(spllStraightRow);

  const mpllCy = mpllBlock ? mpllBlock.y + mpllBlock.h / 2 : 0;
  const mpllStraightRow = mpllOutputs.find((o) => Math.abs(o.y - mpllCy) < 1);
  const mpllBranchRows = mpllOutputs.filter((o) => Math.abs(o.y - mpllCy) >= 1);

  const apllCy = apllBlock ? apllBlock.y + apllBlock.h / 2 : 0;
  const apllStraightRow = apllOutputs.find((o) => Math.abs(o.y - apllCy) < 1);
  const apllBranchRows = apllOutputs.filter((o) => Math.abs(o.y - apllCy) >= 1);

  // Vertical junction bounds for APB trunk
  const apbMinY = Math.min(...apbOutputs.map((o) => o.y), cpuMuxCy);
  const apbMaxY = Math.max(...apbOutputs.map((o) => o.y), cpuMuxCy);

  // Label position for XTAL Bypass
  const bypassLabelX = isCorridor ? 357 : 386;
  const bypassLabelY = isCorridor ? model.bypassY - 8 : model.bypassY - 8;

  // Color palette for distinct non-overlapping signal groups
  const COLOR_SPLL = '#000000';
  const COLOR_MSPI = '#BE185D';
  const COLOR_MPLL = '#7E22CE';
  const COLOR_APLL = '#B45309';

  return (
    <div className="space-y-4">
      <div className="nb-card p-4 md:p-5 space-y-4">
        {/* Card Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-black pb-3">
          <div>
            <h2 className="text-base md:text-lg font-extrabold tracking-tight flex items-center gap-2 uppercase">
              <Clock className="w-5 h-5" strokeWidth={2.5} />
              Clock Tree &amp; Clock Domain Configuration
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {model.domainTitle} · {chip.displayName} ({state.project.boardPreset}) · {chip.cores}{' '}
              {chip.cores === 1 ? 'HP Core' : 'HP Cores'}
              {chip.hasLpCore ? ' + LP Core' : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.1).toFixed(2))))}
              className="nb-btn bg-white p-1.5"
              title="Zoom out"
              aria-label="Zoom out"
            >
              <Minus className="w-3.5 h-3.5" strokeWidth={2.5} />
            </button>
            <span className="font-mono text-xs font-extrabold w-12 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.45, Number((z + 0.1).toFixed(2))))}
              className="nb-btn bg-white p-1.5"
              title="Zoom in"
              aria-label="Zoom in"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="nb-btn bg-white px-2.5 py-1.5 text-xs flex items-center gap-1"
              title="Reset zoom"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          </div>
        </div>

        {/* Real Clock Warnings */}
        {(clockWarnings.length > 0 || (p4RevLessV3 && cfg.cpuFreqMhz >= 400) || chip.id === 'esp32c5') && (
          <div className="space-y-1.5">
            {p4RevLessV3 && cfg.cpuFreqMhz >= 400 && (
              <div className="p-2.5 rounded-lg border-2 border-black text-xs font-bold flex items-center gap-2 bg-[#FF6B9D]/40">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                ESP32-P4 pre-v3.0 (v1.0/v1.3) supports max 360 MHz. Generated code &amp; diagram clamp 400 MHz → 360 MHz (APB 90 MHz).
              </div>
            )}
            {chip.id === 'esp32c5' && (
              <div className="p-2.5 rounded-lg border-2 border-black text-xs font-bold flex items-center gap-2 bg-[#BAE6FD]/45">
                ESP32-C5 uses runtime XTAL auto-detection (CONFIG_XTAL_FREQ_AUTO=y in sdkconfig.defaults covers both 40 MHz and 48 MHz crystals).
              </div>
            )}
            {clockWarnings.map((w) => (
              <div
                key={w.id}
                className={`p-2.5 rounded-lg border-2 border-black text-xs font-bold flex items-center gap-2 ${
                  w.severity === 'error' ? 'bg-[#FF6B9D]/40' : 'bg-[#FFE066]/45'
                }`}
              >
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {w.message}
              </div>
            ))}
          </div>
        )}

        {/* Interactive Schematic Canvas */}
        <div className="nb-grid-surface rounded-xl border-2 border-black overflow-auto p-2 md:p-4">
          <div
            className="relative mx-auto transition-transform duration-150 origin-top-left"
            style={{
              width: `${Math.round(1420 * zoom)}px`,
              maxWidth: zoom <= 1 ? '100%' : undefined,
              aspectRatio: `${W} / ${H}`,
            }}
          >
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full h-full block select-none"
              role="img"
              aria-label={`Interactive clock tree schematic for ${chip.displayName}`}
            >
              <defs>
                <marker id="clk-arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.2" markerHeight="6.2" orient="auto-start-reverse">
                  <path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill={COLOR_SPLL} />
                </marker>
                <marker id="clk-arrow-muted" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="5.8" markerHeight="5.8" orient="auto-start-reverse">
                  <path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill="#64748B" />
                </marker>
                <marker id="clk-arrow-pink" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.2" markerHeight="6.2" orient="auto-start-reverse">
                  <path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill={COLOR_MSPI} />
                </marker>
                <marker id="clk-arrow-purple" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.2" markerHeight="6.2" orient="auto-start-reverse">
                  <path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill={COLOR_MPLL} />
                </marker>
                <marker id="clk-arrow-amber" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.2" markerHeight="6.2" orient="auto-start-reverse">
                  <path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill={COLOR_APLL} />
                </marker>
              </defs>

              {/* Column Header Labels */}
              <text x={24} y={22} fontSize={10.5} fontWeight={800} fill="#475569" fontFamily="Outfit, sans-serif">
                OSCILLATORS
              </text>
              <text x={pllX} y={22} fontSize={10.5} fontWeight={800} fill="#475569" fontFamily="Outfit, sans-serif">
                PLL DOMAIN
              </text>
              <text x={cpuSel.x} y={22} fontSize={10.5} fontWeight={800} fill="#475569" fontFamily="Outfit, sans-serif">
                CPU &amp; BUS PRESCALERS
              </text>
              <text x={outX} y={22} fontSize={10.5} fontWeight={800} fill="#475569" fontFamily="Outfit, sans-serif">
                PERIPHERAL CLOCKS
              </text>

              {/* Subtle Domain Separator between HP High-Speed Domain and Low-Power / RTC Domain */}
              <line
                x1={20}
                y1={model.lpBandY}
                x2={W - 20}
                y2={model.lpBandY}
                stroke="#64748B"
                strokeWidth={1.5}
                strokeDasharray="6 5"
              />
              <rect
                x={28}
                y={model.lpBandY - 10}
                width={chip.hasLpCore ? 236 : 206}
                height={20}
                rx={4}
                fill="#FFFFFF"
                stroke="#000000"
                strokeWidth={1.4}
              />
              <text
                x={38}
                y={model.lpBandY}
                dominantBaseline="central"
                fontSize={9.5}
                fontWeight={800}
                fill="#0F172A"
                fontFamily="Outfit, sans-serif"
              >
                {chip.hasLpCore ? 'LOW-POWER / LP CORE & RTC DOMAIN' : 'RTC / DEEP-SLEEP CLOCK DOMAIN'}
              </text>

              {/* ---------------- WIRES (Layer 0: max 2 bends, zero collinear overlaps) ---------------- */}

              {/* Single shared XTAL horizontal trunk (solid black, drawn ONCE) */}
              <path
                d={`M ${xtalRight} ${xtalOutY} H ${xtalTrunkEnd}`}
                fill="none"
                stroke="#000000"
                strokeWidth={2.2}
                markerEnd={isCorridor ? undefined : 'url(#clk-arrow)'}
              />

              {/* Corridor-mode PLL fanout: ONE vertical trunk + short horizontal arrow per PLL */}
              {isCorridor && (
                <>
                  <path
                    d={`M ${tapPllX} ${minPllY} V ${maxPllY}`}
                    fill="none"
                    stroke="#000000"
                    strokeWidth={2.2}
                  />
                  {model.plls.map((pll) => {
                    const py = pll.y + pll.h / 2;
                    return (
                      <path
                        key={`xtal-to-${pll.id}`}
                        d={`M ${tapPllX} ${py} H ${pllX - 5}`}
                        fill="none"
                        stroke="#000000"
                        strokeWidth={2.2}
                        markerEnd="url(#clk-arrow)"
                      />
                    );
                  })}
                </>
              )}

              {/* XTAL Bypass -> CPU MUX (starts at tap point, ZERO overlap with XTAL trunk) */}
              <path
                d={bypassPath}
                fill="none"
                stroke="#64748B"
                strokeWidth={1.8}
                strokeDasharray="6 4"
                strokeLinejoin="round"
                markerEnd="url(#clk-arrow-muted)"
              />

              {/* Primary PLL -> CPU MUX (0 bends — straight horizontal, NEVER overdrawn!) */}
              <path
                d={primaryPllPath}
                fill="none"
                stroke="#000000"
                strokeWidth={2.6}
                markerEnd="url(#clk-arrow)"
              />

              {/* CPU MUX -> CPU Selector -> CPU_CLK -> APB_CLK (0 bends, generous arrow runs!) */}
              <path
                d={`M ${cpuMux.x + cpuMux.w} ${cpuMuxCy} H ${cpuSel.x - 5}`}
                fill="none"
                stroke="#000000"
                strokeWidth={2.6}
                markerEnd="url(#clk-arrow)"
              />
              <path
                d={`M ${cpuSel.x + cpuSel.w} ${cpuMuxCy} H ${cpuClk.x - 5}`}
                fill="none"
                stroke="#000000"
                strokeWidth={2.6}
                markerEnd="url(#clk-arrow)"
              />
              <path
                d={`M ${cpuClk.x + cpuClk.w} ${cpuMuxCy} H ${apbClk.x - 5}`}
                fill="none"
                stroke="#000000"
                strokeWidth={2.6}
                markerEnd="url(#clk-arrow)"
              />

              {/* APB_CLK -> Right trunk -> Top Band (LEDC, UART, SPI) */}
              <path
                d={`M ${apbClk.x + apbClk.w} ${cpuMuxCy} H ${trunkApbX}`}
                fill="none"
                stroke="#000000"
                strokeWidth={2.4}
              />
              <path
                d={`M ${trunkApbX} ${apbMinY} V ${apbMaxY}`}
                fill="none"
                stroke="#000000"
                strokeWidth={2.4}
              />
              {apbOutputs.map((o) => (
                <path
                  key={`wire-apb-${o.id}`}
                  d={`M ${trunkApbX} ${o.y} H ${outX - 5}`}
                  fill="none"
                  stroke="#000000"
                  strokeWidth={2.2}
                  markerEnd="url(#clk-arrow)"
                />
              ))}

              {/* SPLL / BBPLL -> USB / I2S / LCD_CAM / P4 SPI_CLK (zero overlap with primaryPllPath!) */}
              {spllOutputs.length > 0 && (
                <>
                  {!spllIsPrimary && spllStraightRow && (
                    <path
                      d={`M ${pllRight} ${spllCy} H ${outX - 5}`}
                      fill="none"
                      stroke={COLOR_SPLL}
                      strokeWidth={2.2}
                      markerEnd="url(#clk-arrow)"
                    />
                  )}
                  {!spllIsPrimary && !spllStraightRow && (
                    <path
                      d={`M ${pllRight} ${spllCy} H ${railSpllX}`}
                      fill="none"
                      stroke={COLOR_SPLL}
                      strokeWidth={2.2}
                    />
                  )}
                  {spllBranchRows.length > 0 && (
                    <>
                      <path
                        d={`M ${railSpllX} ${spllCy} V ${Math.max(...spllBranchRows.map((o) => o.y))}`}
                        fill="none"
                        stroke="#f8fdff"
                        strokeWidth={5.5}
                      />
                      <path
                        d={`M ${railSpllX} ${spllCy} V ${Math.max(...spllBranchRows.map((o) => o.y))}`}
                        fill="none"
                        stroke={COLOR_SPLL}
                        strokeWidth={2.2}
                        strokeLinejoin="round"
                      />
                      {spllBranchRows.map((o) => (
                        <path
                          key={`wire-spll-${o.id}`}
                          d={`M ${railSpllX} ${o.y} H ${outX - 5}`}
                          fill="none"
                          stroke={COLOR_SPLL}
                          strokeWidth={2.2}
                          markerEnd="url(#clk-arrow)"
                        />
                      ))}
                    </>
                  )}
                </>
              )}

              {/* SPLL / BBPLL -> MSPI Flash (dedicated pink vertical rail, ZERO horizontal overlap!) */}
              {mspiOutputs.length > 0 && (
                <>
                  {!spllHasLineAtMspi && (
                    <path
                      d={`M ${pllRight} ${spllCy} H ${railMspiX}`}
                      fill="none"
                      stroke={COLOR_MSPI}
                      strokeWidth={2.2}
                    />
                  )}
                  <path
                    d={`M ${railMspiX} ${spllCy} V ${Math.max(...mspiOutputs.map((o) => o.y))}`}
                    fill="none"
                    stroke="#f8fdff"
                    strokeWidth={5.5}
                  />
                  <path
                    d={`M ${railMspiX} ${spllCy} V ${Math.max(...mspiOutputs.map((o) => o.y))}`}
                    fill="none"
                    stroke={COLOR_MSPI}
                    strokeWidth={2.2}
                    strokeLinejoin="round"
                  />
                  {mspiOutputs.map((o) => (
                    <path
                      key={`wire-mspi-${o.id}`}
                      d={`M ${railMspiX} ${o.y} H ${outX - 5}`}
                      fill="none"
                      stroke={COLOR_MSPI}
                      strokeWidth={2.2}
                      markerEnd="url(#clk-arrow-pink)"
                    />
                  ))}
                </>
              )}

              {/* MPLL -> Media / PSRAM / EMAC (dedicated purple rail, ZERO double-drawn segments!) */}
              {mpllBlock && mpllOutputs.length > 0 && (
                <>
                  {mpllStraightRow ? (
                    <path
                      d={`M ${pllRight} ${mpllCy} H ${outX - 5}`}
                      fill="none"
                      stroke={COLOR_MPLL}
                      strokeWidth={2.2}
                      markerEnd="url(#clk-arrow-purple)"
                    />
                  ) : (
                    <path
                      d={`M ${pllRight} ${mpllCy} H ${railMpllX}`}
                      fill="none"
                      stroke={COLOR_MPLL}
                      strokeWidth={2.2}
                    />
                  )}
                  {mpllBranchRows.length > 0 && (
                    <>
                      <path
                        d={`M ${railMpllX} ${mpllCy} V ${Math.max(...mpllBranchRows.map((o) => o.y))}`}
                        fill="none"
                        stroke="#f8fdff"
                        strokeWidth={5.5}
                      />
                      <path
                        d={`M ${railMpllX} ${mpllCy} V ${Math.max(...mpllBranchRows.map((o) => o.y))}`}
                        fill="none"
                        stroke={COLOR_MPLL}
                        strokeWidth={2.2}
                        strokeLinejoin="round"
                      />
                      {mpllBranchRows.map((o) => (
                        <path
                          key={`wire-mpll-${o.id}`}
                          d={`M ${railMpllX} ${o.y} H ${outX - 5}`}
                          fill="none"
                          stroke={COLOR_MPLL}
                          strokeWidth={2.2}
                          markerEnd="url(#clk-arrow-purple)"
                        />
                      ))}
                    </>
                  )}
                </>
              )}

              {/* APLL -> I2S / Classic EMAC (dedicated amber rail, ZERO double-drawn segments!) */}
              {apllBlock && apllOutputs.length > 0 && (
                <>
                  {apllStraightRow ? (
                    <path
                      d={`M ${pllRight} ${apllCy} H ${outX - 5}`}
                      fill="none"
                      stroke={COLOR_APLL}
                      strokeWidth={2.2}
                      markerEnd="url(#clk-arrow-amber)"
                    />
                  ) : (
                    <path
                      d={`M ${pllRight} ${apllCy} H ${railApllX}`}
                      fill="none"
                      stroke={COLOR_APLL}
                      strokeWidth={2.2}
                    />
                  )}
                  {apllBranchRows.length > 0 && (
                    <>
                      <path
                        d={`M ${railApllX} ${apllCy} V ${Math.max(...apllBranchRows.map((o) => o.y))}`}
                        fill="none"
                        stroke="#f8fdff"
                        strokeWidth={5.5}
                      />
                      <path
                        d={`M ${railApllX} ${apllCy} V ${Math.max(...apllBranchRows.map((o) => o.y))}`}
                        fill="none"
                        stroke={COLOR_APLL}
                        strokeWidth={2.2}
                        strokeLinejoin="round"
                      />
                      {apllBranchRows.map((o) => (
                        <path
                          key={`wire-apll-${o.id}`}
                          d={`M ${railApllX} ${o.y} H ${outX - 5}`}
                          fill="none"
                          stroke={COLOR_APLL}
                          strokeWidth={2.2}
                          markerEnd="url(#clk-arrow-amber)"
                        />
                      ))}
                    </>
                  )}
                </>
              )}

              {/* XTAL/div -> RTC_FAST / LP_FAST MUX (starts cleanly at tapRtcX, ZERO overlap with trunk!) */}
              <path
                d={`M ${tapRtcX} ${xtalOutY} V ${model.rtcFastY - 14} H ${rtcFastMux.x - 5}`}
                fill="none"
                stroke={isRcFast ? '#64748B' : '#000000'}
                strokeWidth={isRcFast ? 1.7 : 2.4}
                strokeDasharray={isRcFast ? '6 4' : undefined}
                strokeLinejoin="round"
                markerEnd={isRcFast ? 'url(#clk-arrow-muted)' : 'url(#clk-arrow)'}
              />

              {/* RC_FAST -> RTC_FAST / LP_FAST MUX (bottom input, 0 bends!) */}
              <path
                d={`M ${rcFastBox.x + rcFastBox.w} ${model.rtcFastY + 14} H ${rtcFastMux.x - 5}`}
                fill="none"
                stroke={isRcFast ? '#000000' : '#64748B'}
                strokeWidth={isRcFast ? 2.4 : 1.7}
                strokeDasharray={isRcFast ? undefined : '6 4'}
                markerEnd={isRcFast ? 'url(#clk-arrow)' : 'url(#clk-arrow-muted)'}
              />

              {/* RTC_FAST MUX -> output (0 bends!) */}
              <path
                d={`M ${rtcFastMux.x + rtcFastMux.w} ${model.rtcFastY} H ${outX - 5}`}
                fill="none"
                stroke="#000000"
                strokeWidth={2.4}
                markerEnd="url(#clk-arrow)"
              />

              {/* XTAL_32K -> RTC_SLOW / LP_SLOW MUX (top input, 2 bends H -> V -> H) */}
              <path
                d={`M ${xtal32kBox.x + xtal32kBox.w} ${xtal32kBox.y + xtal32kBox.h / 2} H ${rtcSlowTurnX} V ${model.rtcSlowY - 14} H ${rtcSlowMux.x - 5}`}
                fill="none"
                stroke={isXtalSlow ? '#000000' : '#64748B'}
                strokeWidth={isXtalSlow ? 2.4 : 1.7}
                strokeDasharray={isXtalSlow ? undefined : '6 4'}
                strokeLinejoin="round"
                markerEnd={isXtalSlow ? 'url(#clk-arrow)' : 'url(#clk-arrow-muted)'}
              />

              {/* RC_SLOW -> RTC_SLOW / LP_SLOW MUX (bottom input, 2 bends H -> V -> H) */}
              <path
                d={`M ${rcSlowBox.x + rcSlowBox.w} ${rcSlowBox.y + rcSlowBox.h / 2} H ${rtcSlowTurnX} V ${model.rtcSlowY + 14} H ${rtcSlowMux.x - 5}`}
                fill="none"
                stroke={!isXtalSlow ? '#000000' : '#64748B'}
                strokeWidth={!isXtalSlow ? 2.4 : 1.7}
                strokeDasharray={!isXtalSlow ? undefined : '6 4'}
                strokeLinejoin="round"
                markerEnd={!isXtalSlow ? 'url(#clk-arrow)' : 'url(#clk-arrow-muted)'}
              />

              {/* RTC_SLOW MUX -> output (0 bends!) */}
              <path
                d={`M ${rtcSlowMux.x + rtcSlowMux.w} ${model.rtcSlowY} H ${outX - 5}`}
                fill="none"
                stroke="#000000"
                strokeWidth={2.4}
                markerEnd="url(#clk-arrow)"
              />

              {/* Junction dots at true electrical branch points */}
              <JunctionDot cx={tapRtcX} cy={xtalOutY} />
              {!isCorridor && <JunctionDot cx={tapXtalBypassX} cy={xtalOutY} />}
              {isCorridor && (
                <>
                  <JunctionDot cx={tapPllX} cy={xtalOutY} />
                  {model.plls
                    .filter((p) => {
                      const py = p.y + p.h / 2;
                      return py > minPllY + 1 && py < maxPllY - 1;
                    })
                    .map((p) => (
                      <JunctionDot key={`dot-xtal-${p.id}`} cx={tapPllX} cy={p.y + p.h / 2} />
                    ))}
                </>
              )}
              {spllBranchRows.length > 0 && (spllIsPrimary || spllStraightRow) && (
                <JunctionDot cx={railSpllX} cy={spllCy} color={COLOR_SPLL} />
              )}
              {mspiOutputs.length > 0 && spllHasLineAtMspi && (
                <JunctionDot cx={railMspiX} cy={spllCy} color={COLOR_MSPI} />
              )}
              {mpllBlock && mpllStraightRow && mpllBranchRows.length > 0 && (
                <JunctionDot cx={railMpllX} cy={mpllCy} color={COLOR_MPLL} />
              )}
              {apllBlock && apllStraightRow && apllBranchRows.length > 0 && (
                <JunctionDot cx={railApllX} cy={apllCy} color={COLOR_APLL} />
              )}
              <JunctionDot cx={trunkApbX} cy={cpuMuxCy} />
              {apbOutputs.slice(0, -1).map((o) => (
                <JunctionDot key={`dot-apb-${o.id}`} cx={trunkApbX} cy={o.y} />
              ))}
              {spllBranchRows.slice(0, -1).map((o) => (
                <JunctionDot key={`dot-spll-${o.id}`} cx={railSpllX} cy={o.y} />
              ))}
              {mpllBranchRows.slice(0, -1).map((o) => (
                <JunctionDot key={`dot-mpll-${o.id}`} cx={railMpllX} cy={o.y} color={COLOR_MPLL} />
              ))}
              {apllBranchRows.slice(0, -1).map((o) => (
                <JunctionDot key={`dot-apll-${o.id}`} cx={railApllX} cy={o.y} color={COLOR_APLL} />
              ))}

              {/* Bypass path label */}
              <text
                x={bypassLabelX}
                y={bypassLabelY}
                textAnchor="middle"
                fontSize={9}
                fontWeight={700}
                fill="#475569"
                fontFamily="JetBrains Mono, ui-monospace, monospace"
              >
                {`XTAL Bypass (${cfg.xtalMhz} MHz)`}
              </text>

              {/* ---------------- ON-WIRE PRESCALERS (ample arrow clearance on both sides) ---------------- */}
              <PrescalerBadge cx={641} cy={cpuMuxCy} text={model.cpuPllDivText} />
              <PrescalerBadge cx={1099} cy={cpuMuxCy} text={model.apbDivText} />
              <PrescalerBadge
                cx={641}
                cy={model.rtcFastY - 14}
                text={`/${model.xtalDividerForRtc}`}
                active={!isRcFast}
              />
              {model.outputs
                .filter((o) => o.dividerText)
                .map((o) => (
                  <PrescalerBadge
                    key={`div-${o.id}`}
                    cx={1236}
                    cy={o.y}
                    text={o.dividerText!}
                    accentColor={o.sourceGroup === 'mspi' ? '#FCE7F3' : o.sourceGroup === 'mpll' ? '#F3E8FF' : '#FFFFFF'}
                  />
                ))}

              {/* ---------------- SCHEMATIC BLOCKS ---------------- */}

              {/* Oscillators */}
              <SchematicBox
                x={xtalBox.x}
                y={xtalBox.y}
                w={xtalBox.w}
                h={xtalBox.h}
                fill="#BAE6FD"
                title={chip.xtalOptionsMhz.length > 1 ? '' : 'XTAL OSC'}
                value={chip.xtalOptionsMhz.length === 1 ? `${cfg.xtalMhz} MHz` : undefined}
                subtitle={chip.xtalOptionsMhz.length === 1 ? 'External Crystal' : undefined}
              />
              {chip.xtalOptionsMhz.length > 1 && (
                <>
                  <text
                    x={xtalBox.x + xtalBox.w / 2}
                    y={xtalBox.y + 13}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#000000"
                    fontSize={10}
                    fontWeight={800}
                    fontFamily="Outfit, system-ui, sans-serif"
                  >
                    XTAL OSC
                  </text>
                  <text
                    x={xtalBox.x + xtalBox.w / 2}
                    y={xtalBox.y + xtalBox.h - 11}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="rgba(0,0,0,0.68)"
                    fontSize={8.5}
                    fontWeight={700}
                    fontFamily="JetBrains Mono, ui-monospace, monospace"
                  >
                    External Crystal
                  </text>
                </>
              )}

              <SchematicBox
                x={rcFastBox.x}
                y={rcFastBox.y}
                w={rcFastBox.w}
                h={rcFastBox.h}
                fill="#BAE6FD"
                title="RC_FAST"
                value={`~${chip.rcFastMhz} MHz`}
                active={isRcFast}
                onClick={() => update({ rtcFastSrc: model.rcFastKey })}
                clickableHint={`Use internal ~${chip.rcFastMhz} MHz RC oscillator for ${model.rtcFastLabel}`}
              />
              <SchematicBox
                x={xtal32kBox.x}
                y={xtal32kBox.y}
                w={xtal32kBox.w}
                h={xtal32kBox.h}
                fill="#BAE6FD"
                title="XTAL_32K · 32.768 kHz"
                active={isXtalSlow}
                onClick={() => update({ rtcSlowSrc: 'XTAL_32K' })}
                clickableHint="Use external 32.768 kHz crystal for RTC/LP slow clock"
              />
              <SchematicBox
                x={rcSlowBox.x}
                y={rcSlowBox.y}
                w={rcSlowBox.w}
                h={rcSlowBox.h}
                fill="#BAE6FD"
                title={`RC_SLOW · ~${chip.rcSlowKhz} kHz`}
                active={!isXtalSlow}
                onClick={() => update({ rtcSlowSrc: model.rcSlowKey })}
                clickableHint={`Use internal ~${chip.rcSlowKhz} kHz RC oscillator for ${model.rtcSlowLabel}`}
              />

              {/* PLL Blocks */}
              {model.plls.map((pll) => (
                <SchematicBox
                  key={pll.id}
                  x={pllX}
                  y={pll.y}
                  w={pllW}
                  h={pll.h}
                  fill={pll.fill}
                  title={pll.label}
                  value={pll.freqText}
                  subtitle={pll.subText}
                />
              ))}

              {/* Trapezoid MUXes */}
              <MuxTrapezoid
                x={cpuMux.x}
                y={cpuMux.y}
                w={cpuMux.w}
                h={cpuMux.h}
                label="CPU MUX"
                ticks={cpuMuxTicks}
              />
              <MuxTrapezoid
                x={rtcFastMux.x}
                y={rtcFastMux.y}
                w={rtcFastMux.w}
                h={rtcFastMux.h}
                label={model.rtcFastLabel}
              />
              <MuxTrapezoid
                x={rtcSlowMux.x}
                y={rtcSlowMux.y}
                w={rtcSlowMux.w}
                h={rtcSlowMux.h}
                label={model.rtcSlowLabel}
              />

              {/* Highlighted CPU Clock Selector container */}
              <SchematicBox
                x={cpuSel.x}
                y={cpuSel.y}
                w={cpuSel.w}
                h={cpuSel.h}
                fill="#FFD600"
              />
              <text
                x={cpuSel.x + cpuSel.w / 2}
                y={cpuSel.y + 18}
                textAnchor="middle"
                dominantBaseline="central"
                fill="#000000"
                fontSize={10.5}
                fontWeight={800}
                fontFamily="Outfit, system-ui, sans-serif"
              >
                CPU CLOCK SELECTOR
              </text>
              <text
                x={cpuSel.x + cpuSel.w / 2}
                y={cpuSel.y + cpuSel.h - 12}
                textAnchor="middle"
                dominantBaseline="central"
                fill="rgba(0,0,0,0.75)"
                fontSize={9}
                fontWeight={700}
                fontFamily="JetBrains Mono, ui-monospace, monospace"
              >
                {model.cpuSourceNote}
              </text>

              {/* CPU_CLK Output */}
              <SchematicBox
                x={cpuClk.x}
                y={cpuClk.y}
                w={cpuClk.w}
                h={cpuClk.h}
                fill="#FFFFFF"
                title="CPU_CLK"
                value={`${effectiveCpuMhz} MHz`}
                subtitle={chip.cores === 1 ? 'Core 0 Only' : 'Core 0 & Core 1'}
              />

              {/* APB_CLK Output (true hardware APB frequency) */}
              <SchematicBox
                x={apbClk.x}
                y={apbClk.y}
                w={apbClk.w}
                h={apbClk.h}
                fill="#4ADE80"
                title="APB_CLK"
                value={`${model.effectiveApbMhz} MHz`}
                subtitle="HP Bus"
              />

              {/* Peripheral & RTC/LP Output Stack */}
              {model.outputs.map((o) => {
                const isRtcFast = o.id === 'rtc_fast';
                const isRtcSlow = o.id === 'rtc_slow';
                const yTop = o.y - outH / 2;
                return (
                  <g
                    key={o.id}
                    onClick={isRtcFast ? toggleRtcFast : isRtcSlow ? toggleRtcSlow : undefined}
                    style={isRtcFast || isRtcSlow ? { cursor: 'pointer' } : undefined}
                  >
                    {(isRtcFast || isRtcSlow) && <title>Click to toggle clock source</title>}
                    <rect x={outX + 3} y={yTop + 3} width={outW} height={outH} rx={7} fill="#000000" />
                    <rect
                      x={outX}
                      y={yTop}
                      width={outW}
                      height={outH}
                      rx={7}
                      fill={o.fill}
                      stroke="#000000"
                      strokeWidth={2.2}
                    />
                    <text
                      x={outX + 11}
                      y={o.y - 7}
                      dominantBaseline="central"
                      fill="#000000"
                      fontSize={10}
                      fontWeight={800}
                      fontFamily="Outfit, system-ui, sans-serif"
                    >
                      {o.label}
                    </text>
                    <text
                      x={outX + 11}
                      y={o.y + 8}
                      dominantBaseline="central"
                      fill="rgba(0,0,0,0.68)"
                      fontSize={8.5}
                      fontWeight={700}
                      fontFamily="JetBrains Mono, ui-monospace, monospace"
                    >
                      {o.sourceNote}
                    </text>
                    <text
                      x={outX + outW - 10}
                      y={o.y}
                      textAnchor="end"
                      dominantBaseline="central"
                      fill="#000000"
                      fontSize={11.2}
                      fontWeight={800}
                      fontFamily="JetBrains Mono, ui-monospace, monospace"
                    >
                      {o.valueText}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Unclipped accessible HTML <select> overlays (inline padding/border overrides .nb-select CSS!) */}
            {chip.xtalOptionsMhz.length > 1 && (
              <select
                aria-label="XTAL oscillator frequency"
                value={cfg.xtalMhz}
                onChange={(e) => update({ xtalMhz: Number(e.target.value) })}
                className="nb-select absolute text-center font-mono font-bold bg-white"
                style={{
                  left: pct(xtalBox.x + 11, W),
                  top: pct(xtalBox.y + 25, H),
                  width: pct(xtalBox.w - 22, W),
                  height: pct(32, H),
                  padding: '0 4px',
                  borderWidth: '1.8px',
                  borderRadius: '6px',
                  fontSize: '10.5px',
                  lineHeight: 1.1,
                }}
              >
                {chip.xtalOptionsMhz.map((x) => (
                  <option key={x} value={x}>
                    {x} MHz
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="CPU clock frequency"
              value={effectiveCpuMhz}
              onChange={(e) => {
                const nextCpu = Number(e.target.value);
                update({
                  cpuFreqMhz: nextCpu,
                  apbFreqMhz: computeRealApbMhz(chip.id, nextCpu),
                });
              }}
              className="nb-select absolute text-center font-mono font-extrabold bg-white text-[11.5px]"
              style={{
                left: pct(cpuSel.x + 14, W),
                top: pct(cpuSel.y + 32, H),
                width: pct(cpuSel.w - 28, W),
                height: pct(34, H),
                padding: '0 6px',
                borderWidth: '1.8px',
                borderRadius: '6px',
                lineHeight: 1.1,
              }}
            >
              {chip.cpuFreqOptions.map((f) => {
                const blockedByRev = p4RevLessV3 && f >= 400;
                return (
                  <option key={f} value={f} disabled={blockedByRev}>
                    {f} MHz{blockedByRev ? ' (v3.1+ only)' : f === chip.maxCpuFreqMhz ? ' (Max)' : ''}
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {/* Schematic Legend */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-bold text-slate-700 px-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-5 h-0.5 bg-black" /> Active / SPLL
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-5 h-0.5 bg-[#BE185D]" /> MSPI Flash
          </span>
          {model.hasMpll && (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-5 h-0.5 bg-[#7E22CE]" /> MPLL Media/EMAC
            </span>
          )}
          {model.hasApll && (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-5 h-0.5 bg-[#B45309]" /> APLL Audio
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-5 h-0 border-t-2 border-dashed border-slate-500" /> Inactive Option
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-sm border border-black bg-[#BAE6FD]" /> Oscillator
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-sm border border-black bg-[#FFE066]" /> PLL / Selector
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-sm border border-black bg-[#4ADE80]" /> APB Bus
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-sm border border-black bg-[#FF6B9D]" /> MSPI / Media
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-sm border border-black bg-[#FB923C]" /> {chip.hasLpCore ? 'LP_FAST' : 'RTC_FAST'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-sm border border-black bg-[#A78BFA]" /> {chip.hasLpCore ? 'LP_SLOW' : 'RTC_SLOW'}
          </span>
        </div>

        {/* Lower Domain Prescaler & Flash Settings Panel (Synced with Schematic) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="p-3 rounded-lg border-2 border-black bg-[#FB923C]/18">
            <label className="block text-[11px] font-extrabold uppercase mb-1">
              {chip.hasLpCore ? 'LP / RTC Fast Source' : 'RTC Fast Source'}
            </label>
            <select
              value={isRcFast ? model.rcFastKey : cfg.rtcFastSrc}
              onChange={(e) => update({ rtcFastSrc: e.target.value })}
              className="nb-select w-full text-xs font-mono"
            >
              <option value={model.rcFastKey}>
                {model.rcFastKey} (Internal ~{chip.rcFastMhz} MHz)
              </option>
              <option value="XTAL_DIV">
                XTAL /{model.xtalDividerForRtc} ({cfg.xtalMhz / model.xtalDividerForRtc} MHz)
              </option>
            </select>
          </div>

          <div className="p-3 rounded-lg border-2 border-black bg-[#A78BFA]/20">
            <label className="block text-[11px] font-extrabold uppercase mb-1">
              {chip.hasLpCore ? 'LP / RTC Slow Source' : 'RTC Slow Source'}
            </label>
            <select
              value={isXtalSlow ? 'XTAL_32K' : model.rcSlowKey}
              onChange={(e) => update({ rtcSlowSrc: e.target.value })}
              className="nb-select w-full text-xs font-mono"
            >
              <option value="XTAL_32K">XTAL_32K (32.768 kHz)</option>
              <option value={model.rcSlowKey}>
                {model.rcSlowKey} (Internal ~{chip.rcSlowKhz} kHz)
              </option>
            </select>
          </div>

          <div className="p-3 rounded-lg border-2 border-black bg-[#FF6B9D]/18">
            <label className="block text-[11px] font-extrabold uppercase mb-1">SPI Flash Speed</label>
            <select
              value={cfg.flashFreqMhz}
              onChange={(e) => update({ flashFreqMhz: Number(e.target.value) })}
              className="nb-select w-full text-xs font-mono"
            >
              {chip.flashFreqOptionsMhz.map((f) => (
                <option key={f} value={f}>
                  {f} MHz
                </option>
              ))}
            </select>
          </div>

          <div className="p-3 rounded-lg border-2 border-black bg-white">
            <label className="block text-[11px] font-extrabold uppercase mb-1">Flash Mode</label>
            <select
              value={cfg.flashMode}
              onChange={(e) => update({ flashMode: e.target.value })}
              className="nb-select w-full text-xs font-mono"
            >
              <option value="dio">DIO (Dual I/O)</option>
              <option value="qio">QIO (Quad I/O)</option>
              <option value="dout">DOUT</option>
              <option value="qout">QOUT</option>
            </select>
          </div>
        </div>

        {/* Concise Hardware Architecture Footnote */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] font-mono text-slate-700 pt-1">
          <span>{model.notes[0]}</span>
          {chip.hasLpCore && chip.lpCoreDesc && (
            <span className="font-bold text-black">{chip.lpCoreDesc}</span>
          )}
        </div>
      </div>
    </div>
  );
}
