import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';

export const projects = sqliteTable('projects', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  chipTarget: text('chip_target').notNull(), // esp32 | esp32s3 | esp32c3 | esp32c6 | esp32c5 | esp32p4
  boardPreset: text('board_preset').notNull(),
  workspacePath: text('workspace_path').notNull(),
  idfPath: text('idf_path').notNull(),
  flashSizeMb: integer('flash_size_mb').notNull().default(16),
  psramMode: text('psram_mode').notNull().default('octal'),
  updatedAt: text('updated_at').notNull(),
});

export const pinAssignments = sqliteTable('pin_assignments', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  gpioNum: integer('gpio_num').notNull(),
  peripheral: text('peripheral').notNull(),
  signal: text('signal').notNull(),
  userLabel: text('user_label').notNull().default(''),
  ioMode: text('io_mode').notNull(),
  pullMode: text('pull_mode').notNull(),
  driveStrength: integer('drive_strength').notNull().default(2),
  isRtcWakeup: integer('is_rtc_wakeup', { mode: 'boolean' }).notNull().default(false),
});

export const rtosTasks = sqliteTable('rtos_tasks', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  coreAffinity: integer('core_affinity').notNull().default(0), // 0, 1, -1
  stackSize: integer('stack_size').notNull().default(4096),
  priority: integer('priority').notNull().default(3),
  entryFn: text('entry_fn').notNull(),
  isStaticAlloc: integer('is_static_alloc', { mode: 'boolean' }).notNull().default(false),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
});

export const rtosSyncObjects = sqliteTable('rtos_sync_objects', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  type: text('type').notNull(), // queue | mutex | semaphore | event_group
  length: integer('length').notNull().default(10),
  itemSize: integer('item_size').notNull().default(4),
});

export const partitions = sqliteTable('partitions', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  type: text('type').notNull(), // app | data
  subtype: text('subtype').notNull(),
  offsetHex: text('offset_hex').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  flags: text('flags').notNull().default(''),
  orderIndex: integer('order_index').notNull().default(0),
});

export const clockConfigs = sqliteTable('clock_configs', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  xtalMhz: integer('xtal_mhz').notNull().default(40),
  cpuFreqMhz: integer('cpu_freq_mhz').notNull().default(240),
  apbFreqMhz: integer('apb_freq_mhz').notNull().default(80),
  rtcFastSrc: text('rtc_fast_src').notNull().default('RC_FAST_8M'),
  rtcSlowSrc: text('rtc_slow_src').notNull().default('RC_SLOW_150K'),
  flashFreqMhz: integer('flash_freq_mhz').notNull().default(80),
  flashMode: text('flash_mode').notNull().default('dio'),
});

export const dmaChannels = sqliteTable('dma_channels', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  channelIdx: integer('channel_idx').notNull(),
  peripheral: text('peripheral').notNull(),
  direction: text('direction').notNull().default('both'), // tx | rx | both
  priority: integer('priority').notNull().default(2),
});

export const ledcTimers = sqliteTable('ledc_timers', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  timerIdx: integer('timer_idx').notNull(),
  speedMode: text('speed_mode').notNull().default('LOW_SPEED'),
  dutyResolution: integer('duty_resolution').notNull().default(13),
  freqHz: integer('freq_hz').notNull().default(5000),
});

export const ledcChannels = sqliteTable('ledc_channels', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  channelIdx: integer('channel_idx').notNull(),
  timerIdx: integer('timer_idx').notNull(),
  gpioNum: integer('gpio_num').notNull(),
  defaultDuty: integer('default_duty').notNull().default(0),
  hpoint: integer('hpoint').notNull().default(0),
});

export const adcConfigs = sqliteTable('adc_configs', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  unit: text('unit').notNull(), // ADC1 | ADC2
  channel: integer('channel').notNull(),
  gpioNum: integer('gpio_num').notNull(),
  attenuation: text('attenuation').notNull().default('12dB'),
  bitWidth: integer('bit_width').notNull().default(12),
  enableCali: integer('enable_cali', { mode: 'boolean' }).notNull().default(true),
});

export const sleepConfigs = sqliteTable('sleep_configs', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  mode: text('mode').notNull().default('deep'), // light | deep
  wakeupSourcesJson: text('wakeup_sources_json').notNull().default('["timer","ext0"]'),
  batteryMah: integer('battery_mah').notNull().default(2500),
  activeCurrentMa: real('active_current_ma').notNull().default(120),
  sleepCurrentUa: real('sleep_current_ua').notNull().default(10),
  activeMs: integer('active_ms').notNull().default(250),
  sleepMs: integer('sleep_ms').notNull().default(59750),
});

export const kconfigOverrides = sqliteTable('kconfig_overrides', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  key: text('key').notNull(),
  value: text('value').notNull(),
  category: text('category').notNull().default('system'),
});

export const managedComponents = sqliteTable('managed_components', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  registryName: text('registry_name').notNull(),
  versionConstraint: text('version_constraint').notNull(),
});

export const buildLogs = sqliteTable('build_logs', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  command: text('command').notNull(),
  status: text('status').notNull(),
  durationMs: integer('duration_ms').notNull().default(0),
  errorCount: integer('error_count').notNull().default(0),
  outputSnippet: text('output_snippet').notNull().default(''),
  createdAt: text('created_at').notNull(),
});
