import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getChipProfile } from '../chipProfiles/index.ts';
import { logger } from './logger.ts';
import type {
  GeneratedArtifact,
  ProjectFullState,
} from '../../shared/types.ts';

type MarkerStyle = 'c' | 'hash';

const MANIFEST_FILENAME = '.symphony-manifest.json';
const BACKUP_DIRNAME = '.symphony-backup';

const C_BEGIN_RE = /\/\*\s*USER CODE BEGIN\s+([A-Za-z0-9_.-]+)\s*\*\//g;
const C_END_RE = /\/\*\s*USER CODE END\s+([A-Za-z0-9_.-]+)\s*\*\//g;
const C_BLOCK_RE = /\/\*\s*USER CODE BEGIN\s+([A-Za-z0-9_.-]+)\s*\*\/([\s\S]*?)\/\*\s*USER CODE END\s+\1\s*\*\//g;

const HASH_BEGIN_RE = /^[ \t]*#[ \t]*USER CODE BEGIN[ \t]+([A-Za-z0-9_.-]+)[ \t]*$/gm;
const HASH_END_RE = /^[ \t]*#[ \t]*USER CODE END[ \t]+([A-Za-z0-9_.-]+)[ \t]*$/gm;
const HASH_BLOCK_RE = /^[ \t]*#[ \t]*USER CODE BEGIN[ \t]+([A-Za-z0-9_.-]+)[ \t]*\n([\s\S]*?)^[ \t]*#[ \t]*USER CODE END[ \t]+\1[ \t]*$/gm;

const FILE_MARKER_STYLES: Record<string, MarkerStyle> = {
  'main/main.c': 'c',
  'main/board_init.h': 'c',
  'main/board_init.c': 'c',
  'main/rtos_config.c': 'c',
  'CMakeLists.txt': 'hash',
  'main/CMakeLists.txt': 'hash',
};

function normalizeEol(content: string): string {
  return content.replace(/\r\n/g, '\n');
}

function sha256Hex(content: string | Buffer): string {
  return crypto.createHash('sha256').update(content).digest('hex');
}

function formatBackupTimestamp(): string {
  // Colon-free ISO timestamp safe for both Linux and Windows filesystems
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function extractUserCodeBlocks(existingContent: string, style: MarkerStyle = 'c'): Map<string, string> {
  const blocks = new Map<string, string>();
  const normalized = normalizeEol(existingContent);
  const re = new RegExp((style === 'c' ? C_BLOCK_RE : HASH_BLOCK_RE).source, style === 'c' ? 'g' : 'gm');
  let match: RegExpExecArray | null;
  while ((match = re.exec(normalized)) !== null) {
    const tag = match[1].trim();
    const body = style === 'hash' ? `\n${match[2]}` : match[2];
    blocks.set(tag, body);
  }
  return blocks;
}

export function findUnclosedUserBlocks(content: string, style: MarkerStyle): string[] {
  const normalized = normalizeEol(content);
  const beginRe = new RegExp((style === 'c' ? C_BEGIN_RE : HASH_BEGIN_RE).source, style === 'c' ? 'g' : 'gm');
  const endRe = new RegExp((style === 'c' ? C_END_RE : HASH_END_RE).source, style === 'c' ? 'g' : 'gm');
  const events: Array<{ pos: number; kind: 'begin' | 'end'; tag: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = beginRe.exec(normalized)) !== null) {
    events.push({ pos: m.index, kind: 'begin', tag: m[1].trim() });
  }
  while ((m = endRe.exec(normalized)) !== null) {
    events.push({ pos: m.index, kind: 'end', tag: m[1].trim() });
  }
  events.sort((a, b) => a.pos - b.pos);
  const stack: string[] = [];
  const problems: string[] = [];
  for (const ev of events) {
    if (ev.kind === 'begin') {
      if (stack.length > 0) {
        problems.push(`Nested USER CODE BEGIN ${ev.tag} inside ${stack[stack.length - 1]}`);
      }
      stack.push(ev.tag);
    } else {
      const top = stack.pop();
      if (!top) {
        problems.push(`Unmatched USER CODE END ${ev.tag}`);
      } else if (top !== ev.tag) {
        problems.push(`Mismatched USER CODE markers: BEGIN ${top} closed by END ${ev.tag}`);
      }
    }
  }
  for (const openTag of stack) {
    problems.push(`Unclosed USER CODE BEGIN ${openTag}`);
  }
  return problems;
}

function wrapUserBlock(
  tag: string,
  defaultBody: string,
  preserved: Map<string, string>,
  seenTags?: Set<string>
): string {
  seenTags?.add(tag);
  const body = preserved.has(tag) ? preserved.get(tag)! : `\n${defaultBody}\n`;
  return `/* USER CODE BEGIN ${tag} */${body}/* USER CODE END ${tag} */`;
}

function wrapHashUserBlock(
  tag: string,
  defaultBody: string,
  preserved: Map<string, string>,
  seenTags?: Set<string>
): string {
  seenTags?.add(tag);
  const raw = preserved.has(tag) ? preserved.get(tag)! : defaultBody ? `\n${defaultBody}\n` : '\n';
  const normalized = raw.startsWith('\n') ? raw : `\n${raw}`;
  const withTrailing = normalized.endsWith('\n') ? normalized : `${normalized}\n`;
  return `# USER CODE BEGIN ${tag}${withTrailing}# USER CODE END ${tag}`;
}

function isDefaultStubTaskBody(body: string): boolean {
  const collapsed = body.replace(/\s+/g, ' ').trim();
  if (!collapsed) return true;
  // Exact unmodified template emitted by ESP32 Code Symphony
  return /^ESP_LOGI\(TAG, "[A-Za-z0-9_-]+ running on core %d", xPortGetCoreID\(\)\); while \(1\) \{ vTaskDelay\(pdMS_TO_TICKS\(1000\)\); \}$/.test(
    collapsed
  );
}

function formatSizeCsv(bytes: number): string {
  if (bytes % (1024 * 1024) === 0) return `${bytes / (1024 * 1024)}M`;
  if (bytes % 1024 === 0) return `${bytes / 1024}K`;
  return `0x${bytes.toString(16).toUpperCase()}`;
}

function toAdcAttenEnum(atten: string): string {
  switch (atten) {
    case '0dB': return 'ADC_ATTEN_DB_0';
    case '2.5dB': return 'ADC_ATTEN_DB_2_5';
    case '6dB': return 'ADC_ATTEN_DB_6';
    case '11dB':
    case '12dB':
    default:
      return 'ADC_ATTEN_DB_12';
  }
}

function toAdcBitwidthEnum(bits: number): string {
  if (bits >= 9 && bits <= 13) return `ADC_BITWIDTH_${bits}`;
  return 'ADC_BITWIDTH_DEFAULT';
}

function sanitizeCIdent(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_]/g, '_');
  return /^[0-9]/.test(clean) ? `_${clean}` : clean;
}

function buildArtifactsWithMeta(
  state: ProjectFullState,
  existingFilesOrMainC?: string | Record<string, string>,
  preserveUserCode = true
): { artifacts: GeneratedArtifact[]; kconfigAdjustments: string[] } {
  const {
    project,
    pins,
    rtosTasks,
    rtosSyncObjects,
    partitions,
    clockConfig,
    dmaChannels,
    ledcTimers,
    ledcChannels,
    adcConfigs,
    sleepConfig,
    kconfigOverrides,
    managedComponents,
  } = state;
  const profile = getChipProfile(project.chipTarget);

  const existingFiles: Record<string, string> =
    typeof existingFilesOrMainC === 'string'
      ? { 'main/main.c': existingFilesOrMainC }
      : existingFilesOrMainC || {};

  const getPreserved = (relPath: string): Map<string, string> => {
    if (!preserveUserCode) return new Map<string, string>();
    const content = existingFiles[relPath];
    if (!content) return new Map<string, string>();
    const style = FILE_MARKER_STYLES[relPath] || 'c';
    return extractUserCodeBlocks(content, style);
  };

  const preservedBlocks = getPreserved('main/main.c');
  const preservedBoardH = getPreserved('main/board_init.h');
  const preservedBoardC = getPreserved('main/board_init.c');
  const preservedRtosC = getPreserved('main/rtos_config.c');
  const preservedRootCmake = getPreserved('CMakeLists.txt');
  const preservedMainCmake = getPreserved('main/CMakeLists.txt');

  // Normalize legacy/renamed Kconfig symbols to real ESP-IDF v5.x/v6.x names
  const hasExplicitConsoleBaud = kconfigOverrides.some(
    (ov) => ov.key === 'CONFIG_ESP_CONSOLE_UART_BAUDRATE'
  );
  const normalizeKcKey = (rawKey: string): { key: string | null; note?: string } => {
    if (rawKey === 'CONFIG_ESP_WIFI_WPA3_SAE') {
      return {
        key: 'CONFIG_ESP_WIFI_ENABLE_WPA3_SAE',
        note: '# Normalized CONFIG_ESP_WIFI_WPA3_SAE -> CONFIG_ESP_WIFI_ENABLE_WPA3_SAE (ESP-IDF v5)',
      };
    }
    if (rawKey === 'CONFIG_PM_PROFILING_ENABLE') {
      return {
        key: 'CONFIG_PM_PROFILING',
        note: '# Normalized CONFIG_PM_PROFILING_ENABLE -> CONFIG_PM_PROFILING (ESP-IDF v5)',
      };
    }
    if (rawKey === 'CONFIG_ESP_HOSTED_SDIO_SUPPORT') {
      return {
        key: 'CONFIG_ESP_HOSTED_SDIO_HOST_INTERFACE',
        note: '# Normalized CONFIG_ESP_HOSTED_SDIO_SUPPORT -> CONFIG_ESP_HOSTED_SDIO_HOST_INTERFACE (esp-hosted-mcu)',
      };
    }
    if (rawKey === 'CONFIG_ESPTOOLPY_MONITOR_BAUD') {
      if (hasExplicitConsoleBaud) {
        return {
          key: null,
          note: '# Ignored deprecated CONFIG_ESPTOOLPY_MONITOR_BAUD (CONFIG_ESP_CONSOLE_UART_BAUDRATE already set)',
        };
      }
      return {
        key: 'CONFIG_ESP_CONSOLE_UART_BAUDRATE',
        note: '# Normalized deprecated CONFIG_ESPTOOLPY_MONITOR_BAUD -> CONFIG_ESP_CONSOLE_UART_BAUDRATE (ESP-IDF v5+)',
      };
    }
    return { key: rawKey };
  };

  // 1. Build sdkconfig.defaults map FIRST (Single Source of Truth for CMakeLists.txt, idf_component.yml, and C code)
  const sdkMap = new Map<string, string>();
  const kconfigNotes: string[] = [];
  const noteSet = new Set<string>();
  const addNote = (n: string) => {
    if (!noteSet.has(n)) {
      noteSet.add(n);
      kconfigNotes.push(n);
    }
  };

  // Apply user Kconfig overrides first so hardware-locked UI settings cannot be contradicted by stale overrides
  let requestedEspNow = false;
  for (const ov of kconfigOverrides) {
    if (ov.key === 'CONFIG_ESP_NOW_SUPPORT' || ov.key === 'CONFIG_ESP_WIFI_ESPNOW') {
      if (ov.value === 'y') requestedEspNow = true;
      continue;
    }
    const { key, note } = normalizeKcKey(ov.key);
    if (note) addNote(note);
    if (!key) continue;
    sdkMap.set(key, ov.value);
  }

  // Authoritative hardware-locked keys from Project, Clock Tree & Chip Profile (always win over stale overrides)
  const setLocked = (key: string, val: string) => {
    const prev = sdkMap.get(key);
    if (prev !== undefined && prev !== val) {
      addNote(`# Hardware/UI setting enforced: ${key}=${val} (overrode stale ${prev})`);
    }
    sdkMap.set(key, val);
  };
  const clearPrefixed = (prefixes: string[], exclude: Set<string> = new Set()) => {
    for (const k of Array.from(sdkMap.keys())) {
      if (!exclude.has(k) && prefixes.some((p) => k.startsWith(p))) {
        sdkMap.delete(k);
      }
    }
  };

  // Preserve any explicit user PSRAM speed choice before clearing derived choice prefixes
  const explicitPsramSpeedKey = Array.from(sdkMap.keys()).find(
    (k) => k.startsWith('CONFIG_SPIRAM_SPEED_') && sdkMap.get(k) === 'y'
  );

  // Remove any stale XTAL / CPU / Flash / RTC / PSRAM choice keys before setting the active one
  clearPrefixed(
    [
      'CONFIG_XTAL_FREQ_',
      'CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ_',
      'CONFIG_ESPTOOLPY_FLASHSIZE_',
      'CONFIG_ESPTOOLPY_FLASHFREQ_',
      'CONFIG_ESPTOOLPY_FLASHMODE_',
      'CONFIG_RTC_CLK_SRC_',
      'CONFIG_SPIRAM_MODE_',
      'CONFIG_SPIRAM_SPEED_',
    ],
    new Set(['CONFIG_ESPTOOLPY_FLASHSIZE'])
  );

  // Crystal frequency:
  // - ESP32-C5 in ESP-IDF v5.5+/v6.x only defines CONFIG_XTAL_FREQ_AUTO=y (runtime detect for 40/48 MHz)
  // - Other multi-XTAL targets (Classic ESP32) emit CONFIG_XTAL_FREQ_<MHz>=y + CONFIG_XTAL_FREQ=<MHz>
  if (project.chipTarget === 'esp32c5') {
    sdkMap.delete('CONFIG_XTAL_FREQ');
    setLocked('CONFIG_XTAL_FREQ_AUTO', 'y');
    addNote('# ESP32-C5 uses runtime XTAL auto-detection (CONFIG_XTAL_FREQ_AUTO=y covers both 40 MHz and 48 MHz crystals)');
  } else {
    sdkMap.delete('CONFIG_XTAL_FREQ_AUTO');
    if (profile.xtalOptionsMhz.length > 1) {
      setLocked(`CONFIG_XTAL_FREQ_${clockConfig.xtalMhz}`, 'y');
    }
    setLocked('CONFIG_XTAL_FREQ', String(clockConfig.xtalMhz));
  }

  // CPU frequency — ESP32-P4 rev < v3.0 (v1.0/v1.3) only supports CPLL 90/180/360 MHz; 400 MHz triggers assert in esp_clk_init (clk.c:105)
  const p4RevLessV3 =
    project.chipTarget === 'esp32p4' && sdkMap.get('CONFIG_ESP32P4_SELECTS_REV_LESS_V3') === 'y';
  const effectiveCpuFreqMhz =
    p4RevLessV3 && clockConfig.cpuFreqMhz >= 400 ? 360 : clockConfig.cpuFreqMhz;
  const effectiveApbFreqMhz =
    project.chipTarget === 'esp32p4'
      ? effectiveCpuFreqMhz >= 400
        ? 100
        : 90
      : clockConfig.apbFreqMhz;
  setLocked(`CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ_${effectiveCpuFreqMhz}`, 'y');
  setLocked('CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ', String(effectiveCpuFreqMhz));
  if (p4RevLessV3 && clockConfig.cpuFreqMhz >= 400) {
    addNote(
      '# Clamped ESP32-P4 CPU frequency 400MHz -> 360MHz (APB 90MHz) because CONFIG_ESP32P4_SELECTS_REV_LESS_V3=y (prevents rtc_clk_cpu_freq_mhz_to_config(400) assert crash at clk.c:105 on rev v1.0/v1.3)'
    );
  } else if (project.chipTarget === 'esp32p4' && effectiveCpuFreqMhz >= 400) {
    setLocked('CONFIG_IDF_EXPERIMENTAL_FEATURES', 'y');
    addNote('# Enabled CONFIG_IDF_EXPERIMENTAL_FEATURES=y for ESP32-P4 400MHz clock on IDF v5.x');
  }
  if (project.chipTarget !== 'esp32p4') {
    if (sdkMap.has('CONFIG_ESP32P4_SELECTS_REV_LESS_V3')) {
      sdkMap.delete('CONFIG_ESP32P4_SELECTS_REV_LESS_V3');
      addNote(`# Omitted CONFIG_ESP32P4_SELECTS_REV_LESS_V3 (ESP32-P4 only)`);
    }
  } else if (!p4RevLessV3) {
    // Omit when targeting latest-gen v3.x so older IDF v5.3/v5.4 does not report an unknown symbol
    sdkMap.delete('CONFIG_ESP32P4_SELECTS_REV_LESS_V3');
    addNote('# ESP32-P4 silicon target: v3.1+ (latest gen). For rev v1.0/v1.3 boards, enable CONFIG_ESP32P4_SELECTS_REV_LESS_V3=y in Studio and run idf.py fullclean.');
  } else {
    addNote('# ESP32-P4 silicon target: v0.x/v1.0/v1.3 (< v3.0). For latest-gen v3.1+ boards, disable CONFIG_ESP32P4_SELECTS_REV_LESS_V3 in Studio and run idf.py fullclean.');
  }

  // Flash config
  const safeFlashFreq = profile.flashFreqOptionsMhz.includes(clockConfig.flashFreqMhz)
    ? clockConfig.flashFreqMhz
    : 80;
  setLocked(`CONFIG_ESPTOOLPY_FLASHSIZE_${project.flashSizeMb}MB`, 'y');
  setLocked('CONFIG_ESPTOOLPY_FLASHSIZE', `"${project.flashSizeMb}MB"`);
  setLocked(`CONFIG_ESPTOOLPY_FLASHFREQ_${safeFlashFreq}M`, 'y');
  setLocked(`CONFIG_ESPTOOLPY_FLASHMODE_${clockConfig.flashMode.toUpperCase()}`, 'y');

  // Partition table & bootloader-safe offset (prevents ESP32-P4/IDF v6.1 bootloader overflow > 0x6000)
  const bootloaderFlashOffset = project.chipTarget === 'esp32' ? 0x1000 : 0x2000;
  const partOffsets = partitions
    .map((p) => parseInt(p.offsetHex, 16))
    .filter((n) => Number.isFinite(n) && n > 0);
  const minPartOffset = partOffsets.length > 0 ? Math.min(...partOffsets) : 0x11000;
  const maxSafeTableOffset = Math.floor((minPartOffset - 0x1000) / 0x1000) * 0x1000;
  const preferredTableOffset =
    maxSafeTableOffset >= 0x10000
      ? 0x10000
      : maxSafeTableOffset >= 0xc000
      ? 0xc000
      : Math.max(0x8000, maxSafeTableOffset);
  const rawTableOffset = sdkMap.get('CONFIG_PARTITION_TABLE_OFFSET');
  let resolvedTableOffset = preferredTableOffset;
  if (rawTableOffset) {
    const parsedTableOffset = /^0x[0-9a-fA-F]+$/i.test(rawTableOffset.trim())
      ? parseInt(rawTableOffset.trim(), 16)
      : parseInt(rawTableOffset.trim(), 10);
    if (
      Number.isFinite(parsedTableOffset) &&
      parsedTableOffset >= 0x8000 &&
      parsedTableOffset % 0x1000 === 0
    ) {
      if (parsedTableOffset <= maxSafeTableOffset) {
        resolvedTableOffset = parsedTableOffset;
      } else {
        resolvedTableOffset = Math.max(0x8000, maxSafeTableOffset);
        addNote(
          `# Clamped CONFIG_PARTITION_TABLE_OFFSET to 0x${resolvedTableOffset.toString(16).toUpperCase()} so partition table does not overlap first partition at 0x${minPartOffset.toString(16).toUpperCase()}`
        );
      }
    } else {
      addNote(
        `# Ignored invalid CONFIG_PARTITION_TABLE_OFFSET="${rawTableOffset}", using 0x${resolvedTableOffset.toString(16).toUpperCase()}`
      );
    }
  }
  const tableOffsetHex = `0x${resolvedTableOffset.toString(16).toUpperCase()}`;
  setLocked('CONFIG_PARTITION_TABLE_CUSTOM', 'y');
  setLocked('CONFIG_PARTITION_TABLE_CUSTOM_FILENAME', '"partitions.csv"');
  setLocked('CONFIG_PARTITION_TABLE_FILENAME', '"partitions.csv"');
  sdkMap.set('CONFIG_PARTITION_TABLE_OFFSET', tableOffsetHex);

  // Default 2nd-stage bootloader to -Os (size optimization) unless explicitly overridden
  const hasExplicitBootOpt =
    sdkMap.has('CONFIG_BOOTLOADER_COMPILER_OPTIMIZATION') ||
    sdkMap.has('CONFIG_BOOTLOADER_COMPILER_OPTIMIZATION_SIZE') ||
    sdkMap.has('CONFIG_BOOTLOADER_COMPILER_OPTIMIZATION_DEBUG') ||
    sdkMap.has('CONFIG_BOOTLOADER_COMPILER_OPTIMIZATION_PERF');
  if (!hasExplicitBootOpt) {
    sdkMap.set('CONFIG_BOOTLOADER_COMPILER_OPTIMIZATION_SIZE', 'y');
  }

  // Guardrail for legacy unmigrated 0x9000 partition tables on ESP32-P4 (0x2000 bootloader offset)
  const bootloaderSlotBytes = resolvedTableOffset - bootloaderFlashOffset;
  if (project.chipTarget === 'esp32p4' && bootloaderSlotBytes < 0x8000) {
    addNote(
      `# WARNING: First partition at 0x${minPartOffset.toString(16).toUpperCase()} limits ESP32-P4 bootloader slot to 0x${bootloaderSlotBytes.toString(16).toUpperCase()} bytes. Move nvs to >= 0x011000 (table @ 0x10000) to prevent IDF v6.x overflow.`
    );
    const hasExplicitBootLog =
      sdkMap.has('CONFIG_BOOTLOADER_LOG_LEVEL') ||
      Array.from(sdkMap.keys()).some((k) => k.startsWith('CONFIG_BOOTLOADER_LOG_LEVEL_'));
    if (!hasExplicitBootLog) {
      sdkMap.set('CONFIG_BOOTLOADER_LOG_LEVEL_WARN', 'y');
      addNote('# Set CONFIG_BOOTLOADER_LOG_LEVEL_WARN=y to keep ESP32-P4 bootloader compact on tight 0x8000 layout');
    }
  }

  // RTC slow clock source (mutually exclusive)
  if (clockConfig.rtcSlowSrc === 'XTAL_32K') {
    setLocked('CONFIG_RTC_CLK_SRC_EXT_CRYS', 'y');
    sdkMap.set('CONFIG_RTC_CLK_SRC_INT_RC', 'n');
  } else {
    setLocked('CONFIG_RTC_CLK_SRC_INT_RC', 'y');
    sdkMap.set('CONFIG_RTC_CLK_SRC_EXT_CRYS', 'n');
  }
  addNote(
    `# RTC_FAST clock source: ${clockConfig.rtcFastSrc} (applied at runtime in studio_board_init() via soc/rtc.h)`
  );

  // FreeRTOS SMP vs Unicore & static allocation guarantee
  setLocked('CONFIG_FREERTOS_UNICORE', profile.cores === 1 ? 'y' : 'n');
  if (rtosTasks.some((t) => t.enabled && t.isStaticAlloc)) {
    setLocked('CONFIG_FREERTOS_SUPPORT_STATIC_ALLOCATION', 'y');
  }

  // PSRAM config — Classic ESP32 defaults to 40MHz (80MHz crashes some WROVER revisions/clones)
  const psramEnabled = profile.supportsPsram && project.psramMode !== 'none';
  if (psramEnabled) {
    setLocked('CONFIG_SPIRAM', 'y');
    if (project.psramMode === 'octal') {
      setLocked('CONFIG_SPIRAM_MODE_OCT', 'y');
      const speedKey =
        explicitPsramSpeedKey && ['CONFIG_SPIRAM_SPEED_40M', 'CONFIG_SPIRAM_SPEED_80M', 'CONFIG_SPIRAM_SPEED_120M'].includes(explicitPsramSpeedKey)
          ? explicitPsramSpeedKey
          : 'CONFIG_SPIRAM_SPEED_80M';
      setLocked(speedKey, 'y');
      sdkMap.delete('CONFIG_SPIRAM_SPEED');
    } else if (project.psramMode === 'hex') {
      setLocked('CONFIG_SPIRAM_MODE_HEX', 'y');
      const speedKey =
        explicitPsramSpeedKey && ['CONFIG_SPIRAM_SPEED_20M', 'CONFIG_SPIRAM_SPEED_40M', 'CONFIG_SPIRAM_SPEED_80M', 'CONFIG_SPIRAM_SPEED_100M', 'CONFIG_SPIRAM_SPEED_200M'].includes(explicitPsramSpeedKey)
          ? explicitPsramSpeedKey
          : 'CONFIG_SPIRAM_SPEED_200M';
      const speedMhz = speedKey.match(/(\d+)M$/)?.[1] || '200';
      setLocked(speedKey, 'y');
      setLocked('CONFIG_SPIRAM_SPEED', speedMhz);
    } else {
      setLocked('CONFIG_SPIRAM_MODE_QUAD', 'y');
      const defaultQuadSpeed = project.chipTarget === 'esp32' ? 'CONFIG_SPIRAM_SPEED_40M' : 'CONFIG_SPIRAM_SPEED_80M';
      const speedKey =
        explicitPsramSpeedKey && ['CONFIG_SPIRAM_SPEED_40M', 'CONFIG_SPIRAM_SPEED_80M'].includes(explicitPsramSpeedKey)
          ? explicitPsramSpeedKey
          : defaultQuadSpeed;
      setLocked(speedKey, 'y');
      sdkMap.delete('CONFIG_SPIRAM_SPEED');
      if (project.chipTarget === 'esp32' && speedKey === 'CONFIG_SPIRAM_SPEED_40M') {
        addNote('# Defaulted Classic ESP32 quad PSRAM to 40MHz for broad WROVER stability (override CONFIG_SPIRAM_SPEED_80M=y only on 80MHz-verified boards)');
      }
    }
  } else {
    setLocked('CONFIG_SPIRAM', 'n');
    sdkMap.delete('CONFIG_SPIRAM_SPEED');
    for (const k of [
      'CONFIG_SPIRAM_USE_MALLOC',
      'CONFIG_SPIRAM_MALLOC_ALWAYSINTERNAL',
      'CONFIG_SPIRAM_MALLOC_RESERVE_INTERNAL',
      'CONFIG_SPIRAM_MEMTEST',
      'CONFIG_SPIRAM_TRY_ALLOCATE_WIFI_LWIP',
      'CONFIG_MBEDTLS_EXTERNAL_MEM_ALLOC',
    ]) {
      if (sdkMap.has(k)) {
        sdkMap.delete(k);
        addNote(`# Omitted ${k} (PSRAM is disabled or unsupported on ${profile.shortName})`);
      }
    }
  }

  // Enforce chip capability gating & mutual exclusion for console output (USB-Serial-JTAG vs UART)
  sdkMap.delete('CONFIG_ESP_CONSOLE_UART_DEFAULT');
  sdkMap.delete('CONFIG_ESP_CONSOLE_UART_CUSTOM');
  sdkMap.delete('CONFIG_ESP_CONSOLE_UART_NUM');
  if (!profile.features.usbSerialJtag) {
    if (sdkMap.get('CONFIG_ESP_CONSOLE_USB_SERIAL_JTAG') === 'y') {
      addNote(`# Disabled CONFIG_ESP_CONSOLE_USB_SERIAL_JTAG (unavailable on ${profile.shortName})`);
    }
    sdkMap.delete('CONFIG_ESP_CONSOLE_USB_SERIAL_JTAG');
  } else if (sdkMap.get('CONFIG_ESP_CONSOLE_USB_SERIAL_JTAG') === 'y') {
    sdkMap.set('CONFIG_ESP_CONSOLE_UART_DEFAULT', 'n');
    sdkMap.set('CONFIG_ESP_CONSOLE_UART_CUSTOM', 'n');
    sdkMap.delete('CONFIG_ESP_CONSOLE_UART_BAUDRATE');
    addNote('# Routed console to USB-Serial-JTAG (unset UART default/baudrate)');
  }
  if (sdkMap.get('CONFIG_ESP_CONSOLE_USB_SERIAL_JTAG') !== 'y') {
    const rawBaud = (sdkMap.get('CONFIG_ESP_CONSOLE_UART_BAUDRATE') || '').trim();
    if (rawBaud && rawBaud !== '115200') {
      sdkMap.set('CONFIG_ESP_CONSOLE_UART_DEFAULT', 'n');
      sdkMap.set('CONFIG_ESP_CONSOLE_UART_CUSTOM', 'y');
      sdkMap.set('CONFIG_ESP_CONSOLE_UART_NUM', '0');
      addNote(`# Enabled CONFIG_ESP_CONSOLE_UART_CUSTOM=y so ${rawBaud} bps UART0 baudrate is applied`);
    }
  }

  // Enforce mutually exclusive GCC compiler optimization flags
  if (sdkMap.get('CONFIG_COMPILER_OPTIMIZATION_PERF') === 'y') {
    if (sdkMap.get('CONFIG_COMPILER_OPTIMIZATION_SIZE') === 'y') {
      addNote('# Resolved conflict: CONFIG_COMPILER_OPTIMIZATION_PERF=y takes precedence over _SIZE');
    }
    sdkMap.set('CONFIG_COMPILER_OPTIMIZATION_SIZE', 'n');
    sdkMap.set('CONFIG_COMPILER_OPTIMIZATION_DEBUG', 'n');
  } else if (sdkMap.get('CONFIG_COMPILER_OPTIMIZATION_SIZE') === 'y') {
    sdkMap.set('CONFIG_COMPILER_OPTIMIZATION_PERF', 'n');
    sdkMap.set('CONFIG_COMPILER_OPTIMIZATION_DEBUG', 'n');
  } else if (sdkMap.get('CONFIG_COMPILER_OPTIMIZATION_DEBUG') === 'y') {
    sdkMap.set('CONFIG_COMPILER_OPTIMIZATION_SIZE', 'n');
    sdkMap.set('CONFIG_COMPILER_OPTIMIZATION_PERF', 'n');
  }

  // Enforce esptool reset choice pairs
  if (sdkMap.get('CONFIG_ESPTOOLPY_BEFORE_RESET') === 'n') {
    sdkMap.set('CONFIG_ESPTOOLPY_BEFORE_NORESET', 'y');
  } else if (sdkMap.get('CONFIG_ESPTOOLPY_BEFORE_RESET') === 'y') {
    sdkMap.set('CONFIG_ESPTOOLPY_BEFORE_NORESET', 'n');
  }
  if (sdkMap.get('CONFIG_ESPTOOLPY_AFTER_RESET') === 'n') {
    sdkMap.set('CONFIG_ESPTOOLPY_AFTER_NORESET', 'y');
  } else if (sdkMap.get('CONFIG_ESPTOOLPY_AFTER_RESET') === 'y') {
    sdkMap.set('CONFIG_ESPTOOLPY_AFTER_NORESET', 'n');
  }

  // Enforce FreeRTOS stack overflow check choice pair
  if (sdkMap.get('CONFIG_FREERTOS_CHECK_STACKOVERFLOW_CANARY') === 'n') {
    sdkMap.set('CONFIG_FREERTOS_CHECK_STACKOVERFLOW_NONE', 'y');
  } else if (sdkMap.get('CONFIG_FREERTOS_CHECK_STACKOVERFLOW_CANARY') === 'y') {
    sdkMap.set('CONFIG_FREERTOS_CHECK_STACKOVERFLOW_NONE', 'n');
  }

  // Enforce compiler assertions choice pair
  if (sdkMap.get('CONFIG_COMPILER_OPTIMIZATION_ASSERTIONS_ENABLE') === 'n') {
    sdkMap.set('CONFIG_COMPILER_OPTIMIZATION_ASSERTIONS_DISABLE', 'y');
    addNote('# Set CONFIG_COMPILER_OPTIMIZATION_ASSERTIONS_DISABLE=y to complete Kconfig assertions choice');
  } else if (sdkMap.get('CONFIG_COMPILER_OPTIMIZATION_ASSERTIONS_ENABLE') === 'y') {
    sdkMap.set('CONFIG_COMPILER_OPTIMIZATION_ASSERTIONS_DISABLE', 'n');
  }

  // Enforce ESP system panic choice pair
  if (sdkMap.get('CONFIG_ESP_SYSTEM_PANIC_PRINT_REBOOT') === 'n') {
    sdkMap.set('CONFIG_ESP_SYSTEM_PANIC_PRINT_HALT', 'y');
    addNote('# Switched panic handler to CONFIG_ESP_SYSTEM_PANIC_PRINT_HALT=y (print backtrace & halt)');
  } else if (sdkMap.get('CONFIG_ESP_SYSTEM_PANIC_PRINT_REBOOT') === 'y') {
    sdkMap.set('CONFIG_ESP_SYSTEM_PANIC_PRINT_HALT', 'n');
  }

  // Enforce log timestamp source choice pair
  if (sdkMap.get('CONFIG_LOG_TIMESTAMP_SOURCE_RTOS') === 'n') {
    sdkMap.set('CONFIG_LOG_TIMESTAMP_SOURCE_SYSTEM', 'y');
    addNote('# Switched log timestamp to CONFIG_LOG_TIMESTAMP_SOURCE_SYSTEM=y (wall-clock system time)');
  } else if (sdkMap.get('CONFIG_LOG_TIMESTAMP_SOURCE_RTOS') === 'y') {
    sdkMap.set('CONFIG_LOG_TIMESTAMP_SOURCE_SYSTEM', 'n');
  }

  // Keep LOG_MAXIMUM_LEVEL >= LOG_DEFAULT_LEVEL when both are configured
  const rawLogDef = sdkMap.get('CONFIG_LOG_DEFAULT_LEVEL');
  const rawLogMax = sdkMap.get('CONFIG_LOG_MAXIMUM_LEVEL');
  if (rawLogDef !== undefined && /^[0-5]$/.test(rawLogDef.trim())) {
    const defNum = parseInt(rawLogDef.trim(), 10);
    const maxNum =
      rawLogMax !== undefined && /^[0-5]$/.test(rawLogMax.trim())
        ? parseInt(rawLogMax.trim(), 10)
        : 3;
    if (maxNum < defNum) {
      sdkMap.set('CONFIG_LOG_MAXIMUM_LEVEL', String(defNum));
      addNote(
        `# Raised CONFIG_LOG_MAXIMUM_LEVEL to ${defNum} to match CONFIG_LOG_DEFAULT_LEVEL=${defNum}`
      );
    }
  }

  // Enforce Wi-Fi capability & parent-child gating
  const wifiEnabled = profile.wireless.internalRadio && sdkMap.get('CONFIG_ESP_WIFI_ENABLED') === 'y';
  if (!wifiEnabled) {
    if (profile.wireless.internalRadio) {
      sdkMap.set('CONFIG_ESP_WIFI_ENABLED', 'n');
    } else {
      sdkMap.delete('CONFIG_ESP_WIFI_ENABLED');
    }
    for (const k of [
      'CONFIG_ESP_WIFI_SOFTAP_SUPPORT',
      'CONFIG_ESP_WIFI_ENABLE_WPA3_SAE',
      'CONFIG_ESP_WIFI_STATIC_RX_BUFFER_NUM',
      'CONFIG_ESP_WIFI_DYNAMIC_RX_BUFFER_NUM',
      'CONFIG_ESP_WIFI_DYNAMIC_TX_BUFFER_NUM',
      'CONFIG_ESP_WIFI_AMPDU_TX_ENABLED',
      'CONFIG_ESP_WIFI_AMPDU_RX_ENABLED',
      'CONFIG_ESP_WIFI_NVS_ENABLED',
      'CONFIG_ESP_WIFI_IRAM_OPT',
      'CONFIG_ESP_WIFI_RX_IRAM_OPT',
      'CONFIG_SPIRAM_TRY_ALLOCATE_WIFI_LWIP',
    ]) {
      sdkMap.delete(k);
    }
    if (requestedEspNow) {
      addNote('# Ignored ESP-NOW toggle (CONFIG_ESP_WIFI_ENABLED is disabled or unsupported)');
    }
  } else if (requestedEspNow) {
    addNote('# ESP-NOW is built into esp_wifi when CONFIG_ESP_WIFI_ENABLED=y (no standalone Kconfig flag in ESP-IDF v5)');
  }

  // Enforce Bluetooth capability, parent-child gating & mutual exclusion (NimBLE vs Bluedroid)
  const btEnabled = profile.wireless.internalRadio && sdkMap.get('CONFIG_BT_ENABLED') === 'y';
  if (btEnabled) {
    if (sdkMap.get('CONFIG_BT_BLUEDROID_ENABLED') === 'y') {
      sdkMap.set('CONFIG_BT_NIMBLE_ENABLED', 'n');
      for (const k of [
        'CONFIG_BT_NIMBLE_MAX_CONNECTIONS',
        'CONFIG_BT_NIMBLE_ROLE_CENTRAL',
        'CONFIG_BT_NIMBLE_ROLE_PERIPHERAL',
      ]) {
        sdkMap.delete(k);
      }
    } else {
      sdkMap.set('CONFIG_BT_NIMBLE_ENABLED', 'y');
      sdkMap.set('CONFIG_BT_BLUEDROID_ENABLED', 'n');
    }
  } else {
    if (profile.wireless.internalRadio) {
      sdkMap.set('CONFIG_BT_ENABLED', 'n');
    } else {
      sdkMap.delete('CONFIG_BT_ENABLED');
    }
    // Never emit both BT_HOST choice symbols as =n (triggers IDF v6.1 "BT_HOST has all choice symbols disabled")
    sdkMap.delete('CONFIG_BT_NIMBLE_ENABLED');
    sdkMap.delete('CONFIG_BT_BLUEDROID_ENABLED');
    for (const k of [
      'CONFIG_BT_NIMBLE_MAX_CONNECTIONS',
      'CONFIG_BT_NIMBLE_ROLE_CENTRAL',
      'CONFIG_BT_NIMBLE_ROLE_PERIPHERAL',
    ]) {
      sdkMap.delete(k);
    }
  }

  // Enforce IEEE 802.15.4 / OpenThread capability & parent-child gating
  const ieee802154Enabled = profile.wireless.ieee802154 && sdkMap.get('CONFIG_IEEE802154_ENABLED') === 'y';
  if (!profile.wireless.ieee802154) {
    // Delete on non-802.15.4 chips to avoid IDF v6.1 "not visible (disabled dependency)" notes
    sdkMap.delete('CONFIG_IEEE802154_ENABLED');
    sdkMap.delete('CONFIG_OPENTHREAD_ENABLED');
    sdkMap.delete('CONFIG_OPENTHREAD_FTD');
  } else if (!ieee802154Enabled) {
    sdkMap.set('CONFIG_IEEE802154_ENABLED', 'n');
    sdkMap.delete('CONFIG_OPENTHREAD_ENABLED');
    sdkMap.delete('CONFIG_OPENTHREAD_FTD');
  } else if (sdkMap.get('CONFIG_OPENTHREAD_ENABLED') !== 'y') {
    sdkMap.delete('CONFIG_OPENTHREAD_FTD');
  }
  const openthreadEnabled = ieee802154Enabled && sdkMap.get('CONFIG_OPENTHREAD_ENABLED') === 'y';

  // Enforce ESP-Hosted capability & parent-child gating (symbols exist only when espressif/esp_hosted is active)
  const espHostedEnabled =
    profile.wireless.espHostedSupported && sdkMap.get('CONFIG_ESP_HOSTED_ENABLED') === 'y';
  if (!espHostedEnabled) {
    sdkMap.delete('CONFIG_ESP_HOSTED_ENABLED');
    sdkMap.delete('CONFIG_ESP_HOSTED_SDIO_HOST_INTERFACE');
    sdkMap.delete('CONFIG_ESP_WIFI_REMOTE_ENABLED');
  } else if (sdkMap.get('CONFIG_ESP_WIFI_REMOTE_ENABLED') !== 'n') {
    sdkMap.set('CONFIG_ESP_WIFI_REMOTE_ENABLED', 'y');
  }

  // Enforce Power Management & Tickless Idle dependency & parent-child gating
  // Note: FREERTOS_USE_TICKLESS_IDLE depends on PM_ENABLE in ESP-IDF v5/v6 (NOT the reverse),
  // so DFS (PM_ENABLE=y) works with explicit TICKLESS_IDLE=n.
  const pmEnabled = sdkMap.get('CONFIG_PM_ENABLE') === 'y';
  if (!pmEnabled) {
    // FREERTOS_USE_TICKLESS_IDLE is hidden when PM_ENABLE=n in IDF v6.x
    sdkMap.delete('CONFIG_FREERTOS_USE_TICKLESS_IDLE');
    sdkMap.delete('CONFIG_PM_DFS_INIT_AUTO');
    sdkMap.delete('CONFIG_PM_PROFILING');
    sdkMap.delete('CONFIG_PM_POWER_DOWN_CPU_IN_LIGHT_SLEEP');
  }
  if (sdkMap.get('CONFIG_FREERTOS_USE_TICKLESS_IDLE') !== 'y') {
    sdkMap.delete('CONFIG_FREERTOS_IDLE_TIME_BEFORE_SLEEP');
  }

  // Enforce Watchdog parent-child gating when explicitly disabled
  if (sdkMap.get('CONFIG_ESP_TASK_WDT_EN') === 'n') {
    sdkMap.delete('CONFIG_ESP_TASK_WDT_TIMEOUT_S');
    sdkMap.delete('CONFIG_ESP_TASK_WDT_PANIC');
  }
  if (sdkMap.get('CONFIG_ESP_INT_WDT') === 'n') {
    sdkMap.delete('CONFIG_ESP_INT_WDT_TIMEOUT_MS');
  }

  // Enforce MQTT parent-child gating when both protocol versions are explicitly OFF
  const mqttExplicitOff =
    sdkMap.get('CONFIG_MQTT_PROTOCOL_311') === 'n' && sdkMap.get('CONFIG_MQTT_PROTOCOL_5') === 'n';
  if (mqttExplicitOff) {
    sdkMap.delete('CONFIG_MQTT_TRANSPORT_SSL');
    sdkMap.delete('CONFIG_MQTT_TRANSPORT_WEBSOCKET');
  }

  // Determine real ESP-IDF component dependencies for main/CMakeLists.txt from the reconciled sdkMap
  const hasLedc = ledcTimers.length > 0 || ledcChannels.length > 0;
  const mqttEnabled =
    sdkMap.get('CONFIG_MQTT_PROTOCOL_311') === 'y' ||
    sdkMap.get('CONFIG_MQTT_PROTOCOL_5') === 'y';
  const reqSet = new Set<string>(['nvs_flash', 'esp_hw_support']);
  if (adcConfigs.length > 0) reqSet.add('esp_adc');
  if (pmEnabled) reqSet.add('esp_pm');
  if (wifiEnabled) {
    reqSet.add('esp_wifi');
    reqSet.add('esp_event');
    reqSet.add('esp_netif');
  } else if (espHostedEnabled) {
    reqSet.add('esp_event');
    reqSet.add('esp_netif');
  }
  if (btEnabled) reqSet.add('bt');
  if (openthreadEnabled) reqSet.add('openthread');
  if (
    sdkMap.get('CONFIG_HTTPD_WS_SUPPORT') === 'y' ||
    sdkMap.has('CONFIG_HTTPD_MAX_REQ_HDR_LEN') ||
    sdkMap.has('CONFIG_HTTPD_MAX_URI_LEN')
  ) {
    reqSet.add('esp_http_server');
  }

  // Root CMakeLists.txt (range syntax ensures compatibility with CMake 3.16–4.x and IDF v5.x–v6.x)
  const rootCmakeSeen = new Set<string>();
  const rootCmake = `cmake_minimum_required(VERSION 3.16...4.0)

# Generated by ESP32 Code Symphony — Target: ${profile.displayName}
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
${wrapHashUserBlock('EXTRA_CMAKE', '# Add custom CMake options here — preserved across regenerations', preservedRootCmake, rootCmakeSeen)}
project(${sanitizeCIdent(project.name)})
`;

  // main/CMakeLists.txt (handles ESP-IDF v5.3+/v6.x modular driver split & v6.x externalized mqtt)
  const mainCmakeSeen = new Set<string>();
  const modernDriverReqs = hasLedc ? 'esp_driver_gpio esp_driver_ledc' : 'esp_driver_gpio';
  const mainCmakeLines = [
    `# Generated by ESP32 Code Symphony — compatible with ESP-IDF v5.x and v6.x`,
    `if(IDF_VERSION_MAJOR GREATER_EQUAL 6 OR (IDF_VERSION_MAJOR EQUAL 5 AND IDF_VERSION_MINOR GREATER_EQUAL 3))`,
    `    set(STUDIO_DRIVER_REQS ${modernDriverReqs})`,
    `else()`,
    `    set(STUDIO_DRIVER_REQS driver)`,
    `endif()`,
    `set(STUDIO_EXTRA_SRCS "")`,
    wrapHashUserBlock(
      'EXTRA_SRCS',
      '# Example: list(APPEND STUDIO_EXTRA_SRCS "my_sensor.c")',
      preservedMainCmake,
      mainCmakeSeen
    ),
    `set(STUDIO_EXTRA_REQS "")`,
  ];
  if (mqttEnabled) {
    mainCmakeLines.push(
      `if(IDF_VERSION_MAJOR LESS 6)`,
      `    list(APPEND STUDIO_EXTRA_REQS mqtt)`,
      `endif()`
    );
  }
  mainCmakeLines.push(
    wrapHashUserBlock(
      'EXTRA_REQUIRES',
      '# Example: list(APPEND STUDIO_EXTRA_REQS esp_http_client)',
      preservedMainCmake,
      mainCmakeSeen
    ),
    `idf_component_register(`,
    `    SRCS "main.c" "board_init.c" "rtos_config.c" \${STUDIO_EXTRA_SRCS}`,
    `    INCLUDE_DIRS "."`,
    `    REQUIRES ${Array.from(reqSet).join(' ')} \${STUDIO_DRIVER_REQS} \${STUDIO_EXTRA_REQS}`,
    `)`,
    ``
  );
  const mainCmake = mainCmakeLines.join('\n');

  // Serialize sdkconfig.defaults — verified ESP-IDF v5.x Kconfig symbols only
  const orderedLines: string[] = [
    `# Generated by ESP32 Code Symphony`,
    `# Target: ${profile.displayName} (${project.boardPreset})`,
    `# Minimum recommended ESP-IDF: ${profile.recommendedIdfMinVersion}`,
    `CONFIG_IDF_TARGET="${project.chipTarget}"`,
  ];

  const bootLogLevelChoices: Record<string, string> = {
    '0': 'CONFIG_BOOTLOADER_LOG_LEVEL_NONE',
    '1': 'CONFIG_BOOTLOADER_LOG_LEVEL_ERROR',
    '2': 'CONFIG_BOOTLOADER_LOG_LEVEL_WARN',
    '3': 'CONFIG_BOOTLOADER_LOG_LEVEL_INFO',
    '4': 'CONFIG_BOOTLOADER_LOG_LEVEL_DEBUG',
    '5': 'CONFIG_BOOTLOADER_LOG_LEVEL_VERBOSE',
  };
  const logLevelSuffixes: Record<string, string> = {
    '0': 'NONE',
    '1': 'ERROR',
    '2': 'WARN',
    '3': 'INFO',
    '4': 'DEBUG',
    '5': 'VERBOSE',
  };
  for (const [key, val] of sdkMap.entries()) {
    const trimmed = val.trim();
    if (!trimmed) continue;
    if (key === 'CONFIG_BOOTLOADER_LOG_LEVEL' && bootLogLevelChoices[trimmed]) {
      orderedLines.push(`${bootLogLevelChoices[trimmed]}=y`);
      continue;
    }
    if (key === 'CONFIG_LOG_DEFAULT_LEVEL' && logLevelSuffixes[trimmed]) {
      orderedLines.push(`CONFIG_LOG_DEFAULT_LEVEL_${logLevelSuffixes[trimmed]}=y`);
      continue;
    }
    if (key === 'CONFIG_LOG_MAXIMUM_LEVEL' && logLevelSuffixes[trimmed]) {
      orderedLines.push(`CONFIG_LOG_MAXIMUM_LEVEL_${logLevelSuffixes[trimmed]}=y`);
      continue;
    }
    if (/^CONFIG_[A-Z0-9_]+$/.test(trimmed)) {
      orderedLines.push(`${trimmed}=y`);
    } else {
      orderedLines.push(trimmed === 'n' ? `# ${key} is not set` : `${key}=${trimmed}`);
    }
  }
  const sdkLines = [...orderedLines, ...kconfigNotes];

  // partitions.csv
  const sortedParts = partitions.slice().sort((a, b) => a.orderIndex - b.orderIndex);
  const hasOtaApp = sortedParts.some((p) => p.type === 'app' && p.subtype.startsWith('ota_'));
  const hasOtaData = sortedParts.some((p) => p.type === 'data' && p.subtype === 'ota');
  const partLines = [
    `# ESP32 Code Symphony Partition Table (${project.flashSizeMb}MB Flash)`,
    ...(hasOtaApp && !hasOtaData
      ? [`# WARNING: OTA app partitions present without an otadata (data, ota) partition!`]
      : []),
    `# Name,   Type, SubType, Offset,   Size, Flags`,
    ...sortedParts.map(
      (p) =>
        `${p.name.padEnd(9)}, ${p.type.padEnd(4)}, ${p.subtype.padEnd(7)}, ${p.offsetHex.padEnd(8)}, ${formatSizeCsv(p.sizeBytes).padEnd(5)}, ${p.flags}`
    ),
  ];

  // main/idf_component.yml (omit esp_hosted/esp_wifi_remote when ESP-Hosted is disabled or unsupported)
  const omittedComps: string[] = [];
  const compNotes: string[] = [];
  const activeComponents = managedComponents.filter((c) => {
    const isHostedPkg =
      c.registryName === 'espressif/esp_hosted' || c.registryName === 'espressif/esp_wifi_remote';
    if (isHostedPkg && !espHostedEnabled) {
      omittedComps.push(c.registryName);
      return false;
    }
    return true;
  });
  const formattedCompLines = activeComponents.map((c) => {
    let ver = c.versionConstraint;
    if (c.registryName === 'espressif/led_strip' && ver === '^2.5.4') {
      ver = '^3.0.0';
      compNotes.push('## Upgraded espressif/led_strip ^2.5.4 -> ^3.0.0 for ESP-IDF v5.x/v6.x compatibility');
    } else if (c.registryName === 'espressif/cjson' && ver === '^1.7.17') {
      ver = '^1.7.19';
      compNotes.push('## Upgraded espressif/cjson ^1.7.17 -> ^1.7.19 for ESP-IDF v6.x compatibility');
    }
    return `  ${c.registryName}: "${ver}"`;
  });
  const hasMqttComponent = activeComponents.some((c) => c.registryName === 'espressif/mqtt');
  const hasHostedComponent = activeComponents.some((c) => c.registryName === 'espressif/esp_hosted');
  const hasWifiRemoteComponent = activeComponents.some((c) => c.registryName === 'espressif/esp_wifi_remote');
  const wifiRemoteEnabled = espHostedEnabled && sdkMap.get('CONFIG_ESP_WIFI_REMOTE_ENABLED') !== 'n';
  const autoHostedLines: string[] = [];
  if (espHostedEnabled && !hasHostedComponent) {
    autoHostedLines.push(`  espressif/esp_hosted: "^1.2.0"`);
    compNotes.push('## Auto-added espressif/esp_hosted because CONFIG_ESP_HOSTED_ENABLED=y');
  }
  if (wifiRemoteEnabled && !hasWifiRemoteComponent) {
    autoHostedLines.push(`  espressif/esp_wifi_remote: "^0.6.0"`);
    compNotes.push('## Auto-added espressif/esp_wifi_remote because CONFIG_ESP_WIFI_REMOTE_ENABLED=y');
  }
  const mqttManifestLines =
    mqttEnabled && !hasMqttComponent
      ? [
          `  espressif/mqtt:`,
          `    version: "^1.2.0"`,
          `    rules:`,
          `      - if: "idf_version >=6.0"`,
        ]
      : [];
  const componentLines = [
    `## Generated by ESP32 Code Symphony`,
    ...omittedComps.map(
      (n) => `## Omitted ${n} (CONFIG_ESP_HOSTED_ENABLED is disabled or unsupported on ${profile.shortName})`
    ),
    ...compNotes,
    `dependencies:`,
    `  idf:`,
    `    version: "${profile.recommendedIdfMinVersion}"`,
    ...formattedCompLines,
    ...autoHostedLines,
    ...mqttManifestLines,
  ];

  // Identify primary LED output pin once so board_init.h and main.c stay 1:1 aligned
  const ledOutPin =
    pins.find(
      (p) =>
        p.peripheral === 'GPIO' &&
        ((p.userLabel || '').trim().toUpperCase() === 'LED_OUT' || p.signal === 'LED_OUT') &&
        p.ioMode === 'output'
    ) ||
    pins.find((p) => p.peripheral === 'GPIO' && (p.ioMode === 'output' || p.ioMode === 'input_output'));

  // 6. main/board_init.h
  const seenMacros = new Set<string>();
  const pinDefines: string[] = [];
  for (const p of pins) {
    const rawLabel = (p.userLabel || '').trim();
    const cleanedLabel = rawLabel
      ? rawLabel
          .toUpperCase()
          .replace(/[^A-Z0-9_]+/g, '_')
          .replace(/^_+|_+$/g, '')
      : '';
    if (cleanedLabel) {
      const safeLabel = /^[0-9]/.test(cleanedLabel) ? `_${cleanedLabel}` : cleanedLabel;
      let labelMacro = safeLabel.endsWith('_PIN') ? safeLabel : `${safeLabel}_PIN`;
      if (seenMacros.has(labelMacro)) {
        labelMacro = `${labelMacro}_GPIO${p.gpioNum}`;
      }
      seenMacros.add(labelMacro);
      pinDefines.push(`#define ${labelMacro} GPIO_NUM_${p.gpioNum} // ${rawLabel} (${p.signal})`);
    }
    let macro = `PIN_${sanitizeCIdent(p.signal).toUpperCase()}`;
    if (seenMacros.has(macro)) {
      macro = `${macro}_GPIO${p.gpioNum}`;
    }
    seenMacros.add(macro);
    pinDefines.push(`#define ${macro} GPIO_NUM_${p.gpioNum}`);
  }
  if (ledOutPin && !seenMacros.has('STUDIO_LED_PIN')) {
    seenMacros.add('STUDIO_LED_PIN');
    pinDefines.push(`#define STUDIO_LED_PIN GPIO_NUM_${ledOutPin.gpioNum} // Primary LED output for BlinkTask`);
  }

  const boardInitH = `#pragma once

#include "esp_err.h"
#include "driver/gpio.h"

#ifdef __cplusplus
extern "C" {
#endif

// Pin Definitions — ${project.boardPreset} (${profile.shortName})
${pinDefines.join('\n')}

// Clock Tree Reference (Actual root clocks calibrated by ESP-IDF bootloader)
#define STUDIO_XTAL_MHZ       ${clockConfig.xtalMhz}${project.chipTarget === 'esp32c5' ? ' // ESP32-C5 sdkconfig uses CONFIG_XTAL_FREQ_AUTO=y (auto-detects 40/48 MHz)' : ''}
#define STUDIO_CPU_FREQ_MHZ   ${effectiveCpuFreqMhz}
#define STUDIO_APB_FREQ_MHZ   ${effectiveApbFreqMhz}
#define STUDIO_RTC_FAST_SRC   "${clockConfig.rtcFastSrc}"
#define STUDIO_RTC_SLOW_SRC   "${clockConfig.rtcSlowSrc}"

// Power & Sleep Configuration Reference
#define STUDIO_SLEEP_MODE_${sleepConfig.mode.toUpperCase()} 1
#define STUDIO_SLEEP_DURATION_MS ${sleepConfig.sleepMs}ULL
#define STUDIO_BATTERY_MAH    ${sleepConfig.batteryMah}

esp_err_t studio_board_init(void);
esp_err_t studio_ledc_init(void);
esp_err_t studio_adc_init(void);
esp_err_t studio_sleep_config_init(void);

${wrapUserBlock('CUSTOM_DECLS', '// Add custom declarations or pin macros here — preserved across regenerations', preservedBoardH)}

#ifdef __cplusplus
}
#endif
`;

  // 7. main/board_init.c — REAL ESP-IDF v5 driver calls
  const gpioModeMap: Record<string, string> = {
    input: 'GPIO_MODE_INPUT',
    output: 'GPIO_MODE_OUTPUT',
    input_output: 'GPIO_MODE_INPUT_OUTPUT',
    open_drain: 'GPIO_MODE_INPUT_OUTPUT_OD',
    analog: 'GPIO_MODE_DISABLE',
    disabled: 'GPIO_MODE_DISABLE',
  };

  let wakeSources: string[] = [];
  try {
    const parsed = JSON.parse(sleepConfig.wakeupSourcesJson);
    if (Array.isArray(parsed)) wakeSources = parsed.filter((s) => typeof s === 'string');
  } catch {
    logger.warn('codegen', 'Invalid wakeupSourcesJson, defaulting to timer', { projectId: project.id });
    wakeSources = ['timer'];
  }

  const rtcWakePins = pins.filter((p) => {
    const cap = profile.pins.find((cp) => cp.gpio === p.gpioNum);
    return p.isRtcWakeup && cap?.rtcIo;
  });
  const ext0Pin = rtcWakePins[0];

  const sleepBodyLines: string[] = [
    `    // Sleep Mode: ${sleepConfig.mode.toUpperCase()} | Selected wake sources: ${wakeSources.join(', ') || 'none'}`,
    `    // Static duty-cycle estimate: ${sleepConfig.activeMs}ms @ ${sleepConfig.activeCurrentMa}mA / ${sleepConfig.sleepMs}ms @ ${sleepConfig.sleepCurrentUa}uA`,
  ];

  if (wakeSources.includes('timer') && sleepConfig.sleepMs > 0) {
    sleepBodyLines.push(
      `    ESP_ERROR_CHECK(esp_sleep_enable_timer_wakeup((uint64_t)${sleepConfig.sleepMs}ULL * 1000ULL));`
    );
  }
  if (wakeSources.includes('ext0') && profile.features.supportsExt0) {
    if (ext0Pin) {
      sleepBodyLines.push(
        `    ESP_ERROR_CHECK(esp_sleep_enable_ext0_wakeup(GPIO_NUM_${ext0Pin.gpioNum}, 0)); // Wake on LOW`
      );
    } else {
      sleepBodyLines.push(
        `    // EXT0 selected: mark an RTC IO pin in Pinout tab to bind GPIO_NUM_x`
      );
    }
  }
  const usesExt1Wake =
    wakeSources.includes('ext1') && profile.features.supportsExt1 && rtcWakePins.length > 0;
  if (wakeSources.includes('ext1') && profile.features.supportsExt1) {
    if (rtcWakePins.length > 0) {
      const maskExpr = rtcWakePins.map((p) => `(1ULL << GPIO_NUM_${p.gpioNum})`).join(' | ');
      const ext1Mode = project.chipTarget === 'esp32c6' ? 'ESP_EXT1_WAKEUP_ANY_LOW' : 'ESP_EXT1_WAKEUP_ANY_HIGH';
      sleepBodyLines.push(
        `#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 2, 0)`,
        `    ESP_ERROR_CHECK(esp_sleep_enable_ext1_wakeup_io(${maskExpr}, ${ext1Mode}));`,
        `#else`,
        `    ESP_ERROR_CHECK(esp_sleep_enable_ext1_wakeup(${maskExpr}, ${ext1Mode}));`,
        `#endif`
      );
    } else {
      sleepBodyLines.push(
        `    // EXT1 selected: mark one or more RTC IO pins in Pinout tab to form the bitmask`
      );
    }
  }
  const usesDeepSleepGpioWake =
    sleepConfig.mode === 'deep' &&
    wakeSources.includes('gpio_wakeup') &&
    profile.features.supportsGpioDeepSleepWakeup &&
    rtcWakePins.length > 0;
  const usesLightSleepGpioWake =
    sleepConfig.mode === 'light' &&
    wakeSources.includes('gpio_wakeup') &&
    rtcWakePins.length > 0;
  if (usesDeepSleepGpioWake) {
    const maskExpr = rtcWakePins.map((p) => `(1ULL << GPIO_NUM_${p.gpioNum})`).join(' | ');
    sleepBodyLines.push(
      `#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(6, 0, 0)`,
      `    ESP_ERROR_CHECK(esp_sleep_enable_gpio_wakeup_on_hp_periph_powerdown(${maskExpr}, ESP_GPIO_WAKEUP_GPIO_LOW));`,
      `#else`,
      `    ESP_ERROR_CHECK(esp_deep_sleep_enable_gpio_wakeup(${maskExpr}, ESP_GPIO_WAKEUP_GPIO_LOW));`,
      `#endif`
    );
  } else if (usesLightSleepGpioWake) {
    for (const p of rtcWakePins) {
      sleepBodyLines.push(
        `    ESP_ERROR_CHECK(gpio_wakeup_enable(GPIO_NUM_${p.gpioNum}, GPIO_INTR_LOW_LEVEL));`
      );
    }
    sleepBodyLines.push(`    ESP_ERROR_CHECK(esp_sleep_enable_gpio_wakeup());`);
  } else if (
    wakeSources.includes('gpio_wakeup') &&
    (sleepConfig.mode === 'light' || profile.features.supportsGpioDeepSleepWakeup)
  ) {
    sleepBodyLines.push(
      `    // ${sleepConfig.mode === 'light' ? 'Light' : 'Deep'}-sleep GPIO wakeup selected: mark ${sleepConfig.mode === 'light' ? 'RTC IO' : 'LP/RTC'} GPIOs in Pinout tab`
    );
  }
  if (wakeSources.includes('touch') && profile.features.touch) {
    sleepBodyLines.push(
      `#if CONFIG_SOC_TOUCH_SENSOR_SUPPORTED`,
      `    ESP_ERROR_CHECK(esp_sleep_enable_touchpad_wakeup());`,
      `#else`,
      `    ESP_LOGW(TAG, "Touch wake-up requested but CONFIG_SOC_TOUCH_SENSOR_SUPPORTED is unavailable");`,
      `#endif`
    );
  }
  if (wakeSources.includes('ulp') && profile.features.supportsUlp) {
    sleepBodyLines.push(
      `#ifdef CONFIG_ULP_COPROC_ENABLED`,
      `    ESP_ERROR_CHECK(esp_sleep_enable_ulp_wakeup());`,
      `#else`,
      `    ESP_LOGW(TAG, "ULP wake-up requested but CONFIG_ULP_COPROC_ENABLED is disabled");`,
      `#endif`
    );
  }

  // Real ESP-IDF v5 ADC oneshot + calibration code
  const uniqueAdcUnits = Array.from(new Set(adcConfigs.map((a) => a.unit)));
  const adcBodyLines: string[] = [];
  if (adcConfigs.length === 0) {
    adcBodyLines.push('    // No ADC channels configured');
  } else {
    for (const unit of uniqueAdcUnits) {
      const unitId = unit === 'ADC1' ? 'ADC_UNIT_1' : 'ADC_UNIT_2';
      const handle = unit === 'ADC1' ? 's_adc1_handle' : 's_adc2_handle';
      adcBodyLines.push(`    adc_oneshot_unit_init_cfg_t ${unit.toLowerCase()}_init_cfg = {`);
      adcBodyLines.push(`        .unit_id = ${unitId},`);
      adcBodyLines.push(`        .ulp_mode = ADC_ULP_MODE_DISABLE,`);
      adcBodyLines.push(`    };`);
      adcBodyLines.push(`    ESP_ERROR_CHECK(adc_oneshot_new_unit(&${unit.toLowerCase()}_init_cfg, &${handle}));`);
    }
    for (const a of adcConfigs) {
      const handle = a.unit === 'ADC1' ? 's_adc1_handle' : 's_adc2_handle';
      const unitId = a.unit === 'ADC1' ? 'ADC_UNIT_1' : 'ADC_UNIT_2';
      const attenEnum = toAdcAttenEnum(a.attenuation);
      const bwEnum = toAdcBitwidthEnum(a.bitWidth);
      adcBodyLines.push(``);
      adcBodyLines.push(`    // ${a.unit}_CH${a.channel} (GPIO${a.gpioNum})`);
      adcBodyLines.push(`    adc_oneshot_chan_cfg_t cfg_${a.unit.toLowerCase()}_ch${a.channel} = {`);
      adcBodyLines.push(`        .atten = ${attenEnum},`);
      adcBodyLines.push(`        .bitwidth = ${bwEnum},`);
      adcBodyLines.push(`    };`);
      adcBodyLines.push(
        `    ESP_ERROR_CHECK(adc_oneshot_config_channel(${handle}, ADC_CHANNEL_${a.channel}, &cfg_${a.unit.toLowerCase()}_ch${a.channel}));`
      );
      if (a.enableCali) {
        const caliVar = `s_cali_${a.unit.toLowerCase()}_ch${a.channel}`;
        if (profile.adcCaliScheme === 'line_fitting') {
          adcBodyLines.push(`    adc_cali_line_fitting_config_t cali_${a.unit.toLowerCase()}_ch${a.channel} = {`);
          adcBodyLines.push(`        .unit_id = ${unitId},`);
          adcBodyLines.push(`        .atten = ${attenEnum},`);
          adcBodyLines.push(`        .bitwidth = ${bwEnum},`);
          adcBodyLines.push(`    };`);
          adcBodyLines.push(`    esp_err_t cali_ret_${a.unit.toLowerCase()}_ch${a.channel} = adc_cali_create_scheme_line_fitting(&cali_${a.unit.toLowerCase()}_ch${a.channel}, &${caliVar});`);
        } else {
          adcBodyLines.push(`    adc_cali_curve_fitting_config_t cali_${a.unit.toLowerCase()}_ch${a.channel} = {`);
          adcBodyLines.push(`        .unit_id = ${unitId},`);
          adcBodyLines.push(`        .chan = ADC_CHANNEL_${a.channel},`);
          adcBodyLines.push(`        .atten = ${attenEnum},`);
          adcBodyLines.push(`        .bitwidth = ${bwEnum},`);
          adcBodyLines.push(`    };`);
          adcBodyLines.push(`    esp_err_t cali_ret_${a.unit.toLowerCase()}_ch${a.channel} = adc_cali_create_scheme_curve_fitting(&cali_${a.unit.toLowerCase()}_ch${a.channel}, &${caliVar});`);
        }
        adcBodyLines.push(
          `    if (cali_ret_${a.unit.toLowerCase()}_ch${a.channel} != ESP_OK) { ESP_LOGW(TAG, "ADC calibration unavailable for ${a.unit}_CH${a.channel}: %s", esp_err_to_name(cali_ret_${a.unit.toLowerCase()}_ch${a.channel})); }`
        );
      }
    }
  }

  const adcStaticHandles = [
    ...uniqueAdcUnits.map(
      (u) => `static adc_oneshot_unit_handle_t ${u === 'ADC1' ? 's_adc1_handle' : 's_adc2_handle'} = NULL;`
    ),
    ...adcConfigs
      .filter((a) => a.enableCali)
      .map((a) => `static adc_cali_handle_t s_cali_${a.unit.toLowerCase()}_ch${a.channel} = NULL;`),
  ];

  const getGpioConfigSkipReason = (p: ProjectFullState['pins'][number]): string | null => {
    if (p.peripheral === 'SYS') return 'system/strapping function';
    if (p.ioMode === 'analog') return 'analog/ADC function (configured by adc_oneshot)';
    if (p.peripheral === 'UART0' || p.signal.startsWith('UART0_')) {
      return 'UART0 console pin (managed by ESP-IDF console driver)';
    }
    if (
      p.peripheral === 'USB' ||
      p.peripheral === 'USB_JTAG' ||
      p.signal.startsWith('USB_')
    ) {
      return 'USB/JTAG pin (managed by USB-Serial-JTAG/OTG peripheral)';
    }
    if (
      p.peripheral === 'SDIO' ||
      p.signal.startsWith('HOSTED_') ||
      p.signal.startsWith('SDIO_')
    ) {
      return 'SDIO / ESP-Hosted bus pin (managed by sdmmc/esp_hosted driver)';
    }
    return null;
  };
  const configuredGpioPins: ProjectFullState['pins'] = [];
  const skippedGpioPins: Array<{ pin: ProjectFullState['pins'][number]; reason: string }> = [];
  for (const p of pins) {
    const reason = getGpioConfigSkipReason(p);
    if (reason) skippedGpioPins.push({ pin: p, reason });
    else configuredGpioPins.push(p);
  }
  const skippedGpioComments = skippedGpioPins.map(
    ({ pin, reason }) => `    // Skipped gpio_config() for GPIO${pin.gpioNum} (${pin.signal}): ${reason}`
  );
  const needsIdfVersionInclude = usesDeepSleepGpioWake || usesExt1Wake;

  const rtcFastIsXtalDiv = clockConfig.rtcFastSrc === 'XTAL_DIV';
  const rtcFastInitSnippet = rtcFastIsXtalDiv
    ? `    // Configure RTC_FAST clock source -> XTAL_DIV (from Clock Tree)\n#if defined(SOC_RTC_FAST_CLK_SRC_XTAL_D2)\n    rtc_clk_fast_src_set(SOC_RTC_FAST_CLK_SRC_XTAL_D2);\n#elif defined(SOC_RTC_FAST_CLK_SRC_XTAL_D4)\n    rtc_clk_fast_src_set(SOC_RTC_FAST_CLK_SRC_XTAL_D4);\n#elif defined(SOC_RTC_FAST_CLK_SRC_XTAL_DIV)\n    rtc_clk_fast_src_set(SOC_RTC_FAST_CLK_SRC_XTAL_DIV);\n#endif\n`
    : `    // Configure RTC_FAST clock source -> ${clockConfig.rtcFastSrc} (from Clock Tree)\n#if defined(SOC_RTC_FAST_CLK_SRC_RC_FAST)\n    rtc_clk_fast_src_set(SOC_RTC_FAST_CLK_SRC_RC_FAST);\n#endif\n`;

  const boardInitC = `#include "board_init.h"
#include "esp_log.h"
#include "soc/rtc.h"
${needsIdfVersionInclude ? '#include "esp_idf_version.h"\n' : ''}${hasLedc ? '#include "driver/ledc.h"\n' : ''}#include "esp_sleep.h"
${adcConfigs.length > 0 ? `#include "esp_adc/adc_oneshot.h"\n#include "esp_adc/adc_cali.h"\n#include "esp_adc/adc_cali_scheme.h"\n` : ''}
static const char *TAG = "BOARD_INIT";
${adcStaticHandles.length > 0 ? adcStaticHandles.join('\n') + '\n' : ''}
esp_err_t studio_board_init(void) {
    ESP_LOGI(TAG, "Initializing ${project.boardPreset} (${profile.displayName})");
${rtcFastInitSnippet}${skippedGpioComments.length > 0 ? '\n' + skippedGpioComments.join('\n') + '\n\n' : '\n'}${
  configuredGpioPins.length === 0
    ? '    // No custom GPIO pins requiring direct gpio_config()'
    : `    gpio_config_t io_conf = {0};\n\n` +
      configuredGpioPins
        .map((p) => {
          const cap = profile.pins.find((cp) => cp.gpio === p.gpioNum);
          const isInputOnly = Boolean(cap?.inputOnly);
          const modeEnum = isInputOnly ? 'GPIO_MODE_INPUT' : gpioModeMap[p.ioMode] || 'GPIO_MODE_INPUT';
          const pullUp =
            !isInputOnly && (p.pullMode === 'pullup' || p.pullMode === 'pullup_pulldown')
              ? 'GPIO_PULLUP_ENABLE'
              : 'GPIO_PULLUP_DISABLE';
          const pullDown =
            !isInputOnly && (p.pullMode === 'pulldown' || p.pullMode === 'pullup_pulldown')
              ? 'GPIO_PULLDOWN_ENABLE'
              : 'GPIO_PULLDOWN_DISABLE';
          const resetCall =
            p.peripheral === 'GPIO'
              ? `\n    ESP_ERROR_CHECK(gpio_reset_pin(GPIO_NUM_${p.gpioNum}));`
              : '';
          return `    // GPIO${p.gpioNum} -> ${p.signal} (${p.peripheral})${isInputOnly ? ' [INPUT-ONLY: no internal pull/drive]' : ''}${resetCall}
    io_conf.pin_bit_mask = (1ULL << GPIO_NUM_${p.gpioNum});
    io_conf.mode = ${modeEnum};
    io_conf.pull_up_en = ${pullUp};
    io_conf.pull_down_en = ${pullDown};
    io_conf.intr_type = GPIO_INTR_DISABLE;
    ESP_ERROR_CHECK(gpio_config(&io_conf));${
      isInputOnly
        ? ''
        : `\n    ESP_ERROR_CHECK(gpio_set_drive_capability(GPIO_NUM_${p.gpioNum}, GPIO_DRIVE_CAP_${p.driveStrength}));`
    }`;
        })
        .join('\n\n')
}

    // Planned DMA Allocations (${profile.dma.type.toUpperCase()}): ${dmaChannels.length}/${profile.dma.totalChannels}
    // Note: ESP-IDF assigns DMA channels inside peripheral drivers (spi_bus_initialize, i2s_new_channel, etc.)
    ${dmaChannels.map((d) => `// CH${d.channelIdx}: ${d.peripheral} (${d.direction.toUpperCase()}, prio=${d.priority})`).join('\n    ')}

    ESP_ERROR_CHECK(studio_ledc_init());
    ESP_ERROR_CHECK(studio_adc_init());
    ESP_ERROR_CHECK(studio_sleep_config_init());

    ${wrapUserBlock('CUSTOM_INIT', '    // Add custom board init calls here — preserved across regenerations', preservedBoardC)}
    return ESP_OK;
}

esp_err_t studio_ledc_init(void) {
${
  ledcTimers.length === 0 && ledcChannels.length === 0
    ? '    // No LEDC timers or channels configured\n'
    : ''
}${ledcTimers
  .map((t) => {
    const mode = profile.features.ledcHighSpeed && t.speedMode === 'HIGH_SPEED' ? 'HIGH_SPEED' : 'LOW_SPEED';
    return `    ledc_timer_config_t ledc_timer_${t.timerIdx} = {
        .speed_mode       = LEDC_${mode}_MODE,
        .duty_resolution  = LEDC_TIMER_${t.dutyResolution}_BIT,
        .timer_num        = LEDC_TIMER_${t.timerIdx},
        .freq_hz          = ${t.freqHz},
        .clk_cfg          = LEDC_AUTO_CLK,
    };
    ESP_ERROR_CHECK(ledc_timer_config(&ledc_timer_${t.timerIdx}));`;
  })
  .join('\n')}
${ledcChannels
  .map((c) => {
    const matchedTimer = ledcTimers.find((t) => t.timerIdx === c.timerIdx);
    if (!matchedTimer) {
      return `    // Skipped LEDC_CHANNEL_${c.channelIdx}: referenced LEDC_TIMER_${c.timerIdx} does not exist`;
    }
    const mode =
      profile.features.ledcHighSpeed && matchedTimer.speedMode === 'HIGH_SPEED'
        ? 'HIGH_SPEED'
        : 'LOW_SPEED';
    return `    ledc_channel_config_t ledc_ch_${c.channelIdx} = {
        .speed_mode     = LEDC_${mode}_MODE,
        .channel        = LEDC_CHANNEL_${c.channelIdx},
        .timer_sel      = LEDC_TIMER_${c.timerIdx},
        .gpio_num       = GPIO_NUM_${c.gpioNum},
        .duty           = ${c.defaultDuty},
        .hpoint         = ${c.hpoint},
    };
    ESP_ERROR_CHECK(ledc_channel_config(&ledc_ch_${c.channelIdx}));`;
  })
  .join('\n')}
    return ESP_OK;
}

esp_err_t studio_adc_init(void) {
${adcBodyLines.join('\n')}
    return ESP_OK;
}

esp_err_t studio_sleep_config_init(void) {
${sleepBodyLines.join('\n')}
    return ESP_OK;
}
`;

  // 8. main/rtos_config.h
  const rtosConfigH = `#pragma once

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "freertos/queue.h"
#include "freertos/semphr.h"
#include "freertos/event_groups.h"

#ifdef __cplusplus
extern "C" {
#endif

// IPC Sync Object Handles
${rtosSyncObjects
  .map((s) => {
    const cType =
      s.type === 'queue'
        ? 'QueueHandle_t'
        : s.type === 'event_group'
        ? 'EventGroupHandle_t'
        : 'SemaphoreHandle_t';
    return `extern ${cType} ${sanitizeCIdent(s.name)};`;
  })
  .join('\n')}

// Task Entry Prototypes
${rtosTasks.filter((t) => t.enabled).map((t) => `void ${sanitizeCIdent(t.entryFn)}(void *pvParameters);`).join('\n')}

void studio_rtos_init(void);

#ifdef __cplusplus
}
#endif
`;

  // 9. main/rtos_config.c — real static & dynamic FreeRTOS allocation + configASSERT checks
  const enabledTasks = rtosTasks.filter((t) => t.enabled);
  const staticTaskDefs = enabledTasks
    .filter((t) => t.isStaticAlloc)
    .map((t) => {
      const sym = sanitizeCIdent(t.name);
      return `static StaticTask_t s_tcb_${sym};\nstatic StackType_t s_stack_${sym}[${t.stackSize} / sizeof(StackType_t)];`;
    });

  const rtosConfigC = `#include "rtos_config.h"
#include "esp_log.h"

static const char *TAG = "RTOS_INIT";

${rtosSyncObjects
  .map((s) => {
    const cType =
      s.type === 'queue'
        ? 'QueueHandle_t'
        : s.type === 'event_group'
        ? 'EventGroupHandle_t'
        : 'SemaphoreHandle_t';
    return `${cType} ${sanitizeCIdent(s.name)} = NULL;`;
  })
  .join('\n')}

${staticTaskDefs.length > 0 ? staticTaskDefs.join('\n') + '\n' : ''}
void studio_rtos_init(void) {
    ESP_LOGI(TAG, "Creating FreeRTOS sync primitives and tasks for ${profile.shortName} (${profile.cores}-core)");

${rtosSyncObjects
  .map((s) => {
    const sym = sanitizeCIdent(s.name);
    let expr = `${sym} = xEventGroupCreate();`;
    if (s.type === 'queue') expr = `${sym} = xQueueCreate(${s.length}, ${Math.max(1, s.itemSize)});`;
    else if (s.type === 'mutex') expr = `${sym} = xSemaphoreCreateMutex();`;
    else if (s.type === 'semaphore') expr = `${sym} = xSemaphoreCreateCounting(${Math.max(1, s.length)}, 0);`;
    return `    ${expr}\n    configASSERT(${sym} != NULL);`;
  })
  .join('\n')}

${enabledTasks
  .map((t) => {
    const fn = sanitizeCIdent(t.entryFn);
    const sym = sanitizeCIdent(t.name);
    const coreArg =
      profile.cores === 1
        ? '0'
        : t.coreAffinity === -1
        ? 'tskNO_AFFINITY'
        : String(t.coreAffinity);
    if (t.isStaticAlloc) {
      return `    TaskHandle_t h_${sym} = xTaskCreateStaticPinnedToCore(${fn}, "${t.name}", ${t.stackSize} / sizeof(StackType_t), NULL, ${t.priority}, s_stack_${sym}, &s_tcb_${sym}, ${coreArg});\n    configASSERT(h_${sym} != NULL);`;
    }
    return `    BaseType_t ok_${sym} = xTaskCreatePinnedToCore(${fn}, "${t.name}", ${t.stackSize}, NULL, ${t.priority}, NULL, ${coreArg});\n    configASSERT(ok_${sym} == pdPASS);`;
  })
  .join('\n')}

    ${wrapUserBlock('CUSTOM_RTOS', '    // Add custom queues, timers, or tasks here — preserved across regenerations', preservedRtosC)}
}
`;

  // 10. main/main.c with strict USER CODE preservation & orphan block rescue
  const mainSeenTags = new Set<string>();
  const buildDefaultTaskBody = (t: { name: string; entryFn: string }): string => {
    if (t.entryFn === 'blink_task_entry' && ledOutPin) {
      return `    int led_state = 0;
    ESP_LOGI(TAG, "BlinkTask toggling GPIO%d every 500 ms", STUDIO_LED_PIN);
    while (1) {
        led_state = !led_state;
        gpio_set_level(STUDIO_LED_PIN, led_state);
        ESP_LOGI(TAG, "LED %s", led_state ? "ON" : "OFF");
        vTaskDelay(pdMS_TO_TICKS(500));
    }`;
    }
    if (t.entryFn === 'hello_task_entry') {
      return `    uint32_t count = 0;
    ESP_LOGI(TAG, "HelloTask started on core %d", xPortGetCoreID());
    while (1) {
        printf("Hello World! (#%lu)\\n", (unsigned long)++count);
        vTaskDelay(pdMS_TO_TICKS(1000));
    }`;
    }
    return `    ESP_LOGI(TAG, "${t.name} running on core %d", xPortGetCoreID());
    while (1) {
        vTaskDelay(pdMS_TO_TICKS(1000));
    }`;
  };

  const mainTaskBlocks = enabledTasks
    .map(
      (t) => `void ${sanitizeCIdent(t.entryFn)}(void *pvParameters) {
    (void)pvParameters;
    ${wrapUserBlock(
      `TASK_${sanitizeCIdent(t.name).toUpperCase()}`,
      buildDefaultTaskBody(t),
      preservedBlocks,
      mainSeenTags
    )}
}`
    )
    .join('\n\n');

  const mainIncludesBlock = wrapUserBlock(
    'INCLUDES',
    `// Add custom headers here — preserved across regenerations`,
    preservedBlocks,
    mainSeenTags
  );
  const mainPrivateDefsBlock = wrapUserBlock(
    'PRIVATE_DEFS',
    `// Add custom structs, globals, or helper functions here`,
    preservedBlocks,
    mainSeenTags
  );
  const mainPreInitBlock = wrapUserBlock(
    'PRE_INIT',
    `    // Runs before board_init() and FreeRTOS task startup`,
    preservedBlocks,
    mainSeenTags
  );
  const mainAppLoopBlock = wrapUserBlock(
    'APP_MAIN_LOOP',
    `    ESP_LOGI(TAG, "${project.name} ready on ${profile.displayName}");`,
    preservedBlocks,
    mainSeenTags
  );

  // Rescue any USER CODE block whose task/section was renamed, disabled, or deleted
  const newlyOrphanedTags: string[] = [];
  const rescuedSections: string[] = [];
  if (preserveUserCode) {
    for (const [tag, body] of preservedBlocks.entries()) {
      if (mainSeenTags.has(tag) || tag === 'ORPHANED_BLOCKS') continue;
      if (tag.startsWith('TASK_') && isDefaultStubTaskBody(body)) continue;
      if (!body.trim()) continue;
      newlyOrphanedTags.push(tag);
      rescuedSections.push(`/* --- ORPHANED: ${tag} --- */${body.startsWith('\n') ? body : `\n${body}`}${body.endsWith('\n') ? '' : '\n'}`);
    }
  }
  const previousOrphanBody = preserveUserCode ? preservedBlocks.get('ORPHANED_BLOCKS') || '' : '';
  const hasOrphanContent = rescuedSections.length > 0 || Boolean(previousOrphanBody.trim());
  const orphanSection = hasOrphanContent
    ? `\n#if 0\n/* USER CODE BEGIN ORPHANED_BLOCKS */${
        previousOrphanBody ? (previousOrphanBody.endsWith('\n') ? previousOrphanBody : `${previousOrphanBody}\n`) : '\n/* Preserved from removed/renamed tasks — review and move back when ready */\n'
      }${rescuedSections.join('\n')}/* USER CODE END ORPHANED_BLOCKS */\n#endif\n`
    : '';

  const mainC = `#include <stdio.h>
#include "esp_log.h"
#include "nvs_flash.h"
#include "board_init.h"
#include "rtos_config.h"

${mainIncludesBlock}

static const char *TAG = "MAIN";

${mainPrivateDefsBlock}

${mainTaskBlocks}

void app_main(void) {
    esp_err_t ret = nvs_flash_init();
    if (ret == ESP_ERR_NVS_NO_FREE_PAGES || ret == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_ERROR_CHECK(nvs_flash_erase());
        ret = nvs_flash_init();
    }
    ESP_ERROR_CHECK(ret);

    ${mainPreInitBlock}

    ESP_ERROR_CHECK(studio_board_init());
    studio_rtos_init();

    ${mainAppLoopBlock}
}
${orphanSection}`;

  const totalMainPreserved = preserveUserCode
    ? Array.from(mainSeenTags).filter((t) => preservedBlocks.has(t)).length +
      (previousOrphanBody.trim() ? 1 : 0) +
      newlyOrphanedTags.length
    : 0;

  const artifacts: GeneratedArtifact[] = [
    {
      path: 'CMakeLists.txt',
      description: 'Root ESP-IDF CMake project file (CMake 3.16–4.x)',
      content: rootCmake,
      preservedUserBlocks: preserveUserCode ? preservedRootCmake.size : 0,
    },
    {
      path: 'sdkconfig.defaults',
      description: 'Verified ESP-IDF v5/v6 Kconfig overrides (clock, flash, PSRAM, PM, wireless)',
      content: sdkLines.join('\n') + '\n',
    },
    { path: 'partitions.csv', description: 'Custom Flash partition table', content: partLines.join('\n') + '\n' },
    {
      path: 'main/CMakeLists.txt',
      description: 'Main component registration (IDF v5.x/v6.x + preserved EXTRA_SRCS/REQUIRES)',
      content: mainCmake,
      preservedUserBlocks: preserveUserCode ? preservedMainCmake.size : 0,
    },
    { path: 'main/idf_component.yml', description: `ESP Component Registry manifest (idf ${profile.recommendedIdfMinVersion})`, content: componentLines.join('\n') + '\n' },
    {
      path: 'main/board_init.h',
      description: 'Generated GPIO pin & clock reference header',
      content: boardInitH,
      preservedUserBlocks: preserveUserCode ? preservedBoardH.size : 0,
    },
    {
      path: 'main/board_init.c',
      description: `Real ESP-IDF v5/v6 GPIO, LEDC, ADC (${profile.adcCaliScheme}) & sleep init`,
      content: boardInitC,
      preservedUserBlocks: preserveUserCode ? preservedBoardC.size : 0,
    },
    { path: 'main/rtos_config.h', description: 'FreeRTOS IPC handles & task prototypes', content: rtosConfigH },
    {
      path: 'main/rtos_config.c',
      description: 'FreeRTOS static/dynamic task creation with configASSERT checks',
      content: rtosConfigC,
      preservedUserBlocks: preserveUserCode ? preservedRtosC.size : 0,
    },
    {
      path: 'main/main.c',
      description: 'Application entry point (USER CODE blocks & orphans preserved)',
      content: mainC,
      preservedUserBlocks: totalMainPreserved,
      ...(newlyOrphanedTags.length > 0 ? { orphanedUserBlocks: newlyOrphanedTags } : {}),
    },
    {
      path: '.vscode/settings.json',
      description: 'VS Code ESP-IDF extension workspace hints',
      content:
        JSON.stringify(
          {
            'idf.adapterTargetName': project.chipTarget,
            'idf.flashType': 'UART',
            'idf.customExtraVars': {
              IDF_TARGET: project.chipTarget,
            },
            'C_Cpp.default.compileCommands': '${workspaceFolder}/build/compile_commands.json',
          },
          null,
          2
        ) + '\n',
    },
    {
      path: 'README.md',
      description: 'VS Code + ESP-IDF build & flash quick-start guide',
      content: `# ${project.name}

Generated by **ESP32 Code Symphony** for **${profile.displayName}** (${project.boardPreset}).

## Open in VS Code + ESP-IDF
1. Open this folder in VS Code with the **Espressif IDF** extension installed.
2. Select target **${project.chipTarget}** (pre-configured in \`.vscode/settings.json\`).
3. Build, flash, and monitor using your editor toolbar or CLI:

\`\`\`bash
idf.py set-target ${project.chipTarget}
idf.py build
idf.py -p <PORT> flash monitor
\`\`\`${
        project.chipTarget === 'esp32p4'
          ? `

## ESP32-P4 Silicon Revision (v1.0 / v1.3 vs v3.1+)
Espressif keeps pre-v3.0 (\`v0.x / v1.0 / v1.3\`) and production (\`v3.1+\`) ESP32-P4 chips as separate compile-time targets:
- **Current config:** ${p4RevLessV3 ? '`v1.0 / v1.3 (< v3.0)` (`CONFIG_ESP32P4_SELECTS_REV_LESS_V3=y`, max **360 MHz**)' : '`v3.1+ (Latest Gen)` (default, up to **400 MHz**)'}
- **Switching revisions:** Change **Silicon Revision** in **Project Manager → Project Settings** (or toggle \`CONFIG_ESP32P4_SELECTS_REV_LESS_V3\`), regenerate, then run (clears stale \`sdkconfig\`):

\`\`\`bash
idf.py fullclean
idf.py build flash
\`\`\``
          : ''
      }

## Preserving Your Code
Keep custom logic inside \`/* USER CODE BEGIN ... */\` and \`/* USER CODE END ... */\` blocks in \`main/main.c\`, \`main/board_init.h\`, \`main/board_init.c\`, and \`main/rtos_config.c\`, and custom files/deps inside \`# USER CODE BEGIN EXTRA_SRCS\` / \`EXTRA_REQUIRES\` in \`main/CMakeLists.txt\`. Re-generating preserves those blocks automatically and backs up any modified files to \`.symphony-backup/\`.

## Reverse-Sync Back to Studio
After running \`idf.py menuconfig\` or editing \`partitions.csv\`, import the updated files back via **Reverse-Sync Import** inside ESP32 Code Symphony.
`,
    },
  ];

  return { artifacts, kconfigAdjustments: kconfigNotes };
}

export function generateArtifacts(
  state: ProjectFullState,
  existingFilesOrMainC?: string | Record<string, string>,
  preserveUserCode = true
): GeneratedArtifact[] {
  return buildArtifactsWithMeta(state, existingFilesOrMainC, preserveUserCode).artifacts;
}

interface SymphonyManifest {
  version: 1;
  projectId: string;
  chipTarget: string;
  generatedAt: string;
  files: Record<string, { sha256: string }>;
}

export interface WorkspaceSyncResult {
  artifacts: GeneratedArtifact[];
  writtenFiles: string[];
  changedFiles: string[];
  unchangedFiles: string[];
  removedFiles: string[];
  backedUpFiles: string[];
  skippedFiles: string[];
  orphanedUserBlocks: string[];
  preservedBlocksCount: number;
  kconfigAdjustments: string[];
  staleSdkconfig: boolean;
  backupDir?: string;
  warnings: string[];
}

export interface AlignmentAuditReport {
  ok: boolean;
  projectId: string;
  chipTarget: string;
  boardPreset: string;
  checkedFiles: number;
  inSyncFiles: string[];
  driftedFiles: string[];
  missingFiles: string[];
  kconfigAdjustments: string[];
  issues: Array<{ severity: 'error' | 'warning'; code: string; message: string }>;
  auditedAt: string;
}

export function auditProjectAlignment(
  state: ProjectFullState,
  workspaceDir?: string
): AlignmentAuditReport {
  const existingMarkerFiles = workspaceDir ? loadExistingProjectFiles(workspaceDir) : {};
  const { artifacts, kconfigAdjustments } = buildArtifactsWithMeta(state, existingMarkerFiles, true);
  const issues: AlignmentAuditReport['issues'] = [];
  const inSyncFiles: string[] = [];
  const driftedFiles: string[] = [];
  const missingFiles: string[] = [];

  const sdkArt = artifacts.find((a) => a.path === 'sdkconfig.defaults');
  const boardCArt = artifacts.find((a) => a.path === 'main/board_init.c');
  const sdkText = sdkArt?.content || '';

  // Check for banned/deprecated/non-existent symbols in generated sdkconfig.defaults
  for (const banned of ['CONFIG_ESPTOOLPY_MONITOR_BAUD', 'CONFIG_ESP_HOSTED_SDIO_SUPPORT']) {
    if (new RegExp(`^${banned}=`, 'm').test(sdkText) || new RegExp(`^#\\s*${banned}\\s+is not set`, 'm').test(sdkText)) {
      issues.push({
        severity: 'error',
        code: 'banned-kconfig',
        message: `Deprecated/non-existent symbol ${banned} emitted in sdkconfig.defaults`,
      });
    }
  }
  if (/^CONFIG_LOG_(DEFAULT|MAXIMUM)_LEVEL=\d+$/m.test(sdkText)) {
    issues.push({
      severity: 'error',
      code: 'derived-log-level',
      message: 'Raw CONFIG_LOG_DEFAULT_LEVEL / CONFIG_LOG_MAXIMUM_LEVEL int emitted; use _NONE/_ERROR/_WARN/_INFO/_DEBUG/_VERBOSE choice symbols.',
    });
  }
  if (/^CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE=y$/m.test(sdkText)) {
    const hasOta = state.partitions.some((p) => p.type === 'app' && p.subtype.startsWith('ota_'));
    const hasOtaData = state.partitions.some((p) => p.type === 'data' && p.subtype === 'ota');
    if (!hasOta || !hasOtaData) {
      issues.push({
        severity: 'warning',
        code: 'rollback-without-ota',
        message: 'CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE=y is enabled, but partitions.csv is missing otadata or ota_0/ota_1 partitions.',
      });
    }
  }
  const boardHArt = artifacts.find((a) => a.path === 'main/board_init.h');
  const hCpuMatch = boardHArt?.content.match(/^#define\s+STUDIO_CPU_FREQ_MHZ\s+(\d+)/m);
  const sdkCpuForCheck = sdkText.match(/^CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ=(\d+)$/m);
  if (hCpuMatch && sdkCpuForCheck && hCpuMatch[1] !== sdkCpuForCheck[1]) {
    issues.push({
      severity: 'error',
      code: 'cpu-header-mismatch',
      message: `board_init.h STUDIO_CPU_FREQ_MHZ=${hCpuMatch[1]} differs from sdkconfig.defaults CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ=${sdkCpuForCheck[1]}`,
    });
  }

  // Verify target matches project config
  if (!sdkText.includes(`CONFIG_IDF_TARGET="${state.project.chipTarget}"`)) {
    issues.push({
      severity: 'error',
      code: 'target-mismatch',
      message: `sdkconfig.defaults CONFIG_IDF_TARGET does not match ${state.project.chipTarget}`,
    });
  }

  // Verify partition table offset does not overlap first partition & provides safe bootloader headroom
  const tableOffMatch = sdkText.match(/^CONFIG_PARTITION_TABLE_OFFSET=(0x[0-9a-fA-F]+|\d+)/m);
  if (tableOffMatch && state.partitions.length > 0) {
    const tableOff = /^0x/i.test(tableOffMatch[1])
      ? parseInt(tableOffMatch[1], 16)
      : parseInt(tableOffMatch[1], 10);
    const minPartOff = Math.min(
      ...state.partitions
        .map((p) => parseInt(p.offsetHex, 16))
        .filter((n) => Number.isFinite(n) && n > 0)
    );
    if (Number.isFinite(tableOff) && Number.isFinite(minPartOff) && tableOff + 0x1000 > minPartOff) {
      issues.push({
        severity: 'error',
        code: 'partition-table-overlap',
        message: `CONFIG_PARTITION_TABLE_OFFSET=0x${tableOff.toString(16).toUpperCase()} overlaps first partition at 0x${minPartOff.toString(16).toUpperCase()}`,
      });
    }
    const blStart = state.project.chipTarget === 'esp32' ? 0x1000 : 0x2000;
    if (state.project.chipTarget === 'esp32p4' && tableOff - blStart < 0x8000) {
      issues.push({
        severity: 'warning',
        code: 'bootloader-slot-small',
        message: `ESP32-P4 bootloader slot is only 0x${(tableOff - blStart).toString(16).toUpperCase()} bytes; raise nvs offset to >= 0x011000 (partition table @ 0x10000).`,
      });
    }
  }

  // Prevent fatal ESP32-P4 rev < v3.0 + 400MHz boot crash (assert failed: esp_clk_init clk.c:105)
  if (
    /^CONFIG_ESP32P4_SELECTS_REV_LESS_V3=y$/m.test(sdkText) &&
    (/^CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ=400$/m.test(sdkText) ||
      /^CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ_400=y$/m.test(sdkText))
  ) {
    issues.push({
      severity: 'error',
      code: 'p4-rev-clock-conflict',
      message:
        'CONFIG_ESP32P4_SELECTS_REV_LESS_V3=y conflicts with 400MHz CPU clock (triggers rtc_clk_cpu_freq_mhz_to_config(400) assert at clk.c:105 on rev v1.0/v1.3). Use 360MHz.',
    });
  }

  // Verify CPU freq, PSRAM mode, and unicore match target ChipProfile (prevents boot loops)
  const auditProfile = getChipProfile(state.project.chipTarget);
  const cpuMatch = sdkText.match(/^CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ=(\d+)$/m);
  if (cpuMatch && !auditProfile.cpuFreqOptions.includes(parseInt(cpuMatch[1], 10))) {
    issues.push({
      severity: 'error',
      code: 'cpu-freq-invalid',
      message: `CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ=${cpuMatch[1]} is unsupported on ${auditProfile.shortName} (valid: ${auditProfile.cpuFreqOptions.join('/')}).`,
    });
  }
  const flashFreqMatch = sdkText.match(/^CONFIG_ESPTOOLPY_FLASHFREQ_(\d+)M=y$/m);
  if (flashFreqMatch && !auditProfile.flashFreqOptionsMhz.includes(parseInt(flashFreqMatch[1], 10))) {
    issues.push({
      severity: 'error',
      code: 'flash-freq-invalid',
      message: `CONFIG_ESPTOOLPY_FLASHFREQ_${flashFreqMatch[1]}M is unsupported on ${auditProfile.shortName} (valid: ${auditProfile.flashFreqOptionsMhz.join('/')}).`,
    });
  }
  if (!auditProfile.supportsPsram && /^CONFIG_SPIRAM=y$/m.test(sdkText)) {
    issues.push({
      severity: 'error',
      code: 'psram-unsupported-enabled',
      message: `CONFIG_SPIRAM=y emitted for ${auditProfile.shortName}, which has no external PSRAM support.`,
    });
  }
  if (/^CONFIG_SPIRAM_MODE_OCT=y$/m.test(sdkText) && !auditProfile.psramModes.includes('octal')) {
    issues.push({
      severity: 'error',
      code: 'psram-mode-invalid',
      message: `CONFIG_SPIRAM_MODE_OCT=y is unsupported on ${auditProfile.shortName}.`,
    });
  }
  if (/^CONFIG_SPIRAM_MODE_HEX=y$/m.test(sdkText) && !auditProfile.psramModes.includes('hex')) {
    issues.push({
      severity: 'error',
      code: 'psram-mode-invalid',
      message: `CONFIG_SPIRAM_MODE_HEX=y is unsupported on ${auditProfile.shortName}.`,
    });
  }
  if (auditProfile.cores === 1 && !/^CONFIG_FREERTOS_UNICORE=y$/m.test(sdkText)) {
    issues.push({
      severity: 'error',
      code: 'unicore-mismatch',
      message: `${auditProfile.shortName} is single-core and requires CONFIG_FREERTOS_UNICORE=y.`,
    });
  }
  if (auditProfile.cores > 1 && /^CONFIG_FREERTOS_UNICORE=y$/m.test(sdkText)) {
    issues.push({
      severity: 'warning',
      code: 'unicore-mismatch',
      message: `CONFIG_FREERTOS_UNICORE=y is set on dual-core ${auditProfile.shortName}; second core will be idle.`,
    });
  }

  // Verify protected UART0/USB/SDIO pins are never passed to gpio_config()
  if (boardCArt) {
    const protectedGpios = state.pins.filter(
      (p) =>
        p.peripheral === 'UART0' ||
        p.signal.startsWith('UART0_') ||
        p.peripheral === 'USB' ||
        p.peripheral === 'USB_JTAG' ||
        p.signal.startsWith('USB_') ||
        p.peripheral === 'SDIO' ||
        p.signal.startsWith('HOSTED_') ||
        p.signal.startsWith('SDIO_')
    );
    for (const p of protectedGpios) {
      if (boardCArt.content.includes(`io_conf.pin_bit_mask = (1ULL << GPIO_NUM_${p.gpioNum});`)) {
        issues.push({
          severity: 'error',
          code: 'protected-gpio-config',
          message: `board_init.c calls gpio_config() on protected pin GPIO${p.gpioNum} (${p.signal})`,
        });
      }
    }
  }

  // Check workspace disk drift & USER CODE marker health if workspaceDir is provided
  if (workspaceDir && fs.existsSync(workspaceDir)) {
    const resolvedRoot = path.resolve(workspaceDir);
    for (const art of artifacts) {
      const abs = path.resolve(resolvedRoot, art.path);
      if (!abs.startsWith(resolvedRoot + path.sep)) continue;
      if (!fs.existsSync(abs)) {
        missingFiles.push(art.path);
        continue;
      }
      const disk = fs.readFileSync(abs, 'utf-8');
      if (sha256Hex(disk) === sha256Hex(art.content)) {
        inSyncFiles.push(art.path);
      } else {
        driftedFiles.push(art.path);
      }
      const style = FILE_MARKER_STYLES[art.path];
      if (style) {
        const problems = findUnclosedUserBlocks(disk, style);
        for (const prob of problems) {
          issues.push({
            severity: 'error',
            code: 'user-code-marker',
            message: `${art.path}: ${prob}`,
          });
        }
      }
    }
    if (driftedFiles.length > 0) {
      issues.push({
        severity: 'warning',
        code: 'workspace-drift',
        message: `${driftedFiles.length} workspace file(s) differ from current DB config: ${driftedFiles.join(', ')}`,
      });
    }
    const sdkconfigPath = path.join(resolvedRoot, 'sdkconfig');
    if (fs.existsSync(sdkconfigPath) && sdkText) {
      const diskSdk = fs.readFileSync(sdkconfigPath, 'utf-8');
      const sdkConflicts = findCriticalSdkconfigConflicts(diskSdk, sdkText);
      if (sdkConflicts.length > 0) {
        issues.push({
          severity: 'error',
          code: 'stale-sdkconfig-conflict',
          message: `Existing sdkconfig conflicts with sdkconfig.defaults (${sdkConflicts.join('; ')}). Regenerate to auto-clear stale sdkconfig, then rebuild.`,
        });
      }
    }
  }

  const ok = !issues.some((i) => i.severity === 'error');
  logger.info('audit', 'Completed project alignment audit', {
    projectId: state.project.id,
    chipTarget: state.project.chipTarget,
    ok,
    issueCount: issues.length,
    inSyncCount: inSyncFiles.length,
    driftedCount: driftedFiles.length,
    missingCount: missingFiles.length,
  });

  return {
    ok,
    projectId: state.project.id,
    chipTarget: state.project.chipTarget,
    boardPreset: state.project.boardPreset,
    checkedFiles: artifacts.length,
    inSyncFiles,
    driftedFiles,
    missingFiles,
    kconfigAdjustments,
    issues,
    auditedAt: new Date().toISOString(),
  };
}

export function loadExistingProjectFiles(workspaceDir: string): Record<string, string> {
  const result: Record<string, string> = {};
  const resolvedRoot = path.resolve(workspaceDir);
  for (const relPath of Object.keys(FILE_MARKER_STYLES)) {
    const abs = path.resolve(resolvedRoot, relPath);
    if (!abs.startsWith(resolvedRoot + path.sep)) continue;
    if (fs.existsSync(abs)) {
      try {
        result[relPath] = fs.readFileSync(abs, 'utf-8');
      } catch {
        // Ignore unreadable file; caller warnings surface issues during sync
      }
    }
  }
  return result;
}

function readManifest(workspaceDir: string): SymphonyManifest | null {
  const manifestPath = path.join(workspaceDir, MANIFEST_FILENAME);
  if (!fs.existsSync(manifestPath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as Partial<SymphonyManifest>;
    if (parsed && parsed.version === 1 && parsed.files && typeof parsed.files === 'object') {
      return parsed as SymphonyManifest;
    }
  } catch {
    logger.warn('codegen', 'Corrupt .symphony-manifest.json ignored; falling back to safe backup mode', {
      workspaceDir,
    });
  }
  return null;
}

function writeFileAtomic(targetPath: string, content: string): void {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.symphony.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmpPath, content, 'utf-8');
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup failure
    }
    throw err;
  }
}

export function writeArtifactsToWorkspace(
  workspaceDir: string,
  state: ProjectFullState,
  preserveUserCode: boolean
): WorkspaceSyncResult {
  const resolvedRoot = path.resolve(workspaceDir);
  const existingFiles = loadExistingProjectFiles(resolvedRoot);
  const prevManifest = readManifest(resolvedRoot);
  const warnings: string[] = [];
  const backedUpFiles: string[] = [];
  const skippedFiles: string[] = [];
  const removedFiles: string[] = [];
  const writtenFiles: string[] = [];
  const changedFiles: string[] = [];
  const unchangedFiles: string[] = [];

  const backupStamp = formatBackupTimestamp();
  const backupRoot = path.join(resolvedRoot, BACKUP_DIRNAME, backupStamp);
  let backupUsed = false;

  const backupExistingFile = (relPath: string, absPath: string) => {
    const dst = path.resolve(backupRoot, relPath);
    if (!dst.startsWith(path.resolve(backupRoot) + path.sep)) return;
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(absPath, dst);
    backedUpFiles.push(relPath);
    backupUsed = true;
  };

  // Validate USER CODE markers before regenerating so corrupted files are never overwritten
  const blockedPaths = new Set<string>();
  if (preserveUserCode) {
    for (const [relPath, style] of Object.entries(FILE_MARKER_STYLES)) {
      const content = existingFiles[relPath];
      if (!content) continue;
      const problems = findUnclosedUserBlocks(content, style);
      if (problems.length > 0) {
        const absPath = path.resolve(resolvedRoot, relPath);
        backupExistingFile(relPath, absPath);
        blockedPaths.add(relPath);
        skippedFiles.push(relPath);
        warnings.push(
          `Skipped overwriting ${relPath} to protect user code (${problems.join('; ')}). Backup saved to ${BACKUP_DIRNAME}/${backupStamp}/${relPath}.`
        );
      }
    }
  }

  const { artifacts, kconfigAdjustments } = buildArtifactsWithMeta(state, existingFiles, preserveUserCode);
  const newManifestFiles: Record<string, { sha256: string }> = {};
  const nextPathSet = new Set(artifacts.map((a) => a.path));

  let prevSdkHash: string | undefined;
  let nextSdkHash: string | undefined;

  for (const art of artifacts) {
    const targetPath = path.resolve(resolvedRoot, art.path);
    if (!targetPath.startsWith(resolvedRoot + path.sep)) {
      throw new Error(`Invalid artifact path: ${art.path}`);
    }

    const nextHash = sha256Hex(art.content);
    if (art.path === 'sdkconfig.defaults') {
      prevSdkHash = prevManifest?.files[art.path]?.sha256;
      nextSdkHash = nextHash;
    }

    if (blockedPaths.has(art.path)) {
      if (prevManifest?.files[art.path]) {
        newManifestFiles[art.path] = prevManifest.files[art.path];
      }
      continue;
    }

    if (fs.existsSync(targetPath)) {
      const diskBytes = fs.readFileSync(targetPath);
      const diskHash = sha256Hex(diskBytes);
      const knownGenHash = prevManifest?.files[art.path]?.sha256;
      // Back up if content is changing AND either:
      //  - file was modified outside our previous manifest hash, OR
      //  - this workspace had no manifest yet (first safe migration), OR
      //  - preserveUserCode was explicitly turned OFF
      const changed = diskHash !== nextHash;
      const modifiedByUser = knownGenHash ? diskHash !== knownGenHash : true;
      if (changed && (modifiedByUser || !preserveUserCode)) {
        backupExistingFile(art.path, targetPath);
      }
      if (!changed) {
        newManifestFiles[art.path] = { sha256: nextHash };
        writtenFiles.push(art.path);
        unchangedFiles.push(art.path);
        continue;
      }
    }

    writeFileAtomic(targetPath, art.content);
    newManifestFiles[art.path] = { sha256: nextHash };
    writtenFiles.push(art.path);
    changedFiles.push(art.path);
  }

  // Safely clean up obsolete generator-owned files that are no longer emitted (never touch user files)
  if (prevManifest) {
    const protectedDirs = new Set([resolvedRoot, path.join(resolvedRoot, 'main'), path.join(resolvedRoot, '.vscode')]);
    for (const [oldRelPath, meta] of Object.entries(prevManifest.files)) {
      if (nextPathSet.has(oldRelPath) || blockedPaths.has(oldRelPath)) continue;
      if (oldRelPath === MANIFEST_FILENAME || oldRelPath.startsWith(`${BACKUP_DIRNAME}/`)) continue;
      const oldAbs = path.resolve(resolvedRoot, oldRelPath);
      if (!oldAbs.startsWith(resolvedRoot + path.sep)) continue;
      if (!fs.existsSync(oldAbs)) continue;

      const diskHash = sha256Hex(fs.readFileSync(oldAbs));
      if (diskHash !== meta.sha256) {
        backupExistingFile(oldRelPath, oldAbs);
        warnings.push(
          `Removed obsolete generated file ${oldRelPath} (backed up local edits to ${BACKUP_DIRNAME}/${backupStamp}/${oldRelPath}).`
        );
      }
      fs.unlinkSync(oldAbs);
      removedFiles.push(oldRelPath);

      // Remove empty parent subdirectories created strictly for removed generated files
      let dir = path.dirname(oldAbs);
      while (dir.startsWith(resolvedRoot + path.sep) && !protectedDirs.has(dir)) {
        try {
          if (fs.readdirSync(dir).length === 0) {
            fs.rmdirSync(dir);
            dir = path.dirname(dir);
          } else {
            break;
          }
        } catch {
          break;
        }
      }
    }
  }

  // Persist manifest atomically so subsequent regenerations accurately detect user edits & removed files
  const nextManifest: SymphonyManifest = {
    version: 1,
    projectId: state.project.id,
    chipTarget: state.project.chipTarget,
    generatedAt: new Date().toISOString(),
    files: newManifestFiles,
  };
  writeFileAtomic(path.join(resolvedRoot, MANIFEST_FILENAME), JSON.stringify(nextManifest, null, 2) + '\n');

  // Detect (and safely back up + clear) stale ESP-IDF sdkconfig when critical hardware keys conflict
  const sdkconfigPath = path.join(resolvedRoot, 'sdkconfig');
  const nextSdkContent = artifacts.find((a) => a.path === 'sdkconfig.defaults')?.content || '';
  let sdkconfigConflicts: string[] = [];
  let clearedStaleSdkconfig = false;
  if (fs.existsSync(sdkconfigPath) && nextSdkContent) {
    try {
      const diskSdk = fs.readFileSync(sdkconfigPath, 'utf-8');
      sdkconfigConflicts = findCriticalSdkconfigConflicts(diskSdk, nextSdkContent);
      if (sdkconfigConflicts.length > 0) {
        backupExistingFile('sdkconfig', sdkconfigPath);
        fs.unlinkSync(sdkconfigPath);
        removedFiles.push('sdkconfig');
        clearedStaleSdkconfig = true;
        warnings.push(
          `Backed up and removed stale sdkconfig because it conflicted with sdkconfig.defaults (${sdkconfigConflicts.join('; ')}). Run "idf.py build" so ESP-IDF regenerates a clean sdkconfig from sdkconfig.defaults.`
        );
      }
    } catch (err) {
      warnings.push(`Could not inspect existing sdkconfig: ${(err as Error).message}`);
    }
  }

  const staleSdkconfig =
    !clearedStaleSdkconfig &&
    fs.existsSync(sdkconfigPath) &&
    Boolean(nextSdkHash) &&
    prevSdkHash !== nextSdkHash;
  if (staleSdkconfig) {
    warnings.push(
      `sdkconfig.defaults changed while an existing sdkconfig is present. Run "idf.py fullclean" (or delete sdkconfig and run "idf.py reconfigure") so updated Kconfig settings take effect.`
    );
  }

  const mainArt = artifacts.find((a) => a.path === 'main/main.c');
  const orphanedUserBlocks = mainArt?.orphanedUserBlocks || [];
  if (orphanedUserBlocks.length > 0) {
    warnings.push(
      `Preserved ${orphanedUserBlocks.length} orphaned USER CODE block(s) inside #if 0 in main/main.c: ${orphanedUserBlocks.join(', ')}.`
    );
  }

  const preservedBlocksCount = artifacts.reduce(
    (sum, a) => sum + (a.preservedUserBlocks || 0),
    0
  );

  logger.info('codegen', 'Wrote generated artifacts to workspace', {
    projectId: state.project.id,
    workspaceDir: resolvedRoot,
    fileCount: writtenFiles.length,
    changedCount: changedFiles.length,
    unchangedCount: unchangedFiles.length,
    removedCount: removedFiles.length,
    backedUpCount: backedUpFiles.length,
    skippedCount: skippedFiles.length,
    preservedBlocksCount,
    orphanedCount: orphanedUserBlocks.length,
    kconfigAdjustmentCount: kconfigAdjustments.length,
    staleSdkconfig,
  });

  return {
    artifacts,
    writtenFiles,
    changedFiles,
    unchangedFiles,
    removedFiles,
    backedUpFiles,
    skippedFiles,
    orphanedUserBlocks,
    preservedBlocksCount,
    kconfigAdjustments,
    staleSdkconfig,
    ...(backupUsed ? { backupDir: `${BACKUP_DIRNAME}/${backupStamp}` } : {}),
    warnings,
  };
}

function parseKconfigValues(text: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const unset = line.match(/^#\s*(CONFIG_[A-Z0-9_]+)\s+is not set$/);
    if (unset) {
      map.set(unset[1], 'n');
      continue;
    }
    const kv = line.match(/^(CONFIG_[A-Z0-9_]+)=(.*)$/);
    if (kv) {
      map.set(kv[1], kv[2].trim().replace(/^"(.*)"$/, '$1'));
    }
  }
  return map;
}

function detectPsramMode(map: Map<string, string>): string {
  if (map.get('CONFIG_SPIRAM') !== 'y') return 'none';
  if (map.get('CONFIG_SPIRAM_MODE_HEX') === 'y') return 'hex';
  if (map.get('CONFIG_SPIRAM_MODE_OCT') === 'y') return 'octal';
  if (map.get('CONFIG_SPIRAM_MODE_QUAD') === 'y') return 'quad';
  return 'enabled';
}

export function findCriticalSdkconfigConflicts(diskSdk: string, defaultsSdk: string): string[] {
  const disk = parseKconfigValues(diskSdk);
  const def = parseKconfigValues(defaultsSdk);
  const conflicts: string[] = [];

  const diskTarget = disk.get('CONFIG_IDF_TARGET');
  const defTarget = def.get('CONFIG_IDF_TARGET');
  if (diskTarget && defTarget && diskTarget !== defTarget) {
    conflicts.push(`CONFIG_IDF_TARGET: disk="${diskTarget}" vs defaults="${defTarget}"`);
  }

  // ESP32-P4 silicon revision & CPU clock (prevents rtc_clk_cpu_freq_mhz_to_config assert at clk.c:105)
  const diskRevLessV3 = disk.get('CONFIG_ESP32P4_SELECTS_REV_LESS_V3') === 'y' ? 'y' : 'n';
  const defRevLessV3 = def.get('CONFIG_ESP32P4_SELECTS_REV_LESS_V3') === 'y' ? 'y' : 'n';
  if (defTarget === 'esp32p4' && diskRevLessV3 !== defRevLessV3) {
    conflicts.push(
      `CONFIG_ESP32P4_SELECTS_REV_LESS_V3: disk=${diskRevLessV3} vs defaults=${defRevLessV3}`
    );
  }

  const diskCpu = disk.get('CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ');
  const defCpu = def.get('CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ');
  if (diskCpu && defCpu && diskCpu !== defCpu) {
    conflicts.push(`CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ: disk=${diskCpu} vs defaults=${defCpu}`);
  }
  if (defRevLessV3 === 'y' && diskCpu === '400') {
    conflicts.push(`ESP32-P4 pre-v3.0 cannot run at 400MHz (clk.c:105 assert crash)`);
  }

  // Flash size & PSRAM configuration (prevents bootloop when PSRAM/Flash differs)
  const diskFlash = disk.get('CONFIG_ESPTOOLPY_FLASHSIZE');
  const defFlash = def.get('CONFIG_ESPTOOLPY_FLASHSIZE');
  if (diskFlash && defFlash && diskFlash !== defFlash) {
    conflicts.push(`CONFIG_ESPTOOLPY_FLASHSIZE: disk=${diskFlash} vs defaults=${defFlash}`);
  }

  const diskPsram = detectPsramMode(disk);
  const defPsram = detectPsramMode(def);
  if (diskPsram !== defPsram) {
    conflicts.push(`PSRAM mode: disk=${diskPsram} vs defaults=${defPsram}`);
  }

  const diskUni = disk.get('CONFIG_FREERTOS_UNICORE') === 'y' ? 'y' : 'n';
  const defUni = def.get('CONFIG_FREERTOS_UNICORE') === 'y' ? 'y' : 'n';
  if (disk.has('CONFIG_FREERTOS_UNICORE') && def.has('CONFIG_FREERTOS_UNICORE') && diskUni !== defUni) {
    conflicts.push(`CONFIG_FREERTOS_UNICORE: disk=${diskUni} vs defaults=${defUni}`);
  }

  return conflicts;
}
