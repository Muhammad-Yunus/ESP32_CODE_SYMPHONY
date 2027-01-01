import { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { MenuconfigItem } from '../lib/menuconfigCatalog.ts';
import type { ChipProfile, KconfigCategory, ProjectFullState } from '../../shared/types.ts';

interface KconfigControlListProps {
  title: string;
  subtitle?: string;
  accent?: string;
  items: MenuconfigItem[];
  state: ProjectFullState;
  chip: ChipProfile;
  onSetKconfig: (key: string, value: string, category: KconfigCategory) => Promise<void>;
  filterQuery?: string;
}

function IntKconfigInput({
  value,
  disabled,
  min,
  max,
  onCommit,
}: {
  value: string;
  disabled: boolean;
  min?: number;
  max?: number;
  onCommit: (next: string) => void;
}) {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const handleChange = (raw: string) => {
    setDraft(raw);
    const trimmed = raw.trim();
    if (trimmed === '' || trimmed === '-') return;
    if (/^-?\d+$/.test(trimmed)) {
      onCommit(trimmed);
    }
  };

  const handleBlur = () => {
    const trimmed = draft.trim();
    if (!/^-?\d+$/.test(trimmed)) {
      setDraft(value);
      return;
    }
    const parsed = Number(trimmed);
    const clamped =
      min !== undefined && parsed < min
        ? String(min)
        : max !== undefined && parsed > max
          ? String(max)
          : String(parsed);
    setDraft(clamped);
    if (clamped !== value) {
      onCommit(clamped);
    }
  };

  return (
    <input
      type="number"
      disabled={disabled}
      min={min}
      max={max}
      value={draft}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={handleBlur}
      className="nb-input w-24 py-1.5 text-xs font-mono text-right"
    />
  );
}

/**
 * Shared visual ESP-IDF v5 Kconfig parameter list.
 * Enforces real hardware capability gating and mutual exclusion (NimBLE vs Bluedroid, ESP-Hosted SDIO).
 */
export function KconfigControlList({
  title,
  subtitle,
  accent = 'bg-[#E0F7FA]',
  items,
  state,
  chip,
  onSetKconfig,
  filterQuery = '',
}: KconfigControlListProps) {
  const overrideMap = new Map<string, string>();
  for (const k of state.kconfigOverrides) {
    overrideMap.set(k.key, k.value);
  }

  const q = filterQuery.trim().toLowerCase();
  const visibleItems = q
    ? items.filter(
        (item) =>
          item.key.toLowerCase().includes(q) ||
          item.label.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q)
      )
    : items;

  const getDefaultValue = (key: string): string => {
    switch (key) {
      case 'CONFIG_ESP_TASK_WDT_EN':
      case 'CONFIG_ESP_INT_WDT':
      case 'CONFIG_MQTT_PROTOCOL_311':
      case 'CONFIG_COMPILER_OPTIMIZATION_ASSERTIONS_ENABLE':
      case 'CONFIG_ESP_SYSTEM_PANIC_PRINT_REBOOT':
      case 'CONFIG_LOG_TIMESTAMP_SOURCE_RTOS':
      case 'CONFIG_ESP_WIFI_SOFTAP_SUPPORT':
      case 'CONFIG_ESP_WIFI_ENABLE_WPA3_SAE':
      case 'CONFIG_BT_NIMBLE_ROLE_CENTRAL':
      case 'CONFIG_BT_NIMBLE_ROLE_PERIPHERAL':
        return 'y';
      default:
        return 'n';
    }
  };

  const isKeyOn = (key: string): boolean => {
    if (key === 'CONFIG_SPIRAM') {
      return chip.supportsPsram && state.project.psramMode !== 'none';
    }
    const raw = overrideMap.get(key) ?? getDefaultValue(key);
    return raw === 'y';
  };

  const isDependencyMet = (item: MenuconfigItem): { met: boolean; reason?: string } => {
    if (
      item.key === 'CONFIG_ESP_CONSOLE_UART_BAUDRATE' &&
      chip.features.usbSerialJtag &&
      isKeyOn('CONFIG_ESP_CONSOLE_USB_SERIAL_JTAG')
    ) {
      return { met: false, reason: 'Console routed via USB-Serial-JTAG' };
    }
    if (
      (item.key === 'CONFIG_MQTT_TRANSPORT_SSL' || item.key === 'CONFIG_MQTT_TRANSPORT_WEBSOCKET') &&
      !isKeyOn('CONFIG_MQTT_PROTOCOL_311') &&
      !isKeyOn('CONFIG_MQTT_PROTOCOL_5')
    ) {
      return { met: false, reason: 'Enable MQTT v3.1.1 or MQTT v5.0 first' };
    }
    if (!item.dependsOn) return { met: true };
    if (item.dependsOn === 'CONFIG_SPIRAM') {
      return isKeyOn('CONFIG_SPIRAM')
        ? { met: true }
        : { met: false, reason: 'Enable PSRAM Mode in Project Manager first' };
    }
    if (item.dependsOn === 'CONFIG_BT_NIMBLE_ENABLED') {
      if (!isKeyOn('CONFIG_BT_ENABLED')) {
        return { met: false, reason: 'Enable CONFIG_BT_ENABLED first' };
      }
      if (!isKeyOn('CONFIG_BT_NIMBLE_ENABLED')) {
        return { met: false, reason: 'Enable CONFIG_BT_NIMBLE_ENABLED first' };
      }
      return { met: true };
    }
    if (item.dependsOn === 'CONFIG_OPENTHREAD_ENABLED') {
      if (!isKeyOn('CONFIG_IEEE802154_ENABLED')) {
        return { met: false, reason: 'Enable CONFIG_IEEE802154_ENABLED first' };
      }
      if (!isKeyOn('CONFIG_OPENTHREAD_ENABLED')) {
        return { met: false, reason: 'Enable CONFIG_OPENTHREAD_ENABLED first' };
      }
      return { met: true };
    }
    if (!isKeyOn(item.dependsOn)) {
      return { met: false, reason: `Enable ${item.dependsOn} first` };
    }
    return { met: true };
  };

  const handleChange = async (item: MenuconfigItem, nextVal: string) => {
    if (item.key === 'CONFIG_BT_ENABLED' && nextVal === 'y') {
      const hasBluedroid = overrideMap.get('CONFIG_BT_BLUEDROID_ENABLED') === 'y';
      await onSetKconfig('CONFIG_BT_ENABLED', 'y', 'wireless');
      if (!hasBluedroid) {
        await onSetKconfig('CONFIG_BT_NIMBLE_ENABLED', 'y', 'wireless');
        await onSetKconfig('CONFIG_BT_BLUEDROID_ENABLED', 'n', 'wireless');
      }
      return;
    }
    if (item.key === 'CONFIG_BT_NIMBLE_ENABLED') {
      await onSetKconfig('CONFIG_BT_BLUEDROID_ENABLED', nextVal === 'y' ? 'n' : 'y', 'wireless');
      await onSetKconfig('CONFIG_BT_NIMBLE_ENABLED', nextVal, 'wireless');
      return;
    }
    if (item.key === 'CONFIG_BT_BLUEDROID_ENABLED') {
      await onSetKconfig('CONFIG_BT_NIMBLE_ENABLED', nextVal === 'y' ? 'n' : 'y', 'wireless');
      await onSetKconfig('CONFIG_BT_BLUEDROID_ENABLED', nextVal, 'wireless');
      return;
    }
    if (item.key === 'CONFIG_COMPILER_OPTIMIZATION_PERF' && nextVal === 'y') {
      await onSetKconfig('CONFIG_COMPILER_OPTIMIZATION_SIZE', 'n', 'system');
      await onSetKconfig('CONFIG_COMPILER_OPTIMIZATION_PERF', 'y', 'system');
      return;
    }
    if (item.key === 'CONFIG_COMPILER_OPTIMIZATION_SIZE' && nextVal === 'y') {
      await onSetKconfig('CONFIG_COMPILER_OPTIMIZATION_PERF', 'n', 'system');
      await onSetKconfig('CONFIG_COMPILER_OPTIMIZATION_SIZE', 'y', 'system');
      return;
    }
    if (item.key === 'CONFIG_ESP_HOSTED_ENABLED') {
      await onSetKconfig('CONFIG_ESP_HOSTED_ENABLED', nextVal, 'wireless');
      await onSetKconfig('CONFIG_ESP_HOSTED_SDIO_HOST_INTERFACE', nextVal, 'wireless');
      return;
    }
    await onSetKconfig(item.key, nextVal, item.dbCategory);
  };

  if (visibleItems.length === 0) return null;

  const modifiedCount = visibleItems.filter(
    (item) => overrideMap.has(item.key) && overrideMap.get(item.key) !== item.defaultValue
  ).length;

  return (
    <div className="nb-card overflow-hidden">
      <div className={`${accent} px-4 py-2.5 border-b-2 border-black flex flex-wrap items-center justify-between gap-2`}>
        <div>
          <h3 className="text-sm font-extrabold uppercase tracking-tight">{title}</h3>
          {subtitle && <p className="text-[11px] font-medium text-black/80">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-1.5">
          {modifiedCount > 0 && (
            <span className="font-mono text-[10px] font-bold bg-[#FFE066] px-2 py-0.5 rounded border border-black flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> {modifiedCount} modified
            </span>
          )}
          <span className="font-mono text-[10.5px] font-extrabold bg-white px-2 py-0.5 rounded border border-black">
            {visibleItems.length} sdkconfig opts
          </span>
        </div>
      </div>

      <div className="divide-y-2 divide-black/10 bg-white">
        {visibleItems.map((item) => {
          const supported = item.requires ? item.requires(chip) : true;
          const dep = isDependencyMet(item);
          const interactive = supported && dep.met;
          const val = overrideMap.get(item.key) ?? item.defaultValue;
          const modified = overrideMap.has(item.key) && overrideMap.get(item.key) !== item.defaultValue;

          return (
            <div
              key={item.key}
              className={`p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                !interactive ? 'bg-slate-50 opacity-60' : modified ? 'bg-[#FEF9C3]/45' : 'bg-white'
              }`}
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-extrabold">{item.label}</span>
                  <code className="text-[10px] font-mono bg-slate-100 px-1.5 py-0.5 rounded border border-black/20">
                    {item.key}
                  </code>
                  {modified && (
                    <span className="text-[9.5px] font-mono font-bold bg-[#FFE066] border border-black px-1.5 rounded">
                      MODIFIED
                    </span>
                  )}
                  {item.dependsOn && (
                    <span className="text-[9.5px] font-mono text-slate-600">
                      requires {item.dependsOn}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-600 leading-snug">{item.description}</p>
                {!supported && item.requiresNote && (
                  <p className="text-[10.5px] font-mono font-bold text-red-700">
                    Unavailable on {chip.shortName}: {item.requiresNote}
                  </p>
                )}
                {supported && !dep.met && dep.reason && (
                  <p className="text-[10.5px] font-mono font-bold text-amber-800">
                    Inactive in sdkconfig: {dep.reason}
                  </p>
                )}
              </div>

              <div className="shrink-0 flex items-center gap-2">
                {item.type === 'bool' && (
                  <button
                    type="button"
                    disabled={!interactive}
                    onClick={() => handleChange(item, val === 'y' ? 'n' : 'y')}
                    className={`nb-btn px-4 py-1.5 text-[11px] font-mono w-24 disabled:cursor-not-allowed ${
                      interactive && val === 'y' ? 'bg-[#4ADE80]' : 'bg-slate-200'
                    }`}
                  >
                    {interactive && val === 'y' ? 'ON (y)' : 'OFF (n)'}
                  </button>
                )}

                {item.type === 'enum' && item.options && (
                  <select
                    disabled={!interactive}
                    value={val}
                    onChange={(e) => handleChange(item, e.target.value)}
                    className="nb-select py-1.5 text-[11px] font-mono max-w-[240px]"
                  >
                    {item.options.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                )}

                {item.type === 'int' && (
                  <div className="flex items-center gap-1.5">
                    <IntKconfigInput
                      disabled={!interactive}
                      min={item.min}
                      max={item.max}
                      value={val}
                      onCommit={(next) => handleChange(item, next)}
                    />
                    {item.unit && (
                      <span className="text-[10.5px] font-mono text-slate-600 w-10">
                        {item.unit}
                      </span>
                    )}
                  </div>
                )}

                {item.type === 'string' && (
                  <input
                    type="text"
                    disabled={!interactive}
                    value={val}
                    onChange={(e) => handleChange(item, e.target.value)}
                    className="nb-input w-44 py-1.5 text-xs font-mono"
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
