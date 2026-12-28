import { and, eq } from 'drizzle-orm';
import { db, uid } from '../db/index.ts';
import * as schema from '../db/schema.ts';
import { isValidChipTarget } from '../chipProfiles/index.ts';
import { logger } from './logger.ts';
import type { ChipTarget, KconfigCategory, PartitionType } from '../../shared/types.ts';

function parseSizeToBytes(raw: string): number | null {
  const clean = raw.trim().toUpperCase();
  if (!clean) return null;
  if (/^0X[0-9A-F]+$/.test(clean)) {
    const val = parseInt(clean, 16);
    return val > 0 ? val : null;
  }
  if (/^\d+(\.\d+)?M$/.test(clean)) {
    const val = Math.round(parseFloat(clean) * 1024 * 1024);
    return val > 0 ? val : null;
  }
  if (/^\d+(\.\d+)?K$/.test(clean)) {
    const val = Math.round(parseFloat(clean) * 1024);
    return val > 0 ? val : null;
  }
  if (/^\d+$/.test(clean)) {
    const val = parseInt(clean, 10);
    return val > 0 ? val : null;
  }
  return null;
}

function classifyKconfigKey(key: string): KconfigCategory {
  if (
    key.includes('WIFI') ||
    key.includes('BT_') ||
    key.includes('NIMBLE') ||
    key.includes('BLUEDROID') ||
    key.includes('IEEE802154') ||
    key.includes('HOSTED')
  ) {
    return 'wireless';
  }
  if (key.includes('LWIP')) return 'lwip';
  if (key.includes('PM_') || key.includes('SLEEP') || key.includes('TICKLESS')) return 'power';
  if (key.includes('COMPONENT')) return 'component';
  return 'system';
}

const KCONFIG_CHOICE_TO_PARENT: Record<string, string> = {
  CONFIG_BOOTLOADER_COMPILER_OPTIMIZATION_SIZE: 'CONFIG_BOOTLOADER_COMPILER_OPTIMIZATION',
  CONFIG_BOOTLOADER_COMPILER_OPTIMIZATION_DEBUG: 'CONFIG_BOOTLOADER_COMPILER_OPTIMIZATION',
  CONFIG_BOOTLOADER_COMPILER_OPTIMIZATION_PERF: 'CONFIG_BOOTLOADER_COMPILER_OPTIMIZATION',
};

function deleteKconfig(projectId: string, key: string) {
  db.delete(schema.kconfigOverrides)
    .where(and(eq(schema.kconfigOverrides.projectId, projectId), eq(schema.kconfigOverrides.key, key)))
    .run();
}

function upsertKconfig(projectId: string, key: string, value: string) {
  const existing = db
    .select()
    .from(schema.kconfigOverrides)
    .where(and(eq(schema.kconfigOverrides.projectId, projectId), eq(schema.kconfigOverrides.key, key)))
    .get();

  if (existing) {
    db.update(schema.kconfigOverrides).set({ value }).where(eq(schema.kconfigOverrides.id, existing.id)).run();
  } else {
    db.insert(schema.kconfigOverrides)
      .values({
        id: uid(),
        projectId,
        key,
        value,
        category: classifyKconfigKey(key),
      })
      .run();
  }
}

export function importSdkconfigText(
  projectId: string,
  content: string
): {
  importedKeys: number;
  skippedLines: number;
  warnings: string[];
  updatedTarget?: ChipTarget;
  cpuFreqMhz?: number;
} {
  const lines = content.split(/\r?\n/);
  let importedKeys = 0;
  let skippedLines = 0;
  const warnings: string[] = [];
  let updatedTarget: ChipTarget | undefined;
  let cpuFreqMhz: number | undefined;
  let flashSizeMb: number | undefined;
  let psramMode: string | undefined;

  const normalizeImportedKey = (rawKey: string): { key: string; warning?: string } => {
    if (rawKey === 'CONFIG_ESP_NOW_SUPPORT') {
      return { key: 'CONFIG_ESP_WIFI_ESPNOW', warning: `Mapped legacy ${rawKey} -> CONFIG_ESP_WIFI_ESPNOW` };
    }
    if (rawKey === 'CONFIG_ESP_WIFI_WPA3_SAE') {
      return { key: 'CONFIG_ESP_WIFI_ENABLE_WPA3_SAE', warning: `Normalized ${rawKey} -> CONFIG_ESP_WIFI_ENABLE_WPA3_SAE` };
    }
    if (rawKey === 'CONFIG_PM_PROFILING_ENABLE') {
      return { key: 'CONFIG_PM_PROFILING', warning: `Normalized ${rawKey} -> CONFIG_PM_PROFILING` };
    }
    return { key: rawKey };
  };

  let xtalMhz: number | undefined;
  let flashFreqMhz: number | undefined;
  let flashMode: 'dio' | 'qio' | 'dout' | 'qout' | undefined;
  let rtcSlowSrc: string | undefined;

  lines.forEach((rawLine, idx) => {
    const lineNum = idx + 1;
    const line = rawLine.trim();
    if (!line) return;

    // Commented unset key: # CONFIG_FOO is not set
    const unsetMatch = line.match(/^#\s*(CONFIG_[A-Z0-9_]+)\s+is not set$/);
    if (unsetMatch) {
      const { key: normalizedKey, warning } = normalizeImportedKey(unsetMatch[1]);
      if (normalizedKey in KCONFIG_CHOICE_TO_PARENT) {
        // Ignore unselected choice siblings so only the active `=y` choice populates the parent dropdown.
        deleteKconfig(projectId, normalizedKey);
        return;
      }
      if (normalizedKey === 'CONFIG_SPIRAM') {
        psramMode = 'none';
      }
      if (warning) warnings.push(`Line ${lineNum}: ${warning}`);
      upsertKconfig(projectId, normalizedKey, 'n');
      importedKeys++;
      return;
    }

    if (line.startsWith('#')) return;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) {
      skippedLines++;
      warnings.push(`Line ${lineNum}: Ignored non-assignment "${line.slice(0, 48)}"`);
      return;
    }

    const rawKey = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim();
    if (!/^CONFIG_[A-Z0-9_]+$/.test(rawKey)) {
      skippedLines++;
      warnings.push(`Line ${lineNum}: Invalid Kconfig symbol "${rawKey}"`);
      return;
    }
    const { key, warning } = normalizeImportedKey(rawKey);
    if (warning) warnings.push(`Line ${lineNum}: ${warning}`);

    if (key === 'CONFIG_IDF_TARGET') {
      const targetStr = val.replace(/^"|"$/g, '').toLowerCase();
      if (isValidChipTarget(targetStr)) {
        updatedTarget = targetStr;
      } else {
        warnings.push(`Line ${lineNum}: Unsupported CONFIG_IDF_TARGET "${targetStr}"`);
      }
      return;
    }
    if (key === 'CONFIG_XTAL_FREQ') {
      const mhz = parseInt(val, 10);
      if (!Number.isNaN(mhz) && mhz > 0) xtalMhz = mhz;
      return;
    }
    if (key === 'CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ') {
      const freq = parseInt(val, 10);
      if (!Number.isNaN(freq) && freq > 0) {
        cpuFreqMhz = freq;
      } else {
        warnings.push(`Line ${lineNum}: Invalid CPU frequency "${val}"`);
      }
      return;
    }
    if (key === 'CONFIG_ESPTOOLPY_FLASHSIZE') {
      const mb = parseInt(val.replace(/[^0-9]/g, ''), 10);
      if (!Number.isNaN(mb) && mb > 0) {
        flashSizeMb = mb;
      } else {
        warnings.push(`Line ${lineNum}: Invalid flash size "${val}"`);
      }
      return;
    }
    const flashFreqMatch = key.match(/^CONFIG_ESPTOOLPY_FLASHFREQ_(\d+)M$/);
    if (flashFreqMatch && val === 'y') {
      flashFreqMhz = parseInt(flashFreqMatch[1], 10);
      return;
    }
    const flashModeMatch = key.match(/^CONFIG_ESPTOOLPY_FLASHMODE_(DIO|QIO|DOUT|QOUT)$/);
    if (flashModeMatch && val === 'y') {
      flashMode = flashModeMatch[1].toLowerCase() as 'dio' | 'qio' | 'dout' | 'qout';
      return;
    }
    if (key === 'CONFIG_RTC_CLK_SRC_EXT_CRYS' && val === 'y') {
      rtcSlowSrc = 'XTAL_32K';
      return;
    }
    if (key === 'CONFIG_RTC_CLK_SRC_INT_RC' && val === 'y') {
      rtcSlowSrc = 'RC_SLOW_136K';
      return;
    }
    if (key === 'CONFIG_SPIRAM' && val === 'n') psramMode = 'none';
    if (key === 'CONFIG_SPIRAM_MODE_OCT' && val === 'y') psramMode = 'octal';
    if (key === 'CONFIG_SPIRAM_MODE_QUAD' && val === 'y') psramMode = 'quad';
    if (key === 'CONFIG_SPIRAM_MODE_HEX' && val === 'y') psramMode = 'hex';

    if (!val) {
      skippedLines++;
      warnings.push(`Line ${lineNum}: Skipped empty value for "${key}"`);
      return;
    }

    const choiceParent = KCONFIG_CHOICE_TO_PARENT[key];
    if (choiceParent) {
      if (val === 'y') {
        deleteKconfig(projectId, key);
        upsertKconfig(projectId, choiceParent, key);
        importedKeys++;
      } else {
        deleteKconfig(projectId, key);
      }
      return;
    }

    upsertKconfig(projectId, key, val);
    importedKeys++;
  });

  if (updatedTarget || flashSizeMb || psramMode) {
    const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (updatedTarget) updates.chipTarget = updatedTarget;
    if (flashSizeMb) updates.flashSizeMb = flashSizeMb;
    if (psramMode) updates.psramMode = psramMode;
    db.update(schema.projects).set(updates).where(eq(schema.projects.id, projectId)).run();
  }
  if (cpuFreqMhz || xtalMhz || flashFreqMhz || flashMode || rtcSlowSrc) {
    const clockUpdates: Record<string, unknown> = {};
    if (cpuFreqMhz) clockUpdates.cpuFreqMhz = cpuFreqMhz;
    if (xtalMhz) clockUpdates.xtalMhz = xtalMhz;
    if (flashFreqMhz) clockUpdates.flashFreqMhz = flashFreqMhz;
    if (flashMode) clockUpdates.flashMode = flashMode;
    if (rtcSlowSrc) clockUpdates.rtcSlowSrc = rtcSlowSrc;
    db.update(schema.clockConfigs).set(clockUpdates).where(eq(schema.clockConfigs.projectId, projectId)).run();
  }

  logger.info('kconfigSync', 'Imported sdkconfig', {
    projectId,
    importedKeys,
    skippedLines,
    warningCount: warnings.length,
    updatedTarget,
    cpuFreqMhz,
  });

  return { importedKeys, skippedLines, warnings, updatedTarget, cpuFreqMhz };
}

export function importPartitionsCsv(
  projectId: string,
  content: string
): { importedCount: number; skippedLines: number; warnings: string[] } {
  const lines = content.split(/\r?\n/);
  const parsed: Array<{
    name: string;
    type: PartitionType;
    subtype: string;
    offsetHex: string;
    sizeBytes: number;
    flags: string;
  }> = [];
  const warnings: string[] = [];
  let skippedLines = 0;
  let rollingOffset = 0x9000;

  lines.forEach((rawLine, idx) => {
    const lineNum = idx + 1;
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) return;
    const cols = line.split(',').map((c) => c.trim());
    if (cols.length < 5) {
      skippedLines++;
      warnings.push(`Line ${lineNum}: Expected >=5 CSV columns, got ${cols.length}`);
      return;
    }

    const [name, typeRaw, subtype, offsetRaw, sizeRaw, flags = ''] = cols;
    if (!name) {
      skippedLines++;
      warnings.push(`Line ${lineNum}: Partition name is empty`);
      return;
    }
    if (typeRaw !== 'app' && typeRaw !== 'data') {
      skippedLines++;
      warnings.push(`Line ${lineNum}: Invalid partition type "${typeRaw}" (expected app or data)`);
      return;
    }
    const sizeBytes = parseSizeToBytes(sizeRaw);
    if (sizeBytes === null) {
      skippedLines++;
      warnings.push(`Line ${lineNum}: Invalid size "${sizeRaw}" for partition "${name}"`);
      return;
    }

    let offsetVal: number;
    if (offsetRaw) {
      const parsedOff = /^0x[0-9a-fA-F]+$/i.test(offsetRaw)
        ? parseInt(offsetRaw, 16)
        : parseInt(offsetRaw, 10);
      if (Number.isNaN(parsedOff) || parsedOff < 0) {
        skippedLines++;
        warnings.push(`Line ${lineNum}: Invalid offset "${offsetRaw}" for partition "${name}"`);
        return;
      }
      offsetVal = parsedOff;
    } else {
      const align = typeRaw === 'app' ? 0x10000 : 0x1000;
      offsetVal = Math.ceil(rollingOffset / align) * align;
    }

    const offsetHex = `0x${offsetVal.toString(16).toUpperCase().padStart(6, '0')}`;
    rollingOffset = offsetVal + sizeBytes;
    parsed.push({ name, type: typeRaw, subtype, offsetHex, sizeBytes, flags });
  });

  if (parsed.length > 0) {
    db.delete(schema.partitions).where(eq(schema.partitions.projectId, projectId)).run();
    parsed.forEach((p, idx) => {
      db.insert(schema.partitions)
        .values({
          id: uid(),
          projectId,
          ...p,
          orderIndex: idx,
        })
        .run();
    });
  } else {
    warnings.push('No valid partitions were parsed; existing partition table was preserved.');
  }

  logger.info('kconfigSync', 'Imported partitions.csv', {
    projectId,
    importedCount: parsed.length,
    skippedLines,
    warningCount: warnings.length,
  });

  return { importedCount: parsed.length, skippedLines, warnings };
}
