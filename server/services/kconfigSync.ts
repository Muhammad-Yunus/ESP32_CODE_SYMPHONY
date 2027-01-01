import { and, eq } from 'drizzle-orm';
import { db, uid } from '../db/index.ts';
import * as schema from '../db/schema.ts';
import { getChipProfile, isValidChipTarget } from '../chipProfiles/index.ts';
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

const BOOTLOADER_LOG_CHOICE_VALUES: Record<string, string> = {
  CONFIG_BOOTLOADER_LOG_LEVEL_NONE: '0',
  CONFIG_BOOTLOADER_LOG_LEVEL_ERROR: '1',
  CONFIG_BOOTLOADER_LOG_LEVEL_WARN: '2',
  CONFIG_BOOTLOADER_LOG_LEVEL_INFO: '3',
  CONFIG_BOOTLOADER_LOG_LEVEL_DEBUG: '4',
  CONFIG_BOOTLOADER_LOG_LEVEL_VERBOSE: '5',
};

const LOG_DEFAULT_LEVEL_CHOICES: Record<string, string> = {
  CONFIG_LOG_DEFAULT_LEVEL_NONE: '0',
  CONFIG_LOG_DEFAULT_LEVEL_ERROR: '1',
  CONFIG_LOG_DEFAULT_LEVEL_WARN: '2',
  CONFIG_LOG_DEFAULT_LEVEL_INFO: '3',
  CONFIG_LOG_DEFAULT_LEVEL_DEBUG: '4',
  CONFIG_LOG_DEFAULT_LEVEL_VERBOSE: '5',
};

const LOG_MAXIMUM_LEVEL_CHOICES: Record<string, string> = {
  CONFIG_LOG_MAXIMUM_LEVEL_NONE: '0',
  CONFIG_LOG_MAXIMUM_LEVEL_ERROR: '1',
  CONFIG_LOG_MAXIMUM_LEVEL_WARN: '2',
  CONFIG_LOG_MAXIMUM_LEVEL_INFO: '3',
  CONFIG_LOG_MAXIMUM_LEVEL_DEBUG: '4',
  CONFIG_LOG_MAXIMUM_LEVEL_VERBOSE: '5',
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
  const existingProject = db
    .select()
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId))
    .get();

  const lines = content.split(/\r?\n/);
  let importedKeys = 0;
  let skippedLines = 0;
  const warnings: string[] = [];
  let updatedTarget: ChipTarget | undefined;
  let cpuFreqMhz: number | undefined;
  let flashSizeMb: number | undefined;
  let psramMode: string | undefined;

  const hasExplicitConsoleBaud = lines.some((l) => /^\s*CONFIG_ESP_CONSOLE_UART_BAUDRATE=/.test(l));

  const normalizeImportedKey = (rawKey: string): { key: string | null; warning?: string } => {
    if (rawKey === 'CONFIG_ESP_NOW_SUPPORT') {
      return { key: 'CONFIG_ESP_WIFI_ESPNOW', warning: `Mapped legacy ${rawKey} -> CONFIG_ESP_WIFI_ESPNOW` };
    }
    if (rawKey === 'CONFIG_ESP_WIFI_WPA3_SAE') {
      return { key: 'CONFIG_ESP_WIFI_ENABLE_WPA3_SAE', warning: `Normalized ${rawKey} -> CONFIG_ESP_WIFI_ENABLE_WPA3_SAE` };
    }
    if (rawKey === 'CONFIG_PM_PROFILING_ENABLE') {
      return { key: 'CONFIG_PM_PROFILING', warning: `Normalized ${rawKey} -> CONFIG_PM_PROFILING` };
    }
    if (rawKey === 'CONFIG_ESP_HOSTED_SDIO_SUPPORT') {
      return {
        key: 'CONFIG_ESP_HOSTED_SDIO_HOST_INTERFACE',
        warning: `Normalized ${rawKey} -> CONFIG_ESP_HOSTED_SDIO_HOST_INTERFACE`,
      };
    }
    if (rawKey === 'CONFIG_ESPTOOLPY_MONITOR_BAUD') {
      if (hasExplicitConsoleBaud) {
        return {
          key: null,
          warning: `Ignored deprecated ${rawKey} because CONFIG_ESP_CONSOLE_UART_BAUDRATE is already present`,
        };
      }
      return {
        key: 'CONFIG_ESP_CONSOLE_UART_BAUDRATE',
        warning: `Normalized deprecated ${rawKey} -> CONFIG_ESP_CONSOLE_UART_BAUDRATE`,
      };
    }
    return { key: rawKey };
  };

  let xtalMhz: number | undefined;
  let flashFreqMhz: number | undefined;
  let flashMode: 'dio' | 'qio' | 'dout' | 'qout' | undefined;
  let rtcSlowKind: 'ext' | 'int' | undefined;

  const toUpsert = new Map<string, string>();
  const toDelete = new Set<string>();

  const stageUpsert = (k: string, v: string) => {
    toDelete.delete(k);
    toUpsert.set(k, v);
  };
  const stageDelete = (k: string) => {
    toUpsert.delete(k);
    toDelete.add(k);
  };

  lines.forEach((rawLine, idx) => {
    const lineNum = idx + 1;
    const line = rawLine.trim();
    if (!line) return;

    // Commented unset key: # CONFIG_FOO is not set
    const unsetMatch = line.match(/^#\s*(CONFIG_[A-Z0-9_]+)\s+is not set$/);
    if (unsetMatch) {
      const { key: normalizedKey, warning } = normalizeImportedKey(unsetMatch[1]);
      if (warning) warnings.push(`Line ${lineNum}: ${warning}`);
      if (!normalizedKey) return;
      if (normalizedKey in KCONFIG_CHOICE_TO_PARENT) {
        stageDelete(normalizedKey);
        return;
      }
      // Skip inverse/derived choice siblings so UI boolean keys stay clean
      if (
        normalizedKey === 'CONFIG_ESPTOOLPY_BEFORE_NORESET' ||
        normalizedKey === 'CONFIG_ESPTOOLPY_AFTER_NORESET' ||
        normalizedKey === 'CONFIG_FREERTOS_CHECK_STACKOVERFLOW_NONE' ||
        normalizedKey === 'CONFIG_COMPILER_OPTIMIZATION_ASSERTIONS_DISABLE' ||
        normalizedKey === 'CONFIG_ESP_SYSTEM_PANIC_PRINT_HALT' ||
        normalizedKey === 'CONFIG_LOG_TIMESTAMP_SOURCE_SYSTEM' ||
        normalizedKey === 'CONFIG_ESP_CONSOLE_UART_DEFAULT' ||
        normalizedKey === 'CONFIG_ESP_CONSOLE_UART_CUSTOM' ||
        normalizedKey === 'CONFIG_ESP_CONSOLE_UART_NUM' ||
        normalizedKey === 'CONFIG_COMPILER_OPTIMIZATION_DEBUG' ||
        normalizedKey in LOG_DEFAULT_LEVEL_CHOICES ||
        normalizedKey in LOG_MAXIMUM_LEVEL_CHOICES ||
        normalizedKey in BOOTLOADER_LOG_CHOICE_VALUES ||
        normalizedKey.startsWith('CONFIG_XTAL_FREQ_') ||
        normalizedKey.startsWith('CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ_') ||
        normalizedKey.startsWith('CONFIG_ESPTOOLPY_FLASHSIZE_') ||
        normalizedKey.startsWith('CONFIG_ESPTOOLPY_FLASHFREQ_') ||
        normalizedKey.startsWith('CONFIG_ESPTOOLPY_FLASHMODE_') ||
        normalizedKey.startsWith('CONFIG_RTC_CLK_SRC_') ||
        normalizedKey.startsWith('CONFIG_SPIRAM_MODE_') ||
        normalizedKey.startsWith('CONFIG_SPIRAM_SPEED')
      ) {
        stageDelete(normalizedKey);
        return;
      }
      if (normalizedKey === 'CONFIG_SPIRAM') {
        psramMode = 'none';
      }
      stageUpsert(normalizedKey, 'n');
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
    if (!key) return;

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
    if (flashFreqMatch) {
      if (val === 'y') flashFreqMhz = parseInt(flashFreqMatch[1], 10);
      return;
    }
    const flashModeMatch = key.match(/^CONFIG_ESPTOOLPY_FLASHMODE_(DIO|QIO|DOUT|QOUT)$/);
    if (flashModeMatch) {
      if (val === 'y') flashMode = flashModeMatch[1].toLowerCase() as 'dio' | 'qio' | 'dout' | 'qout';
      return;
    }
    if (key === 'CONFIG_RTC_CLK_SRC_EXT_CRYS' && val === 'y') {
      rtcSlowKind = 'ext';
      return;
    }
    if (key === 'CONFIG_RTC_CLK_SRC_INT_RC' && val === 'y') {
      rtcSlowKind = 'int';
      return;
    }
    if (
      key.startsWith('CONFIG_XTAL_FREQ_') ||
      key.startsWith('CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ_') ||
      key.startsWith('CONFIG_ESPTOOLPY_FLASHSIZE_') ||
      key.startsWith('CONFIG_RTC_CLK_SRC_') ||
      key.startsWith('CONFIG_SPIRAM_SPEED')
    ) {
      return;
    }
    if (key === 'CONFIG_SPIRAM' && val === 'n') {
      psramMode = 'none';
      return;
    }
    if (key === 'CONFIG_SPIRAM' && val === 'y') {
      return;
    }
    if (key === 'CONFIG_SPIRAM_MODE_OCT') {
      if (val === 'y') psramMode = 'octal';
      return;
    }
    if (key === 'CONFIG_SPIRAM_MODE_QUAD') {
      if (val === 'y') psramMode = 'quad';
      return;
    }
    if (key === 'CONFIG_SPIRAM_MODE_HEX') {
      if (val === 'y') psramMode = 'hex';
      return;
    }

    // Reconcile inverse reset & stackoverflow siblings back onto UI boolean keys
    if (key === 'CONFIG_ESPTOOLPY_BEFORE_NORESET') {
      stageDelete(key);
      if (val === 'y') {
        stageUpsert('CONFIG_ESPTOOLPY_BEFORE_RESET', 'n');
        importedKeys++;
      }
      return;
    }
    if (key === 'CONFIG_ESPTOOLPY_AFTER_NORESET') {
      stageDelete(key);
      if (val === 'y') {
        stageUpsert('CONFIG_ESPTOOLPY_AFTER_RESET', 'n');
        importedKeys++;
      }
      return;
    }
    if (key === 'CONFIG_FREERTOS_CHECK_STACKOVERFLOW_NONE') {
      stageDelete(key);
      if (val === 'y') {
        stageUpsert('CONFIG_FREERTOS_CHECK_STACKOVERFLOW_CANARY', 'n');
        importedKeys++;
      }
      return;
    }
    if (key === 'CONFIG_COMPILER_OPTIMIZATION_ASSERTIONS_DISABLE') {
      stageDelete(key);
      if (val === 'y') {
        stageUpsert('CONFIG_COMPILER_OPTIMIZATION_ASSERTIONS_ENABLE', 'n');
        importedKeys++;
      }
      return;
    }
    if (key === 'CONFIG_ESP_SYSTEM_PANIC_PRINT_HALT') {
      stageDelete(key);
      if (val === 'y') {
        stageUpsert('CONFIG_ESP_SYSTEM_PANIC_PRINT_REBOOT', 'n');
        importedKeys++;
      }
      return;
    }
    if (key === 'CONFIG_LOG_TIMESTAMP_SOURCE_SYSTEM') {
      stageDelete(key);
      if (val === 'y') {
        stageUpsert('CONFIG_LOG_TIMESTAMP_SOURCE_RTOS', 'n');
        importedKeys++;
      }
      return;
    }
    if (
      key === 'CONFIG_ESP_CONSOLE_UART_DEFAULT' ||
      key === 'CONFIG_ESP_CONSOLE_UART_CUSTOM' ||
      key === 'CONFIG_ESP_CONSOLE_UART_NUM'
    ) {
      stageDelete(key);
      return;
    }

    if (!val) {
      skippedLines++;
      warnings.push(`Line ${lineNum}: Skipped empty value for "${key}"`);
      return;
    }

    const choiceParent = KCONFIG_CHOICE_TO_PARENT[key];
    if (choiceParent) {
      if (val === 'y') {
        stageDelete(key);
        stageUpsert(choiceParent, key);
        importedKeys++;
      } else {
        stageDelete(key);
      }
      return;
    }

    const bootLogLevel = BOOTLOADER_LOG_CHOICE_VALUES[key];
    if (bootLogLevel !== undefined) {
      if (val === 'y') {
        stageDelete(key);
        stageUpsert('CONFIG_BOOTLOADER_LOG_LEVEL', bootLogLevel);
        importedKeys++;
      } else {
        stageDelete(key);
      }
      return;
    }
    const logDefLevel = LOG_DEFAULT_LEVEL_CHOICES[key];
    if (logDefLevel !== undefined) {
      if (val === 'y') {
        stageDelete(key);
        stageUpsert('CONFIG_LOG_DEFAULT_LEVEL', logDefLevel);
        importedKeys++;
      } else {
        stageDelete(key);
      }
      return;
    }
    const logMaxLevel = LOG_MAXIMUM_LEVEL_CHOICES[key];
    if (logMaxLevel !== undefined) {
      if (val === 'y') {
        stageDelete(key);
        stageUpsert('CONFIG_LOG_MAXIMUM_LEVEL', logMaxLevel);
        importedKeys++;
      } else {
        stageDelete(key);
      }
      return;
    }

    // Keep compiler optimization mutually exclusive inside UI boolean keys
    if (key === 'CONFIG_COMPILER_OPTIMIZATION_PERF' && val === 'y') {
      stageUpsert('CONFIG_COMPILER_OPTIMIZATION_SIZE', 'n');
    } else if (key === 'CONFIG_COMPILER_OPTIMIZATION_SIZE' && val === 'y') {
      stageUpsert('CONFIG_COMPILER_OPTIMIZATION_PERF', 'n');
    }

    stageUpsert(key, val);
    importedKeys++;
  });

  // Validate imported hardware settings against the effective target ChipProfile
  const effectiveTarget = updatedTarget ?? (existingProject?.chipTarget as ChipTarget | undefined) ?? 'esp32s3';
  const profile = getChipProfile(effectiveTarget);

  if (cpuFreqMhz !== undefined && !profile.cpuFreqOptions.includes(cpuFreqMhz)) {
    warnings.push(
      `Skipped CPU frequency ${cpuFreqMhz}MHz (unsupported on ${profile.shortName}; valid: ${profile.cpuFreqOptions.join('/')} MHz)`
    );
    cpuFreqMhz = undefined;
  }
  if (effectiveTarget === 'esp32p4') {
    const existingRevLessV3 = db
      .select()
      .from(schema.kconfigOverrides)
      .where(
        and(
          eq(schema.kconfigOverrides.projectId, projectId),
          eq(schema.kconfigOverrides.key, 'CONFIG_ESP32P4_SELECTS_REV_LESS_V3')
        )
      )
      .get();
    const effectiveRevLessV3 = toUpsert.has('CONFIG_ESP32P4_SELECTS_REV_LESS_V3')
      ? toUpsert.get('CONFIG_ESP32P4_SELECTS_REV_LESS_V3') === 'y'
      : existingRevLessV3?.value === 'y';

    if (effectiveRevLessV3) {
      if (cpuFreqMhz !== undefined && cpuFreqMhz >= 400) {
        warnings.push(
          `Clamped ESP32-P4 CPU frequency ${cpuFreqMhz}MHz -> 360MHz because CONFIG_ESP32P4_SELECTS_REV_LESS_V3=y (400MHz triggers rtc_clk_cpu_freq_mhz_to_config(400) assert at clk.c:105 on rev v1.0/v1.3).`
        );
        cpuFreqMhz = 360;
      } else if (cpuFreqMhz === undefined) {
        const existingClock = db
          .select()
          .from(schema.clockConfigs)
          .where(eq(schema.clockConfigs.projectId, projectId))
          .get();
        if (existingClock && existingClock.cpuFreqMhz >= 400) {
          warnings.push(
            `Clamped ESP32-P4 CPU frequency ${existingClock.cpuFreqMhz}MHz -> 360MHz because CONFIG_ESP32P4_SELECTS_REV_LESS_V3=y (400MHz triggers rtc_clk_cpu_freq_mhz_to_config(400) assert at clk.c:105 on rev v1.0/v1.3).`
          );
          cpuFreqMhz = 360;
        }
      }
    }
  }
  if (xtalMhz !== undefined && !profile.xtalOptionsMhz.includes(xtalMhz)) {
    warnings.push(
      `Skipped XTAL frequency ${xtalMhz}MHz (unsupported on ${profile.shortName}; valid: ${profile.xtalOptionsMhz.join('/')} MHz)`
    );
    xtalMhz = undefined;
  }
  if (flashSizeMb !== undefined && !profile.flashSizeOptionsMb.includes(flashSizeMb)) {
    warnings.push(
      `Skipped flash size ${flashSizeMb}MB (outside ${profile.shortName} standard options: ${profile.flashSizeOptionsMb.join('/')} MB)`
    );
    flashSizeMb = undefined;
  }
  if (flashFreqMhz !== undefined && !profile.flashFreqOptionsMhz.includes(flashFreqMhz)) {
    warnings.push(
      `Skipped flash frequency ${flashFreqMhz}MHz (unsupported on ${profile.shortName}; valid: ${profile.flashFreqOptionsMhz.join('/')} MHz)`
    );
    flashFreqMhz = undefined;
  }
  if (psramMode !== undefined && !profile.psramModes.includes(psramMode as 'none' | 'quad' | 'octal' | 'hex')) {
    warnings.push(
      `Skipped PSRAM mode "${psramMode}" (unsupported on ${profile.shortName}; valid: ${profile.psramModes.join('/')})`
    );
    psramMode = undefined;
  }

  const rtcSlowSrc =
    rtcSlowKind === 'ext'
      ? 'XTAL_32K'
      : rtcSlowKind === 'int'
      ? profile.rcSlowKhz === 150
        ? 'RC_SLOW_150K'
        : 'RC_SLOW_136K'
      : undefined;

  // Apply all staged DB mutations atomically in one transaction
  db.transaction(() => {
    for (const k of toDelete) deleteKconfig(projectId, k);
    for (const [k, v] of toUpsert.entries()) upsertKconfig(projectId, k, v);

    if (updatedTarget || flashSizeMb || psramMode) {
      const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
      if (updatedTarget) updates.chipTarget = updatedTarget;
      if (flashSizeMb) updates.flashSizeMb = flashSizeMb;
      if (psramMode) updates.psramMode = psramMode;
      db.update(schema.projects).set(updates).where(eq(schema.projects.id, projectId)).run();
    }
    if (cpuFreqMhz || xtalMhz || flashFreqMhz || flashMode || rtcSlowSrc) {
      const clockUpdates: Record<string, unknown> = {};
      if (cpuFreqMhz) {
        clockUpdates.cpuFreqMhz = cpuFreqMhz;
        if (effectiveTarget === 'esp32p4') {
          clockUpdates.apbFreqMhz = cpuFreqMhz >= 400 ? 100 : 90;
        }
      }
      if (xtalMhz) clockUpdates.xtalMhz = xtalMhz;
      if (flashFreqMhz) clockUpdates.flashFreqMhz = flashFreqMhz;
      if (flashMode) clockUpdates.flashMode = flashMode;
      if (rtcSlowSrc) clockUpdates.rtcSlowSrc = rtcSlowSrc;
      db.update(schema.clockConfigs).set(clockUpdates).where(eq(schema.clockConfigs.projectId, projectId)).run();
    }
  });

  logger.info('kconfigSync', 'Imported sdkconfig', {
    projectId,
    target: effectiveTarget,
    importedKeys,
    upsertedKeys: toUpsert.size,
    deletedKeys: toDelete.size,
    skippedLines,
    warningCount: warnings.length,
    updatedTarget,
    cpuFreqMhz,
    flashSizeMb,
    psramMode,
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
  let rollingOffset = 0x11000;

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
    db.transaction(() => {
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
