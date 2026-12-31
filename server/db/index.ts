import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { eq } from 'drizzle-orm';
import * as schema from './schema.ts';
import { getChipProfile } from '../chipProfiles/index.ts';
import { logger } from '../services/logger.ts';
import type { ChipTarget } from '../../shared/types.ts';

const DB_DIR = path.resolve(process.cwd(), 'server', 'db');
fs.mkdirSync(DB_DIR, { recursive: true });
const DB_PATH = path.join(DB_DIR, 'app.sqlite');

export const DEFAULT_WORKSPACE_ROOT = path.resolve(
  process.env.ESP32_WORKSPACE_ROOT || path.join(os.homedir(), 'esp32-workspaces')
);

/**
 * Re-anchors foreign-OS workspace paths (e.g. a SQLite DB seeded on Linux
 * `/home/appuser/esp32-workspaces/proj` opened on Windows `C:\Users\Asus\esp32-workspaces`).
 * Preserves strict safety by only matching `/esp32-workspaces/<safe-subpath>` without `..`.
 */
export function normalizePortableWorkspacePath(requestedPath: string): string {
  const trimmed = requestedPath.trim();
  if (!trimmed) return trimmed;

  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.join(path.dirname(DEFAULT_WORKSPACE_ROOT), trimmed.slice(2));
  }

  const posix = trimmed.replace(/\\/g, '/');
  const isForeignAbs =
    (process.platform === 'win32' && posix.startsWith('/') && !posix.startsWith('//')) ||
    (process.platform !== 'win32' && /^[a-zA-Z]:\//.test(posix));

  if (isForeignAbs) {
    const marker = '/esp32-workspaces/';
    const idx = posix.toLowerCase().lastIndexOf(marker);
    if (idx >= 0) {
      const rel = posix.slice(idx + marker.length).replace(/^\/+/, '');
      if (rel && !rel.split('/').some((seg) => seg === '..' || seg === '')) {
        return path.join(DEFAULT_WORKSPACE_ROOT, ...rel.split('/'));
      }
    }
  }

  return trimmed;
}

const sqlite = new Database(DB_PATH);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');

export const db = drizzle(sqlite, { schema });

export function initDatabase() {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      chip_target TEXT NOT NULL,
      board_preset TEXT NOT NULL,
      workspace_path TEXT NOT NULL,
      idf_path TEXT NOT NULL,
      flash_size_mb INTEGER NOT NULL DEFAULT 16,
      psram_mode TEXT NOT NULL DEFAULT 'octal',
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pin_assignments (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      gpio_num INTEGER NOT NULL,
      peripheral TEXT NOT NULL,
      signal TEXT NOT NULL,
      user_label TEXT NOT NULL DEFAULT '',
      io_mode TEXT NOT NULL,
      pull_mode TEXT NOT NULL,
      drive_strength INTEGER NOT NULL DEFAULT 2,
      is_rtc_wakeup INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS rtos_tasks (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      core_affinity INTEGER NOT NULL DEFAULT 0,
      stack_size INTEGER NOT NULL DEFAULT 4096,
      priority INTEGER NOT NULL DEFAULT 3,
      entry_fn TEXT NOT NULL,
      is_static_alloc INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS rtos_sync_objects (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      length INTEGER NOT NULL DEFAULT 10,
      item_size INTEGER NOT NULL DEFAULT 4
    );
    CREATE TABLE IF NOT EXISTS partitions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      subtype TEXT NOT NULL,
      offset_hex TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      flags TEXT NOT NULL DEFAULT '',
      order_index INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS clock_configs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      xtal_mhz INTEGER NOT NULL DEFAULT 40,
      cpu_freq_mhz INTEGER NOT NULL DEFAULT 240,
      apb_freq_mhz INTEGER NOT NULL DEFAULT 80,
      rtc_fast_src TEXT NOT NULL DEFAULT 'RC_FAST_8M',
      rtc_slow_src TEXT NOT NULL DEFAULT 'RC_SLOW_150K',
      flash_freq_mhz INTEGER NOT NULL DEFAULT 80,
      flash_mode TEXT NOT NULL DEFAULT 'dio'
    );
    CREATE TABLE IF NOT EXISTS dma_channels (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      channel_idx INTEGER NOT NULL,
      peripheral TEXT NOT NULL,
      direction TEXT NOT NULL DEFAULT 'both',
      priority INTEGER NOT NULL DEFAULT 2
    );
    CREATE TABLE IF NOT EXISTS ledc_timers (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      timer_idx INTEGER NOT NULL,
      speed_mode TEXT NOT NULL DEFAULT 'LOW_SPEED',
      duty_resolution INTEGER NOT NULL DEFAULT 13,
      freq_hz INTEGER NOT NULL DEFAULT 5000
    );
    CREATE TABLE IF NOT EXISTS ledc_channels (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      channel_idx INTEGER NOT NULL,
      timer_idx INTEGER NOT NULL,
      gpio_num INTEGER NOT NULL,
      default_duty INTEGER NOT NULL DEFAULT 0,
      hpoint INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS adc_configs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      unit TEXT NOT NULL,
      channel INTEGER NOT NULL,
      gpio_num INTEGER NOT NULL,
      attenuation TEXT NOT NULL DEFAULT '12dB',
      bit_width INTEGER NOT NULL DEFAULT 12,
      enable_cali INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS sleep_configs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      mode TEXT NOT NULL DEFAULT 'deep',
      wakeup_sources_json TEXT NOT NULL DEFAULT '["timer","ext0"]',
      battery_mah INTEGER NOT NULL DEFAULT 2500,
      active_current_ma REAL NOT NULL DEFAULT 120,
      sleep_current_ua REAL NOT NULL DEFAULT 10,
      active_ms INTEGER NOT NULL DEFAULT 250,
      sleep_ms INTEGER NOT NULL DEFAULT 59750
    );
    CREATE TABLE IF NOT EXISTS kconfig_overrides (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'system'
    );
    CREATE TABLE IF NOT EXISTS managed_components (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      registry_name TEXT NOT NULL,
      version_constraint TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS build_logs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      command TEXT NOT NULL,
      status TEXT NOT NULL,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      error_count INTEGER NOT NULL DEFAULT 0,
      output_snippet TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
  `);

  // Safe idempotent migration for pre-existing SQLite DBs created before user_label was added
  const pinCols = sqlite.prepare('PRAGMA table_info(pin_assignments)').all() as Array<{ name: string }>;
  if (!pinCols.some((c) => c.name === 'user_label')) {
    sqlite.exec("ALTER TABLE pin_assignments ADD COLUMN user_label TEXT NOT NULL DEFAULT ''");
    logger.info('db', 'Migrated pin_assignments table with user_label column');
  }

  // Normalize earlier Blink LED preset rows where LED_OUT was stored in signal instead of user_label
  sqlite.exec(
    "UPDATE pin_assignments SET user_label = 'LED_OUT', signal = 'GPIO' WHERE peripheral = 'GPIO' AND signal = 'LED_OUT' AND user_label = ''"
  );

  // Idempotent Kconfig migrations for deprecated/renamed ESP-IDF v5/v6 symbols
  const hostedMigrated = sqlite
    .prepare(
      `UPDATE kconfig_overrides
       SET key = 'CONFIG_ESP_HOSTED_SDIO_HOST_INTERFACE'
       WHERE key = 'CONFIG_ESP_HOSTED_SDIO_SUPPORT'
         AND NOT EXISTS (
           SELECT 1 FROM kconfig_overrides o2
           WHERE o2.project_id = kconfig_overrides.project_id
             AND o2.key = 'CONFIG_ESP_HOSTED_SDIO_HOST_INTERFACE'
         )`
    )
    .run();
  const hostedRemoved = sqlite
    .prepare("DELETE FROM kconfig_overrides WHERE key = 'CONFIG_ESP_HOSTED_SDIO_SUPPORT'")
    .run();
  if (hostedMigrated.changes > 0 || hostedRemoved.changes > 0) {
    logger.info('db', 'Migrated legacy CONFIG_ESP_HOSTED_SDIO_SUPPORT overrides', {
      renamed: hostedMigrated.changes,
      removedDuplicates: hostedRemoved.changes,
    });
  }

  const baudMigrated = sqlite
    .prepare(
      `UPDATE kconfig_overrides
       SET key = 'CONFIG_ESP_CONSOLE_UART_BAUDRATE'
       WHERE key = 'CONFIG_ESPTOOLPY_MONITOR_BAUD'
         AND NOT EXISTS (
           SELECT 1 FROM kconfig_overrides o2
           WHERE o2.project_id = kconfig_overrides.project_id
             AND o2.key = 'CONFIG_ESP_CONSOLE_UART_BAUDRATE'
         )`
    )
    .run();
  const baudRemoved = sqlite
    .prepare("DELETE FROM kconfig_overrides WHERE key = 'CONFIG_ESPTOOLPY_MONITOR_BAUD'")
    .run();
  if (baudMigrated.changes > 0 || baudRemoved.changes > 0) {
    logger.info('db', 'Migrated deprecated CONFIG_ESPTOOLPY_MONITOR_BAUD overrides', {
      renamed: baudMigrated.changes,
      removedDuplicates: baudRemoved.changes,
    });
  }

  // Idempotent migration: raise template task stacks below 4096 B (ESP_LOGI/printf can overflow 2048–3072 B on RISC-V/IDF v6.x)
  const taskStackMigrated = sqlite
    .prepare(
      "UPDATE rtos_tasks SET stack_size = 4096 WHERE entry_fn IN ('blink_task_entry', 'hello_task_entry', 'idle_daemon_entry', 'display_task_entry') AND stack_size < 4096"
    )
    .run();
  if (taskStackMigrated.changes > 0) {
    logger.info('db', 'Migrated template task stack_size to 4096 bytes', {
      updated: taskStackMigrated.changes,
    });
  }

  // Idempotent migration: raise untouched legacy Studio partition headers (0x9000/0xF000/0x10000 -> 0x11000/0x17000/0x18000)
  // when all remaining partitions start >= 0x20000 so CONFIG_PARTITION_TABLE_OFFSET=0x10000 gives ample bootloader headroom on ESP32-P4/S3/C5/C6/C3.
  const allProjectRows = sqlite.prepare('SELECT id FROM projects').all() as Array<{ id: string }>;
  let migratedPartProjects = 0;
  const txMigrateParts = sqlite.transaction(() => {
    for (const row of allProjectRows) {
      const parts = sqlite
        .prepare('SELECT id, name, offset_hex AS offsetHex, size_bytes AS sizeBytes FROM partitions WHERE project_id = ?')
        .all(row.id) as Array<{ id: string; name: string; offsetHex: string; sizeBytes: number }>;
      const parseOff = (h: string) => parseInt(h, 16);
      const nvs = parts.find((p) => p.name === 'nvs' && parseOff(p.offsetHex) === 0x9000 && p.sizeBytes === 24 * 1024);
      const phy = parts.find((p) => p.name === 'phy_init' && parseOff(p.offsetHex) === 0xf000 && p.sizeBytes === 4 * 1024);
      const ota = parts.find((p) => p.name === 'otadata' && parseOff(p.offsetHex) === 0x10000 && p.sizeBytes === 8 * 1024);
      if (!nvs || !phy || !ota) continue;
      const othersSafe = parts
        .filter((p) => p.id !== nvs.id && p.id !== phy.id && p.id !== ota.id)
        .every((p) => parseOff(p.offsetHex) >= 0x20000);
      if (!othersSafe) continue;
      const updPart = sqlite.prepare('UPDATE partitions SET offset_hex = ? WHERE id = ?');
      updPart.run('0x011000', nvs.id);
      updPart.run('0x017000', phy.id);
      updPart.run('0x018000', ota.id);
      migratedPartProjects++;
    }
  });
  txMigrateParts();
  if (migratedPartProjects > 0) {
    logger.info('db', 'Migrated untouched legacy partition headers to bootloader-safe offsets (table @ 0x10000)', {
      migratedProjects: migratedPartProjects,
    });
  }

  const existing = db.select().from(schema.projects).all();
  if (existing.length > 0) {
    // Re-anchor any foreign-OS workspace paths saved in app.sqlite (e.g. Linux DB opened on Windows)
    for (const proj of existing) {
      const normalized = normalizePortableWorkspacePath(proj.workspacePath);
      if (normalized !== proj.workspacePath) {
        db.update(schema.projects)
          .set({ workspacePath: normalized })
          .where(eq(schema.projects.id, proj.id))
          .run();
        logger.info('db', 'Re-anchored foreign-OS workspacePath to current host', {
          projectId: proj.id,
          from: proj.workspacePath,
          to: normalized,
        });
      }
    }
  }
}

export function uid(): string {
  return crypto.randomUUID();
}

export function buildDefaultPartitions(projectId: string, flashSizeMb: number) {
  // Leaves 0x10000 for the 4KB partition table (0xE000 / 56KB bootloader headroom on 0x2000-offset chips like ESP32-P4/S3/C5/C6/C3)
  // while keeping app partitions aligned at 0x020000.
  const base = [
    { name: 'nvs', type: 'data', subtype: 'nvs', offsetHex: '0x011000', sizeBytes: 24 * 1024, flags: '' },
    { name: 'phy_init', type: 'data', subtype: 'phy', offsetHex: '0x017000', sizeBytes: 4 * 1024, flags: '' },
    { name: 'otadata', type: 'data', subtype: 'ota', offsetHex: '0x018000', sizeBytes: 8 * 1024, flags: '' },
  ];

  if (flashSizeMb <= 2) {
    return [
      ...base,
      { name: 'factory', type: 'app', subtype: 'factory', offsetHex: '0x020000', sizeBytes: 1280 * 1024, flags: '' },
      { name: 'spiffs', type: 'data', subtype: 'spiffs', offsetHex: '0x160000', sizeBytes: 512 * 1024, flags: '' },
    ].map((p, idx) => ({ id: uid(), projectId, ...p, orderIndex: idx }));
  }

  if (flashSizeMb <= 4) {
    return [
      ...base,
      { name: 'factory', type: 'app', subtype: 'factory', offsetHex: '0x020000', sizeBytes: 1536 * 1024, flags: '' },
      { name: 'ota_0', type: 'app', subtype: 'ota_0', offsetHex: '0x1A0000', sizeBytes: 1024 * 1024, flags: '' },
      { name: 'spiffs', type: 'data', subtype: 'spiffs', offsetHex: '0x2A0000', sizeBytes: 512 * 1024, flags: '' },
    ].map((p, idx) => ({ id: uid(), projectId, ...p, orderIndex: idx }));
  }

  const spiffsBytes = flashSizeMb >= 16 ? 2752 * 1024 : 1536 * 1024;
  return [
    ...base,
    { name: 'factory', type: 'app', subtype: 'factory', offsetHex: '0x020000', sizeBytes: 1536 * 1024, flags: '' },
    { name: 'ota_0', type: 'app', subtype: 'ota_0', offsetHex: '0x1A0000', sizeBytes: 2048 * 1024, flags: '' },
    { name: 'ota_1', type: 'app', subtype: 'ota_1', offsetHex: '0x3A0000', sizeBytes: 2048 * 1024, flags: '' },
    { name: 'spiffs', type: 'data', subtype: 'spiffs', offsetHex: '0x5A0000', sizeBytes: spiffsBytes, flags: '' },
  ].map((p, idx) => ({ id: uid(), projectId, ...p, orderIndex: idx }));
}

export function seedDefaultProject(
  chipTarget: ChipTarget,
  name: string,
  boardPresetId?: string,
  customWorkspacePath?: string,
  presetId: string = 'empty',
  memoryOverride?: {
    flashSizeMb?: number;
    psramMode?: 'none' | 'quad' | 'octal' | 'hex';
  }
) {
  const profile = getChipProfile(chipTarget);
  const board = profile.boards.find((b) => b.id === boardPresetId) || profile.boards[0];
  const effectiveFlashSizeMb =
    memoryOverride?.flashSizeMb !== undefined && profile.flashSizeOptionsMb.includes(memoryOverride.flashSizeMb)
      ? memoryOverride.flashSizeMb
      : board.flashSizeMb;
  const effectivePsramMode =
    memoryOverride?.psramMode !== undefined &&
    profile.psramModes.includes(memoryOverride.psramMode) &&
    (profile.supportsPsram || memoryOverride.psramMode === 'none')
      ? memoryOverride.psramMode
      : board.psramMode;
  const projectId = uid();
  const safeName = name.replace(/[^a-zA-Z0-9_-]/g, '_') || `${chipTarget}_project`;
  let workspacePath = customWorkspacePath || path.join(DEFAULT_WORKSPACE_ROOT, safeName);
  if (!customWorkspacePath) {
    const existingPaths = new Set(
      db
        .select({ wp: schema.projects.workspacePath })
        .from(schema.projects)
        .all()
        .map((r) => (process.platform === 'win32' ? r.wp.toLowerCase() : r.wp))
    );
    let suffix = 2;
    while (existingPaths.has(process.platform === 'win32' ? workspacePath.toLowerCase() : workspacePath)) {
      workspacePath = path.join(DEFAULT_WORKSPACE_ROOT, `${safeName}_${suffix++}`);
    }
  }
  const idfPath = process.env.IDF_PATH || '';
  const now = new Date().toISOString();
  const effectivePreset =
    presetId === 'thread_zigbee' && !profile.wireless.ieee802154 ? 'empty' : presetId;

  const defaultRcFast = profile.rcFastMhz === 8 ? 'RC_FAST_8M' : 'RC_FAST_17_5M';
  const defaultRcSlow = profile.rcSlowKhz === 150 ? 'RC_SLOW_150K' : 'RC_SLOW_136K';
  const defaultCpuFreqMhz = chipTarget === 'esp32p4' ? 360 : profile.maxCpuFreqMhz;
  const isDual = profile.cores > 1;
  const baseKconfigs: Array<{ key: string; value: string; category: string }> = [
    { key: 'CONFIG_FREERTOS_HZ', value: '1000', category: 'system' },
    { key: 'CONFIG_FREERTOS_UNICORE', value: profile.cores === 1 ? 'y' : 'n', category: 'system' },
    { key: 'CONFIG_PM_ENABLE', value: 'n', category: 'power' },
    ...(profile.wireless.internalRadio
      ? [
          { key: 'CONFIG_ESP_WIFI_ENABLED', value: 'n', category: 'wireless' },
          { key: 'CONFIG_BT_ENABLED', value: 'n', category: 'wireless' },
        ]
      : []),
    ...(profile.wireless.ieee802154
      ? [{ key: 'CONFIG_IEEE802154_ENABLED', value: 'n', category: 'wireless' }]
      : []),
  ];

  const txSeed = sqlite.transaction(() => {
    db.insert(schema.projects).values({
      id: projectId,
      name: safeName,
      chipTarget,
      boardPreset: board.id,
      workspacePath,
      idfPath,
      flashSizeMb: effectiveFlashSizeMb,
      psramMode: effectivePsramMode,
      updatedAt: now,
    }).run();

    // Core Essentials (always initialized for every project — plain or preset):
    // 1. Standard flash partition table sized for selected Flash variant
    for (const part of buildDefaultPartitions(projectId, effectiveFlashSizeMb)) {
      db.insert(schema.partitions).values(part).run();
    }

    // 2. Real per-chip root oscillator & core clock defaults
    db.insert(schema.clockConfigs).values({
      id: uid(),
      projectId,
      xtalMhz: profile.defaultXtalMhz,
      cpuFreqMhz: defaultCpuFreqMhz,
      apbFreqMhz: profile.apbFreqMhz,
      rtcFastSrc: defaultRcFast,
      rtcSlowSrc: defaultRcSlow,
      flashFreqMhz: 80,
      flashMode: 'dio',
    }).run();

  const kconfigMap = new Map<string, { value: string; category: string }>();
  for (const kc of baseKconfigs) kconfigMap.set(kc.key, { value: kc.value, category: kc.category });
  const setKc = (key: string, value: string, category: string) => kconfigMap.set(key, { value, category });
  if (board.defaultKconfigOverrides) {
    for (const [key, value] of Object.entries(board.defaultKconfigOverrides)) {
      setKc(key, value, 'system');
    }
  }

  const insertPins = (pins: Array<(typeof board.defaultPins)[number] & { userLabel?: string }>) => {
    for (const p of pins) {
      db.insert(schema.pinAssignments).values({ id: uid(), projectId, ...p, userLabel: p.userLabel ?? '' }).run();
    }
  };
  const insertDefaultAdc1 = () => {
    const adcPinDef = profile.pins.find((p) => p.adc?.unit === 'ADC1');
    if (adcPinDef?.adc) {
      db.insert(schema.adcConfigs).values([
        {
          id: uid(),
          projectId,
          unit: 'ADC1',
          channel: adcPinDef.adc.channel,
          gpioNum: adcPinDef.gpio,
          attenuation: '12dB',
          bitWidth: 12,
          enableCali: true,
        },
      ]).run();
    }
  };
  const enableWirelessBase = () => {
    if (profile.wireless.internalRadio) {
      setKc('CONFIG_ESP_WIFI_ENABLED', 'y', 'wireless');
      setKc('CONFIG_LWIP_MAX_SOCKETS', '10', 'lwip');
      setKc('CONFIG_LWIP_TCP_SND_BUF_DEFAULT', '5760', 'lwip');
      setKc('CONFIG_LWIP_TCP_WND_DEFAULT', '5760', 'lwip');
    } else {
      setKc('CONFIG_ESP_HOSTED_ENABLED', 'y', 'wireless');
      setKc('CONFIG_ESP_HOSTED_SDIO_HOST_INTERFACE', 'y', 'wireless');
      setKc('CONFIG_LWIP_MAX_SOCKETS', '16', 'lwip');
      db.insert(schema.managedComponents).values([
        { id: uid(), projectId, registryName: 'espressif/esp_hosted', versionConstraint: '^1.2.0' },
        { id: uid(), projectId, registryName: 'espressif/esp_wifi_remote', versionConstraint: '^0.6.0' },
      ]).run();
    }
  };
  const deepWakeSources = (): string[] => {
    const list = ['timer'];
    if (profile.features.supportsExt0) list.push('ext0');
    else if (profile.features.supportsGpioDeepSleepWakeup) list.push('gpio_wakeup');
    return list;
  };

  let sleepMode: 'light' | 'deep' = 'light';
  let wakeupSources: string[] = [];

  if (effectivePreset === 'blink_led') {
    const isSafeBlinkPin = (gpio: number): boolean => {
      const cap = profile.pins.find((p) => p.gpio === gpio);
      if (!cap) return false;
      if (cap.inputOnly || cap.flashPsram || cap.strapping || cap.usbJtag) return false;
      return !cap.functions.some((fn) => fn.startsWith('UART0'));
    };
    const boardLedcPin = board.defaultPins.find((p) => p.peripheral === 'LEDC')?.gpioNum;
    const ledGpio =
      boardLedcPin !== undefined && isSafeBlinkPin(boardLedcPin)
        ? boardLedcPin
        : profile.pins.find((p) => isSafeBlinkPin(p.gpio))?.gpio ??
          profile.pins.find((p) => !p.inputOnly && !p.flashPsram)?.gpio ??
          0;
    insertPins([
      {
        gpioNum: ledGpio,
        peripheral: 'GPIO',
        signal: 'GPIO',
        userLabel: 'LED_OUT',
        ioMode: 'output',
        pullMode: 'none',
        driveStrength: 2,
        isRtcWakeup: false,
      },
    ]);
    db.insert(schema.rtosTasks).values([
      {
        id: uid(),
        projectId,
        name: 'BlinkTask',
        coreAffinity: 0,
        stackSize: 4096,
        priority: 2,
        entryFn: 'blink_task_entry',
        isStaticAlloc: false,
        enabled: true,
      },
    ]).run();
  } else if (effectivePreset === 'hello_world') {
    db.insert(schema.rtosTasks).values([
      {
        id: uid(),
        projectId,
        name: 'HelloTask',
        coreAffinity: 0,
        stackSize: 4096,
        priority: 2,
        entryFn: 'hello_task_entry',
        isStaticAlloc: false,
        enabled: true,
      },
    ]).run();
  } else if (effectivePreset === 'iot_sensor') {
    insertPins(
      board.defaultPins.filter(
        (p) =>
          p.peripheral === 'I2C0' ||
          p.peripheral === 'ADC1' ||
          (!profile.wireless.internalRadio && p.peripheral === 'SDIO')
      )
    );
    insertDefaultAdc1();
    if (profile.dma.peripherals.includes('ADC')) {
      db.insert(schema.dmaChannels).values({
        id: uid(),
        projectId,
        channelIdx: 0,
        peripheral: 'ADC',
        direction: 'rx',
        priority: 2,
      }).run();
    }
    db.insert(schema.rtosTasks).values([
      { id: uid(), projectId, name: 'SensorTask', coreAffinity: 0, stackSize: 4096, priority: 3, entryFn: 'sensor_task_entry', isStaticAlloc: false, enabled: true },
      { id: uid(), projectId, name: 'NetTask', coreAffinity: isDual ? 1 : 0, stackSize: 8192, priority: 5, entryFn: 'net_task_entry', isStaticAlloc: false, enabled: true },
    ]).run();
    db.insert(schema.rtosSyncObjects).values([
      { id: uid(), projectId, name: 'xSensorQueue', type: 'queue', length: 16, itemSize: 12 },
      { id: uid(), projectId, name: 'xI2cBusMutex', type: 'mutex', length: 1, itemSize: 0 },
    ]).run();
    enableWirelessBase();
    setKc('CONFIG_PM_ENABLE', 'y', 'power');
    setKc('CONFIG_FREERTOS_USE_TICKLESS_IDLE', 'y', 'power');
    if (profile.wireless.internalRadio) {
      db.insert(schema.managedComponents).values({
        id: uid(),
        projectId,
        registryName: 'espressif/cjson',
        versionConstraint: '^1.7.19',
      }).run();
    }
    sleepMode = 'deep';
    wakeupSources = deepWakeSources();
  } else if (effectivePreset === 'wifi_ble') {
    if (!profile.wireless.internalRadio) {
      insertPins(board.defaultPins.filter((p) => p.peripheral === 'SDIO'));
    }
    db.insert(schema.rtosTasks).values([
      { id: uid(), projectId, name: 'NetTask', coreAffinity: isDual ? 1 : 0, stackSize: 8192, priority: 5, entryFn: 'net_task_entry', isStaticAlloc: false, enabled: true },
      { id: uid(), projectId, name: 'IdleDaemon', coreAffinity: isDual ? -1 : 0, stackSize: 4096, priority: 1, entryFn: 'idle_daemon_entry', isStaticAlloc: true, enabled: true },
    ]).run();
    db.insert(schema.rtosSyncObjects).values([
      { id: uid(), projectId, name: 'xNetReadyEvents', type: 'event_group', length: 1, itemSize: 4 },
    ]).run();
    enableWirelessBase();
    if (profile.wireless.internalRadio) {
      setKc('CONFIG_ESP_WIFI_ESPNOW', 'y', 'wireless');
      setKc('CONFIG_BT_ENABLED', 'y', 'wireless');
      setKc('CONFIG_BT_NIMBLE_ENABLED', 'y', 'wireless');
      db.insert(schema.managedComponents).values({
        id: uid(),
        projectId,
        registryName: 'espressif/cjson',
        versionConstraint: '^1.7.19',
      }).run();
    }
  } else if (effectivePreset === 'thread_zigbee') {
    db.insert(schema.rtosTasks).values([
      { id: uid(), projectId, name: 'ThreadTask', coreAffinity: 0, stackSize: 8192, priority: 5, entryFn: 'thread_task_entry', isStaticAlloc: false, enabled: true },
      { id: uid(), projectId, name: 'IdleDaemon', coreAffinity: 0, stackSize: 4096, priority: 1, entryFn: 'idle_daemon_entry', isStaticAlloc: true, enabled: true },
    ]).run();
    db.insert(schema.rtosSyncObjects).values([
      { id: uid(), projectId, name: 'xNetReadyEvents', type: 'event_group', length: 1, itemSize: 4 },
    ]).run();
    setKc('CONFIG_IEEE802154_ENABLED', 'y', 'wireless');
    setKc('CONFIG_BT_ENABLED', 'y', 'wireless');
    setKc('CONFIG_BT_NIMBLE_ENABLED', 'y', 'wireless');
    setKc('CONFIG_PM_ENABLE', 'y', 'power');
    setKc('CONFIG_FREERTOS_USE_TICKLESS_IDLE', 'y', 'power');
    sleepMode = 'deep';
    wakeupSources = deepWakeSources();
  } else if (effectivePreset === 'ethernet') {
    insertPins(
      board.defaultPins.filter((p) => p.peripheral === 'EMAC' || p.peripheral === 'SPI2')
    );
    if (profile.dma.peripherals.includes('SPI2')) {
      db.insert(schema.dmaChannels).values({
        id: uid(),
        projectId,
        channelIdx: 0,
        peripheral: 'SPI2',
        direction: 'both',
        priority: 3,
      }).run();
    }
    db.insert(schema.rtosTasks).values([
      { id: uid(), projectId, name: 'NetTask', coreAffinity: isDual ? 1 : 0, stackSize: 8192, priority: 5, entryFn: 'net_task_entry', isStaticAlloc: false, enabled: true },
      { id: uid(), projectId, name: 'IoTask', coreAffinity: 0, stackSize: 4096, priority: 3, entryFn: 'io_task_entry', isStaticAlloc: false, enabled: true },
    ]).run();
    db.insert(schema.rtosSyncObjects).values([
      { id: uid(), projectId, name: 'xNetReadyEvents', type: 'event_group', length: 1, itemSize: 4 },
    ]).run();
    setKc('CONFIG_LWIP_MAX_SOCKETS', '16', 'lwip');
    setKc('CONFIG_LWIP_TCP_SND_BUF_DEFAULT', '5760', 'lwip');
    setKc('CONFIG_LWIP_TCP_WND_DEFAULT', '5760', 'lwip');
    db.insert(schema.managedComponents).values({
      id: uid(),
      projectId,
      registryName: 'espressif/cjson',
      versionConstraint: '^1.7.19',
    }).run();
  } else if (effectivePreset === 'board_demo') {
    insertPins(board.defaultPins);
    db.insert(schema.rtosTasks).values([
      { id: uid(), projectId, name: 'SensorTask', coreAffinity: 0, stackSize: 4096, priority: 3, entryFn: 'sensor_task_entry', isStaticAlloc: false, enabled: true },
      { id: uid(), projectId, name: 'NetTask', coreAffinity: isDual ? 1 : 0, stackSize: 8192, priority: 5, entryFn: 'net_task_entry', isStaticAlloc: false, enabled: true },
      { id: uid(), projectId, name: 'DisplayTask', coreAffinity: 0, stackSize: 4096, priority: 2, entryFn: 'display_task_entry', isStaticAlloc: false, enabled: true },
      { id: uid(), projectId, name: 'IdleDaemon', coreAffinity: isDual ? -1 : 0, stackSize: 4096, priority: 1, entryFn: 'idle_daemon_entry', isStaticAlloc: true, enabled: true },
    ]).run();
    db.insert(schema.rtosSyncObjects).values([
      { id: uid(), projectId, name: 'xSensorQueue', type: 'queue', length: 16, itemSize: 12 },
      { id: uid(), projectId, name: 'xI2cBusMutex', type: 'mutex', length: 1, itemSize: 0 },
      { id: uid(), projectId, name: 'xNetReadyEvents', type: 'event_group', length: 1, itemSize: 4 },
    ]).run();

    const dmaDefaults: Array<{ channelIdx: number; peripheral: string; direction: string; priority: number }> = [];
    if (profile.dma.peripherals.includes('SPI2')) {
      dmaDefaults.push({ channelIdx: 0, peripheral: 'SPI2', direction: 'both', priority: 3 });
    }
    if (profile.dma.peripherals.includes('ADC')) {
      dmaDefaults.push({ channelIdx: 1, peripheral: 'ADC', direction: 'rx', priority: 2 });
    } else if (profile.dma.peripherals.includes('I2S0')) {
      dmaDefaults.push({ channelIdx: 1, peripheral: 'I2S0', direction: 'tx', priority: 2 });
    }
    if (dmaDefaults.length > 0) {
      db.insert(schema.dmaChannels).values(dmaDefaults.map((d) => ({ id: uid(), projectId, ...d }))).run();
    }

    db.insert(schema.ledcTimers).values([
      { id: uid(), projectId, timerIdx: 0, speedMode: profile.features.ledcHighSpeed ? 'HIGH_SPEED' : 'LOW_SPEED', dutyResolution: 13, freqHz: 5000 },
      { id: uid(), projectId, timerIdx: 1, speedMode: 'LOW_SPEED', dutyResolution: 10, freqHz: 20000 },
    ]).run();

    const fallbackLedcPin =
      profile.pins.find((p) => !p.inputOnly && !p.flashPsram && !p.strapping && !p.usbJtag)?.gpio ??
      profile.pins[0]?.gpio ??
      0;
    const ledcPin = board.defaultPins.find((p) => p.peripheral === 'LEDC')?.gpioNum ?? fallbackLedcPin;
    db.insert(schema.ledcChannels).values([
      { id: uid(), projectId, channelIdx: 0, timerIdx: 0, gpioNum: ledcPin, defaultDuty: 4096, hpoint: 0 },
    ]).run();

    insertDefaultAdc1();
    enableWirelessBase();
    if (profile.wireless.internalRadio) {
      setKc('CONFIG_ESP_WIFI_ESPNOW', 'y', 'wireless');
      setKc('CONFIG_BT_ENABLED', 'y', 'wireless');
      setKc('CONFIG_BT_NIMBLE_ENABLED', 'y', 'wireless');
      if (profile.wireless.ieee802154) {
        setKc('CONFIG_IEEE802154_ENABLED', 'y', 'wireless');
      }
      db.insert(schema.managedComponents).values([
        { id: uid(), projectId, registryName: 'espressif/led_strip', versionConstraint: '^3.0.0' },
        { id: uid(), projectId, registryName: 'espressif/cjson', versionConstraint: '^1.7.19' },
      ]).run();
    }
    setKc('CONFIG_PM_ENABLE', 'y', 'power');
    setKc('CONFIG_FREERTOS_USE_TICKLESS_IDLE', 'y', 'power');
    sleepMode = 'deep';
    wakeupSources = deepWakeSources();
  }

  db.insert(schema.sleepConfigs).values({
    id: uid(),
    projectId,
    mode: sleepMode,
    wakeupSourcesJson: JSON.stringify(wakeupSources),
    batteryMah: 2500,
    activeCurrentMa: 120,
    sleepCurrentUa: 10,
    activeMs: 250,
    sleepMs: 59750,
  }).run();

    for (const [key, entry] of kconfigMap.entries()) {
      db.insert(schema.kconfigOverrides).values({
        id: uid(),
        projectId,
        key,
        value: entry.value,
        category: entry.category,
      }).run();
    }
  });
  txSeed();

  logger.info('db', 'Initialized new project', {
    projectId,
    name: safeName,
    chipTarget,
    board: board.id,
    preset: effectivePreset,
    defaultCpuFreqMhz,
    defaultRcSlow,
  });
  return projectId;
}

export function applyChipTargetSwitch(projectId: string, newTarget: ChipTarget, boardPresetId?: string) {
  const prevProj = db.select().from(schema.projects).where(eq(schema.projects.id, projectId)).get();
  const chipChanged = prevProj ? prevProj.chipTarget !== newTarget : true;
  const profile = getChipProfile(newTarget);
  const board = profile.boards.find((b) => b.id === boardPresetId) || profile.boards[0];
  const now = new Date().toISOString();

  const nextDefaultCpuFreq = newTarget === 'esp32p4' ? 360 : profile.maxCpuFreqMhz;
  const txSwitch = sqlite.transaction(() => {
    db.update(schema.projects)
      .set({
        chipTarget: newTarget,
        boardPreset: board.id,
        flashSizeMb: board.flashSizeMb,
        psramMode: board.psramMode,
        updatedAt: now,
      })
      .where(eq(schema.projects.id, projectId))
      .run();

    // Only clear pin assignments if the MCU target silicon actually changed (never inject unsolicited default pins)
    if (chipChanged) {
      db.delete(schema.pinAssignments).where(eq(schema.pinAssignments.projectId, projectId)).run();
    }

    // Lock FreeRTOS tasks to Core 0 on single-core chips
    if (profile.cores === 1) {
      db.update(schema.rtosTasks)
        .set({ coreAffinity: 0 })
        .where(eq(schema.rtosTasks.projectId, projectId))
        .run();
    }

    // Update clock config limits & root oscillators
    const existingClock = db.select().from(schema.clockConfigs).where(eq(schema.clockConfigs.projectId, projectId)).get();
    const nextRtcFast = profile.rcFastMhz === 8 ? 'RC_FAST_8M' : 'RC_FAST_17_5M';
    const nextRtcSlow =
      existingClock?.rtcSlowSrc === 'XTAL_32K'
        ? 'XTAL_32K'
        : profile.rcSlowKhz === 150
        ? 'RC_SLOW_150K'
        : 'RC_SLOW_136K';
    const nextFlashFreq =
      existingClock && profile.flashFreqOptionsMhz.includes(existingClock.flashFreqMhz)
        ? existingClock.flashFreqMhz
        : 80;
    db.update(schema.clockConfigs)
      .set({
        xtalMhz: profile.defaultXtalMhz,
        cpuFreqMhz: nextDefaultCpuFreq,
        apbFreqMhz: profile.apbFreqMhz,
        rtcFastSrc: nextRtcFast,
        rtcSlowSrc: nextRtcSlow,
        flashFreqMhz: nextFlashFreq,
        flashMode: 'dio',
      })
      .where(eq(schema.clockConfigs.projectId, projectId))
      .run();

  // Trim or remove DMA channels incompatible with new target
  const currentDma = db.select().from(schema.dmaChannels).where(eq(schema.dmaChannels.projectId, projectId)).all();
  for (const ch of currentDma) {
    if (ch.channelIdx >= profile.dma.totalChannels || !profile.dma.peripherals.includes(ch.peripheral)) {
      db.delete(schema.dmaChannels).where(eq(schema.dmaChannels.id, ch.id)).run();
    }
  }

  // Reconcile LEDC timers speedMode & channel GPIOs
  const currentTimers = db.select().from(schema.ledcTimers).where(eq(schema.ledcTimers.projectId, projectId)).all();
  for (const t of currentTimers) {
    if (!profile.features.ledcHighSpeed && t.speedMode === 'HIGH_SPEED') {
      db.update(schema.ledcTimers).set({ speedMode: 'LOW_SPEED' }).where(eq(schema.ledcTimers.id, t.id)).run();
    }
  }
  const currentLedcCh = db.select().from(schema.ledcChannels).where(eq(schema.ledcChannels.projectId, projectId)).all();
  const validOutPins = new Set(profile.pins.filter((p) => !p.inputOnly).map((p) => p.gpio));
  const fallbackLedcGpio =
    profile.pins.find((p) => !p.inputOnly && !p.flashPsram && !p.strapping && !p.usbJtag)?.gpio ??
    profile.pins[0]?.gpio ??
    0;
  for (const ch of currentLedcCh) {
    if (ch.channelIdx >= profile.features.ledcChannels) {
      db.delete(schema.ledcChannels).where(eq(schema.ledcChannels.id, ch.id)).run();
    } else if (!validOutPins.has(ch.gpioNum)) {
      db.update(schema.ledcChannels).set({ gpioNum: fallbackLedcGpio }).where(eq(schema.ledcChannels.id, ch.id)).run();
    }
  }

  // Reconcile ADC channels without auto-enabling ADC on empty projects
  if (chipChanged) {
    const currentAdcs = db.select().from(schema.adcConfigs).where(eq(schema.adcConfigs.projectId, projectId)).all();
    for (const a of currentAdcs) {
      const cap = profile.pins.find((p) => p.gpio === a.gpioNum && p.adc?.unit === a.unit && p.adc?.channel === a.channel);
      if (!cap) {
        db.delete(schema.adcConfigs).where(eq(schema.adcConfigs.id, a.id)).run();
      }
    }
  }

  // Reconcile Sleep wake-up sources for target silicon (never force wake sources if empty)
  const existingSleep = db.select().from(schema.sleepConfigs).where(eq(schema.sleepConfigs.projectId, projectId)).get();
  if (existingSleep) {
    let sources: string[] = [];
    try {
      const parsed = JSON.parse(existingSleep.wakeupSourcesJson);
      if (Array.isArray(parsed)) sources = parsed.filter((s) => typeof s === 'string');
    } catch {
      sources = [];
    }
    const filtered = sources.filter((s) => {
      if (s === 'timer') return true;
      if (s === 'ext0') return profile.features.supportsExt0;
      if (s === 'ext1') return profile.features.supportsExt1;
      if (s === 'gpio_wakeup') return profile.features.supportsGpioDeepSleepWakeup;
      if (s === 'touch') return profile.features.touch;
      if (s === 'ulp') return profile.features.supportsUlp;
      return false;
    });
    db.update(schema.sleepConfigs)
      .set({ wakeupSourcesJson: JSON.stringify(filtered) })
      .where(eq(schema.sleepConfigs.id, existingSleep.id))
      .run();
  }

  // Update partitions if flash size shrinks or OTA lacks otadata
  const currentParts = db.select().from(schema.partitions).where(eq(schema.partitions.projectId, projectId)).all();
  const usedBytes = currentParts.reduce((s, p) => s + p.sizeBytes, 0);
  const hasOtaApp = currentParts.some((p) => p.type === 'app' && p.subtype.startsWith('ota_'));
  const hasOtaData = currentParts.some((p) => p.type === 'data' && p.subtype === 'ota');
  if (usedBytes > board.flashSizeMb * 1024 * 1024 || (hasOtaApp && !hasOtaData)) {
    db.delete(schema.partitions).where(eq(schema.partitions.projectId, projectId)).run();
    for (const part of buildDefaultPartitions(projectId, board.flashSizeMb)) {
      db.insert(schema.partitions).values(part).run();
    }
  }

  // Adapt Kconfig overrides accurately for the new chip target without force-enabling radios that were OFF
  const overrides = db.select().from(schema.kconfigOverrides).where(eq(schema.kconfigOverrides.projectId, projectId)).all();
  const upsertKc = (key: string, value: string, category: string) => {
    const found = overrides.find((o) => o.key === key);
    if (found) {
      db.update(schema.kconfigOverrides).set({ value, category }).where(eq(schema.kconfigOverrides.id, found.id)).run();
    } else {
      db.insert(schema.kconfigOverrides).values({ id: uid(), projectId, key, value, category }).run();
    }
  };

  const deleteKc = (key: string) => {
    const found = overrides.find((o) => o.key === key);
    if (found) {
      db.delete(schema.kconfigOverrides).where(eq(schema.kconfigOverrides.id, found.id)).run();
    }
  };

  upsertKc('CONFIG_FREERTOS_UNICORE', profile.cores === 1 ? 'y' : 'n', 'system');
  if (newTarget === 'esp32p4') {
    if (board.defaultKconfigOverrides) {
      for (const [key, value] of Object.entries(board.defaultKconfigOverrides)) {
        upsertKc(key, value, 'system');
      }
    }
  } else {
    deleteKc('CONFIG_ESP32P4_SELECTS_REV_LESS_V3');
  }
  if (!profile.wireless.ieee802154) {
    deleteKc('CONFIG_IEEE802154_ENABLED');
    deleteKc('CONFIG_OPENTHREAD_ENABLED');
    deleteKc('CONFIG_OPENTHREAD_FTD');
  }

  if (!profile.wireless.internalRadio) {
    deleteKc('CONFIG_ESP_WIFI_ENABLED');
    deleteKc('CONFIG_ESP_WIFI_SOFTAP_SUPPORT');
    deleteKc('CONFIG_ESP_WIFI_ESPNOW');
    deleteKc('CONFIG_BT_ENABLED');
    deleteKc('CONFIG_BT_NIMBLE_ENABLED');
    deleteKc('CONFIG_BT_BLUEDROID_ENABLED');
  } else {
    deleteKc('CONFIG_ESP_HOSTED_ENABLED');
    deleteKc('CONFIG_ESP_HOSTED_SDIO_HOST_INTERFACE');
    deleteKc('CONFIG_ESP_WIFI_REMOTE_ENABLED');
  }

    // Remove ESP-Hosted managed components if switching to internal-radio chip
    if (profile.wireless.internalRadio) {
      const comps = db.select().from(schema.managedComponents).where(eq(schema.managedComponents.projectId, projectId)).all();
      for (const c of comps) {
        if (c.registryName === 'espressif/esp_hosted' || c.registryName === 'espressif/esp_wifi_remote') {
          db.delete(schema.managedComponents).where(eq(schema.managedComponents.id, c.id)).run();
        }
      }
    }
  });
  txSwitch();

  logger.info('db', 'Switched project chip target & reconciled peripherals', {
    projectId,
    newTarget,
    board: board.id,
    chipChanged,
    cores: profile.cores,
    defaultCpuFreqMhz: nextDefaultCpuFreq,
  });
}
