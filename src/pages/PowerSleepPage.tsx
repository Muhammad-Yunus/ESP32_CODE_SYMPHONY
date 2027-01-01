import { useState } from 'react';
import { AlertTriangle, BatteryCharging, Zap } from 'lucide-react';
import type { ChipProfile, ProjectFullState, SleepConfig, SleepMode } from '../../shared/types.ts';

interface PowerSleepPageProps {
  state: ProjectFullState;
  chip: ChipProfile;
  onUpdateSleep: (cfg: Omit<SleepConfig, 'id' | 'projectId'>) => Promise<void>;
}

export function PowerSleepPage({ state, chip, onUpdateSleep }: PowerSleepPageProps) {
  const cfg = state.sleepConfig;
  const [validationMsg, setValidationMsg] = useState<string | null>(null);

  let sources: string[] = [];
  try {
    const parsed = JSON.parse(cfg.wakeupSourcesJson);
    sources = Array.isArray(parsed) ? parsed : ['timer'];
  } catch {
    sources = ['timer'];
  }

  const update = (patch: Partial<Omit<SleepConfig, 'id' | 'projectId'>>) => {
    const next: Omit<SleepConfig, 'id' | 'projectId'> = {
      mode: cfg.mode,
      wakeupSourcesJson: cfg.wakeupSourcesJson,
      batteryMah: cfg.batteryMah,
      activeCurrentMa: cfg.activeCurrentMa,
      sleepCurrentUa: cfg.sleepCurrentUa,
      activeMs: cfg.activeMs,
      sleepMs: cfg.sleepMs,
      ...patch,
    };

    if (
      !Number.isFinite(next.batteryMah) || next.batteryMah <= 0 ||
      !Number.isFinite(next.activeCurrentMa) || next.activeCurrentMa <= 0 ||
      !Number.isFinite(next.sleepCurrentUa) || next.sleepCurrentUa <= 0 ||
      !Number.isFinite(next.activeMs) || next.activeMs <= 0 ||
      !Number.isFinite(next.sleepMs) || next.sleepMs < 0 ||
      next.activeMs + next.sleepMs <= 0
    ) {
      setValidationMsg('All power parameters must be finite positive numbers (Sleep Duration may be 0).');
      return;
    }

    setValidationMsg(null);
    onUpdateSleep(next);
  };

  const toggleSource = (id: string) => {
    const next = sources.includes(id) ? sources.filter((s) => s !== id) : [...sources, id];
    update({ wakeupSourcesJson: JSON.stringify(next) });
  };

  const wakeOptions = [
    { id: 'timer', label: 'Timer (RTC)', supported: true },
    { id: 'ext0', label: 'EXT0 (Single RTC GPIO)', supported: chip.features.supportsExt0 },
    { id: 'ext1', label: 'EXT1 (Multi RTC GPIO)', supported: chip.features.supportsExt1 },
    {
      id: 'gpio_wakeup',
      label: cfg.mode === 'light' ? 'GPIO Light-Sleep Wakeup' : 'GPIO Deep-Sleep Wakeup (RISC-V)',
      supported: cfg.mode === 'light' || chip.features.supportsGpioDeepSleepWakeup,
    },
    { id: 'touch', label: 'Touch Sensor', supported: chip.features.touch },
    {
      id: 'ulp',
      label: chip.hasLpCore ? 'LP RISC-V Core' : 'ULP Co-processor',
      supported: chip.features.supportsUlp,
    },
  ];

  const sleepWarnings = state.warnings.filter((w) => w.area === 'sleep');

  return (
    <div className="space-y-4">
      <div className="nb-card p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-black pb-3">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight flex items-center gap-2">
              <BatteryCharging className="w-5 h-5" strokeWidth={2.5} />
              Power &amp; Deep Sleep Configuration
            </h2>
            <p className="text-xs text-slate-600">
              Chip-accurate ESP-IDF wake-up validation and static battery duty-cycle estimator for {chip.shortName}.
            </p>
          </div>
          <div className="nb-pill bg-[#4ADE80] px-4 py-1.5 font-mono text-xs flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5" strokeWidth={2.5} />
            EST. BATTERY LIFE: {state.estimates.batteryLifeDays.toLocaleString()} DAYS ({cfg.batteryMah}mAh)
          </div>
        </div>

        {validationMsg && (
          <div className="p-2.5 rounded-lg border-2 border-black bg-[#FF6B9D]/40 text-xs font-bold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {validationMsg}
          </div>
        )}

        {sleepWarnings.length > 0 && (
          <div className="space-y-1.5">
            {sleepWarnings.map((w) => (
              <div
                key={w.id}
                className={`p-2.5 rounded-lg border-2 border-black text-xs font-bold flex items-center gap-2 ${
                  w.severity === 'error' ? 'bg-[#FF6B9D]/35' : 'bg-[#FFE066]/45'
                }`}
              >
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {w.message}
              </div>
            ))}
          </div>
        )}

        {/* Sleep Mode & Wake-up Sources */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-3">
            <div className="text-xs font-extrabold uppercase">Sleep Domain Mode</div>
            <div className="flex gap-2">
              {(['deep', 'light'] as SleepMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => update({ mode: m, sleepCurrentUa: m === 'deep' ? 10 : 800 })}
                  className={`nb-btn flex-1 py-2.5 text-xs uppercase ${
                    cfg.mode === m ? 'bg-[#FB923C]' : 'bg-white'
                  }`}
                >
                  {m} Sleep {m === 'deep' ? '(~10 µA)' : '(~0.8 mA)'}
                </button>
              ))}
            </div>

            <div className="text-xs font-extrabold uppercase pt-2">Wake-up Sources ({chip.shortName})</div>
            <div className="space-y-2">
              {wakeOptions.map((opt) => (
                <label
                  key={opt.id}
                  className={`flex items-center justify-between p-2.5 rounded-lg border-2 border-black text-xs font-bold ${
                    opt.supported ? 'bg-white cursor-pointer' : 'bg-slate-100 opacity-55 cursor-not-allowed'
                  }`}
                >
                  <span>
                    {opt.label}{' '}
                    {!opt.supported && (
                      <span className="font-mono text-[10px]">(N/A on {chip.shortName})</span>
                    )}
                  </span>
                  <input
                    type="checkbox"
                    disabled={!opt.supported && !sources.includes(opt.id)}
                    checked={sources.includes(opt.id)}
                    onChange={() => toggleSource(opt.id)}
                    className="w-4 h-4 accent-black"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Duty-Cycle Calculator Inputs */}
          <div className="space-y-3">
            <div className="text-xs font-extrabold uppercase">Battery &amp; Timer Parameters</div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="flex items-center justify-between gap-1 text-[11px] font-bold mb-1">
                  <span>Battery Capacity (mAh)</span>
                  <span className="font-mono text-[9.5px] font-semibold text-slate-500">REF</span>
                </label>
                <input
                  type="number"
                  min={1}
                  value={cfg.batteryMah}
                  onChange={(e) => update({ batteryMah: Number(e.target.value) })}
                  className="nb-input w-full font-mono text-xs bg-[#FFE066]/40"
                />
              </div>
              <div>
                <label className="flex items-center justify-between gap-1 text-[11px] font-bold mb-1">
                  <span>Active Current (mA)</span>
                  <span className="font-mono text-[9.5px] font-semibold text-slate-500">EST</span>
                </label>
                <input
                  type="number"
                  min={0.1}
                  step={5}
                  value={cfg.activeCurrentMa}
                  onChange={(e) => update({ activeCurrentMa: Number(e.target.value) })}
                  className="nb-input w-full font-mono text-xs"
                />
              </div>
              <div>
                <label className="flex items-center justify-between gap-1 text-[11px] font-bold mb-1">
                  <span>Sleep Current (µA)</span>
                  <span className="font-mono text-[9.5px] font-semibold text-slate-500">EST</span>
                </label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={cfg.sleepCurrentUa}
                  onChange={(e) => update({ sleepCurrentUa: Number(e.target.value) })}
                  className="nb-input w-full font-mono text-xs"
                />
              </div>
              <div>
                <label className="flex items-center justify-between gap-1 text-[11px] font-bold mb-1">
                  <span>Active Duration (ms)</span>
                  <span className="font-mono text-[9.5px] font-semibold text-slate-500">EST</span>
                </label>
                <input
                  type="number"
                  min={1}
                  step={50}
                  value={cfg.activeMs}
                  onChange={(e) => update({ activeMs: Number(e.target.value) })}
                  className="nb-input w-full font-mono text-xs"
                />
              </div>
              <div className="col-span-2">
                <label className="flex items-center justify-between gap-1 text-[11px] font-bold mb-1">
                  <span>Sleep Duration (ms)</span>
                  <span className="font-mono text-[9.5px] font-bold text-emerald-700">FIRMWARE TIMER</span>
                </label>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={cfg.sleepMs}
                  onChange={(e) => update({ sleepMs: Number(e.target.value) })}
                  className="nb-input w-full font-mono text-xs"
                />
              </div>
            </div>
            <p className="text-[10.5px] text-slate-600 leading-snug">
              <strong className="font-mono">FIRMWARE TIMER</strong> sets <code className="font-mono">esp_sleep_enable_timer_wakeup()</code> when Timer is checked. <strong className="font-mono">REF / EST</strong> fields compute the static battery estimate and appear as header reference comments.
            </p>

            <div className="p-3 rounded-lg border-2 border-black bg-[#E0F7FA] flex items-center justify-between font-mono text-xs font-bold">
              <span>Average Current Draw (est.)</span>
              <span className="text-base">{state.estimates.averageCurrentMa} mA</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
