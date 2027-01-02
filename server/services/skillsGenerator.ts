import fs from 'fs';
import path from 'path';
import { getChipProfile } from '../chipProfiles/index.ts';
import type {
  GeneratedArtifact,
  ProjectFullState,
  SkillTarget,
} from '../../shared/types.ts';

export const SKILL_TARGET_PATHS: Record<SkillTarget, string> = {
  opensource: '.agents/skills/esp32-symphony/SKILL.md',
  claude: '.claude/skills/esp32-symphony/SKILL.md',
  antigravity: '.agent/skills/esp32-symphony/SKILL.md',
};

const SKILL_TARGET_LABELS: Record<SkillTarget, string> = {
  opensource: 'Open-Source CLI Tools (OpenCode, Codex CLI, Aider, Gemini CLI)',
  claude: 'Claude Code',
  antigravity: 'Antigravity CLI',
};

function sanitizeSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'esp32-project';
}

function sanitizeCIdent(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_]/g, '_');
  return /^[0-9]/.test(clean) ? `_${clean}` : clean;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 && bytes % (1024 * 1024) === 0) {
    return `${bytes / (1024 * 1024)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${bytes} B`;
}

function buildBoardGotchas(
  chipTarget: string,
  boardPreset: string,
  psramMode: string,
  p4RevLessV3: boolean
): string[] {
  const notes: string[] = [];
  if (chipTarget === 'esp32p4') {
    notes.push(
      p4RevLessV3
        ? '**ESP32-P4 pre-v3.0 silicon (`v1.0 / v1.3`) active**: `CONFIG_ESP32P4_SELECTS_REV_LESS_V3=y` caps CPU clock at **360 MHz** (APB **90 MHz**). Never force `400 MHz` in `sdkconfig` — it triggers `assert failed: esp_clk_init clk.c:105`.'
        : '**ESP32-P4 production silicon (`v3.1+`) active**: Supports up to **400 MHz** CPU clock (APB **100 MHz**). If targeting an earlier `v1.0 / v1.3` board (e.g., Waveshare ESP32-P4-NANO), switch Silicon Revision in ESP32 Code Symphony → Project Manager and regenerate.'
    );
    notes.push(
      'ESP32-P4 has **no internal Wi-Fi/BLE radio**; wireless requires `espressif/esp_hosted` + `espressif/esp_wifi_remote` over SDIO to a companion chip (e.g., ESP32-C6-MINI-1).'
    );
    notes.push(
      'Keep first partition (`nvs`) at offset `>= 0x011000` (partition table at `0x10000`) so the ESP-IDF v6.x 2nd-stage bootloader at `0x2000` never overflows.'
    );
    if (boardPreset.toLowerCase().includes('nano')) {
      notes.push(
        'On **Waveshare ESP32-P4-NANO**, the onboard `USER-LED` is a 5V power indicator only — connect an external LED + resistor to your mapped GPIO (e.g., `GPIO32`).'
      );
    }
  } else if (chipTarget === 'esp32s3') {
    notes.push(
      psramMode === 'none'
        ? 'This project is configured for **non-PSRAM** (`CONFIG_SPIRAM` disabled). Do not assume external SPIRAM is available; allocate DMA buffers cleanly in internal SRAM.'
        : `This project enables **${psramMode.toUpperCase()} PSRAM**. Verify your physical module matches (\`R2\` = 2 MB Quad, \`R8\` = 8 MB Octal) to avoid boot loops (\`Failed to init external RAM!\`).`
    );
    notes.push(
      'On `ESP32-S3` DevKitC clones (e.g., YD-ESP32-S3), onboard RGB LEDs are commonly on `GPIO48` or `GPIO38`, while standard blinking LED examples may use an external LED on the mapped `STUDIO_LED_PIN`.'
    );
    notes.push('Avoid using `GPIO35–37` when **Octal PSRAM** is enabled — those pins belong to the internal flash/PSRAM bus.');
  } else if (chipTarget === 'esp32c3') {
    notes.push('**ESP32-C3 ADC2 errata**: ADC2 is unsupported/unreliable in ESP-IDF v5/v6. Always use **ADC1** (`GPIO0–GPIO4`).');
    notes.push('Single-core RISC-V (`CONFIG_FREERTOS_UNICORE=y`): pin all FreeRTOS tasks to Core `0`.');
  } else if (chipTarget === 'esp32c6') {
    notes.push('Supports Wi-Fi 6 (2.4 GHz), BLE 5.3, and IEEE 802.15.4 (Thread/Zigbee). Single-core RISC-V (`CONFIG_FREERTOS_UNICORE=y`) plus an LP RISC-V core.');
    notes.push('EXT1 wakeup on ESP32-C6 uses `ESP_EXT1_WAKEUP_ANY_LOW` (already handled in `board_init.c`).');
  } else if (chipTarget === 'esp32c5') {
    notes.push('**Crystal auto-detection**: ESP-IDF v5.5+/v6.x uses `CONFIG_XTAL_FREQ_AUTO=y` on ESP32-C5 (covers both 40 MHz and 48 MHz crystals automatically).');
    notes.push('Dual-band Wi-Fi 6 (2.4 / 5 GHz), BLE 5.0, and IEEE 802.15.4.');
  } else if (chipTarget === 'esp32') {
    notes.push('`GPIO34–GPIO39` are **input-only** with **no internal pull-up/pull-down** resistors and cannot drive outputs.');
    notes.push('ADC2 cannot be used concurrently while Wi-Fi is active; prefer **ADC1** (`GPIO32–GPIO39`).');
    notes.push('Classic ESP32 defaults **Quad PSRAM** to **40 MHz** for broad WROVER compatibility.');
    notes.push('Only Classic ESP32 supports `LEDC_HIGH_SPEED_MODE`.');
  }
  return notes;
}

function buildSkillsMarkdown(state: ProjectFullState, target: SkillTarget): string {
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
  const board = profile.boards.find((b) => b.name === project.boardPreset || b.id === project.boardPreset) || profile.boards[0];
  const matchedVariant = board?.memoryVariants?.find(
    (v) => v.flashSizeMb === project.flashSizeMb && v.psramMode === project.psramMode
  );
  const kcMap = new Map(kconfigOverrides.map((k) => [k.key, k.value]));

  const p4RevLessV3 = project.chipTarget === 'esp32p4' && kcMap.get('CONFIG_ESP32P4_SELECTS_REV_LESS_V3') === 'y';
  const effectiveCpuMhz = p4RevLessV3 && clockConfig.cpuFreqMhz >= 400 ? 360 : clockConfig.cpuFreqMhz;
  const effectiveApbMhz =
    project.chipTarget === 'esp32p4' ? (effectiveCpuMhz >= 400 ? 100 : 90) : clockConfig.apbFreqMhz;

  const psramDesc =
    !profile.supportsPsram || project.psramMode === 'none'
      ? 'Disabled (None)'
      : `${matchedVariant?.psramSizeMb || board?.psramSizeMb || (project.psramMode === 'hex' ? 32 : project.psramMode === 'octal' ? 8 : 4)} MB (${project.psramMode.toUpperCase()})`;

  let wakeSources: string[] = [];
  try {
    const parsed = JSON.parse(sleepConfig.wakeupSourcesJson);
    if (Array.isArray(parsed)) wakeSources = parsed.filter((s) => typeof s === 'string');
  } catch {
    wakeSources = ['timer'];
  }

  const enabledTasks = rtosTasks.filter((t) => t.enabled);
  const ledOutPin =
    pins.find(
      (p) =>
        p.peripheral === 'GPIO' &&
        ((p.userLabel || '').trim().toUpperCase() === 'LED_OUT' || p.signal === 'LED_OUT') &&
        p.ioMode === 'output'
    ) ||
    pins.find((p) => p.peripheral === 'GPIO' && (p.ioMode === 'output' || p.ioMode === 'input_output'));

  const strappingPins = profile.pins.filter((p) => p.strapping).map((p) => `GPIO${p.gpio}`);
  const flashPsramPins = profile.pins.filter((p) => p.flashPsram).map((p) => `GPIO${p.gpio}`);

  const taskMarkerLines = enabledTasks.map(
    (t) => `- \`main/main.c\`: \`/* USER CODE BEGIN TASK_${sanitizeCIdent(t.name).toUpperCase()} */\` … \`/* USER CODE END TASK_${sanitizeCIdent(t.name).toUpperCase()} */\``
  );

  const gotchas = buildBoardGotchas(project.chipTarget, project.boardPreset, project.psramMode, p4RevLessV3);

  const pinRows =
    pins.length === 0
      ? '_No custom pins mapped yet._'
      : [
          '| GPIO | Signal | Label | Peripheral | Mode | Pull | Drive | RTC Wake |',
          '|------|--------|-------|------------|------|------|-------|----------|',
          ...pins.map(
            (p) =>
              `| \`GPIO${p.gpioNum}\` | \`${p.signal}\` | ${p.userLabel ? `\`${p.userLabel}\`` : '—'} | \`${p.peripheral}\` | \`${p.ioMode}\` | \`${p.pullMode}\` | CAP_${p.driveStrength} | ${p.isRtcWakeup ? 'Yes' : 'No'} |`
          ),
        ].join('\n');

  const partRows =
    partitions.length === 0
      ? '_No partitions defined._'
      : [
          '| Name | Type | SubType | Offset | Size | Flags |',
          '|------|------|---------|--------|------|-------|',
          ...partitions
            .slice()
            .sort((a, b) => a.orderIndex - b.orderIndex)
            .map(
              (p) =>
                `| \`${p.name}\` | \`${p.type}\` | \`${p.subtype}\` | \`${p.offsetHex}\` | ${formatBytes(p.sizeBytes)} | ${p.flags || '—'} |`
            ),
        ].join('\n');

  const taskRows =
    enabledTasks.length === 0
      ? '_No enabled FreeRTOS tasks yet._'
      : [
          '| Task Name | Entry Function | Core | Stack | Priority | Alloc |',
          '|-----------|----------------|------|-------|----------|-------|',
          ...enabledTasks.map(
            (t) =>
              `| \`${t.name}\` | \`${sanitizeCIdent(t.entryFn)}\` | ${profile.cores === 1 ? '0 (unicore)' : t.coreAffinity === -1 ? 'ANY' : t.coreAffinity} | ${t.stackSize} B | ${t.priority} | ${t.isStaticAlloc ? 'Static' : 'Dynamic'} |`
          ),
        ].join('\n');

  const ipcRows =
    rtosSyncObjects.length === 0
      ? '_No IPC synchronization objects configured._'
      : rtosSyncObjects
          .map(
            (s) =>
              `- \`${sanitizeCIdent(s.name)}\` (\`${s.type}\`, length=${s.length}, itemSize=${s.itemSize} B)`
          )
          .join('\n');

  // Dynamic, project-accurate USER CODE snippets
  const ledTaskName = enabledTasks[0]?.name || 'AppTask';
  const ledTaskTag = `TASK_${sanitizeCIdent(ledTaskName).toUpperCase()}`;
  const mainSnippet = ledOutPin
    ? `/* USER CODE BEGIN ${ledTaskTag} */
    int level = 0;
    while (1) {
        level = !level;
        gpio_set_level(STUDIO_LED_PIN, level); // GPIO${ledOutPin.gpioNum}
        ESP_LOGI(TAG, "${ledTaskName}: GPIO%d -> %d", STUDIO_LED_PIN, level);
        vTaskDelay(pdMS_TO_TICKS(500));
    }
/* USER CODE END ${ledTaskTag} */`
    : `/* USER CODE BEGIN ${ledTaskTag} */
    uint32_t tick_count = 0;
    while (1) {
        ESP_LOGI(TAG, "${ledTaskName} heartbeat #%lu (core %d)", (unsigned long)++tick_count, xPortGetCoreID());
        vTaskDelay(pdMS_TO_TICKS(1000));
    }
/* USER CODE END ${ledTaskTag} */`;

  const customInitLines: string[] = [];
  if (adcConfigs.length > 0) {
    const firstAdc = adcConfigs[0];
    const unitHandle = firstAdc.unit === 'ADC1' ? 's_adc1_handle' : 's_adc2_handle';
    customInitLines.push(
      `    // Example: one-shot read from ${firstAdc.unit}_CH${firstAdc.channel} (GPIO${firstAdc.gpioNum})`,
      `    int raw_adc = 0;`,
      `    if (adc_oneshot_read(${unitHandle}, ADC_CHANNEL_${firstAdc.channel}, &raw_adc) == ESP_OK) {`,
      `        ESP_LOGI(TAG, "${firstAdc.unit}_CH${firstAdc.channel} raw=%d", raw_adc);`,
      `    }`
    );
  }
  if (ledcChannels.length > 0) {
    const ch = ledcChannels[0];
    const timer = ledcTimers.find((t) => t.timerIdx === ch.timerIdx);
    const mode =
      profile.features.ledcHighSpeed && timer?.speedMode === 'HIGH_SPEED' ? 'HIGH_SPEED' : 'LOW_SPEED';
    customInitLines.push(
      `    // Example: update LEDC PWM duty on CH${ch.channelIdx} (GPIO${ch.gpioNum})`,
      `    ESP_ERROR_CHECK(ledc_set_duty(LEDC_${mode}_MODE, LEDC_CHANNEL_${ch.channelIdx}, ${ch.defaultDuty}));`,
      `    ESP_ERROR_CHECK(ledc_update_duty(LEDC_${mode}_MODE, LEDC_CHANNEL_${ch.channelIdx}));`
    );
  }
  if (customInitLines.length === 0) {
    customInitLines.push(
      `    // Example: initialize a custom driver after studio_board_init() configures GPIOs/LEDC/ADC`,
      `    ESP_LOGI(TAG, "Custom board init complete on ${profile.shortName}");`
    );
  }

  const rtosSnippet =
    rtosSyncObjects.length > 0
      ? (() => {
          const s = rtosSyncObjects[0];
          const sym = sanitizeCIdent(s.name);
          if (s.type === 'queue') {
            return `/* USER CODE BEGIN CUSTOM_RTOS */
    // Example: queue handle ${sym} (length=${s.length}, itemSize=${s.itemSize} B) is already created above
    uint8_t sample[${Math.max(1, s.itemSize)}] = {0};
    xQueueSend(${sym}, sample, 0);
/* USER CODE END CUSTOM_RTOS */`;
          }
          if (s.type === 'event_group') {
            return `/* USER CODE BEGIN CUSTOM_RTOS */
    // Example: signal bit 0 on ${sym}
    xEventGroupSetBits(${sym}, (1U << 0));
/* USER CODE END CUSTOM_RTOS */`;
          }
          return `/* USER CODE BEGIN CUSTOM_RTOS */
    // Example: semaphore/mutex handle ${sym} is already created above
    if (xSemaphoreTake(${sym}, pdMS_TO_TICKS(100)) == pdTRUE) {
        xSemaphoreGive(${sym});
    }
/* USER CODE END CUSTOM_RTOS */`;
        })()
      : `/* USER CODE BEGIN CUSTOM_RTOS */
    // Example: add custom FreeRTOS software timers or task notifications here
    // Keep task/queue declarations inside USER CODE regions so regeneration never deletes them.
/* USER CODE END CUSTOM_RTOS */`;

  const sleepSnippet =
    sleepConfig.mode === 'deep'
      ? `// Call inside a USER CODE region in main/main.c when ready to enter deep sleep:
// studio_sleep_config_init() has already configured: ${wakeSources.join(', ') || 'none'}
esp_deep_sleep_start();`
      : `// Call inside a USER CODE region in main/main.c when ready to enter light sleep:
// studio_sleep_config_init() has already configured: ${wakeSources.join(', ') || 'none'}
ESP_ERROR_CHECK(esp_light_sleep_start());`;

  const cmakeSnippet = `# USER CODE BEGIN EXTRA_SRCS
list(APPEND STUDIO_EXTRA_SRCS "app_logic.c")
# USER CODE END EXTRA_SRCS

# USER CODE BEGIN EXTRA_REQUIRES
list(APPEND STUDIO_EXTRA_REQS esp_timer)
# USER CODE END EXTRA_REQUIRES`;

  const wirelessSummary = [
    kcMap.get('CONFIG_ESP_WIFI_ENABLED') === 'y' ? 'Wi-Fi' : null,
    kcMap.get('CONFIG_BT_ENABLED') === 'y'
      ? kcMap.get('CONFIG_BT_BLUEDROID_ENABLED') === 'y'
        ? 'Bluetooth (Bluedroid)'
        : 'BLE (NimBLE)'
      : null,
    kcMap.get('CONFIG_IEEE802154_ENABLED') === 'y' ? 'IEEE 802.15.4' : null,
    kcMap.get('CONFIG_OPENTHREAD_ENABLED') === 'y' ? 'OpenThread' : null,
    kcMap.get('CONFIG_ESP_HOSTED_ENABLED') === 'y' ? 'ESP-Hosted' : null,
  ]
    .filter(Boolean)
    .join(', ') || 'None enabled';

  const slug = sanitizeSlug(`esp32-symphony-${project.name}`);
  const targetBanner = `<!-- Generated by ESP32 Code Symphony for ${SKILL_TARGET_LABELS[target]} (${SKILL_TARGET_PATHS[target]}) -->`;

  return `---
name: ${slug}
description: ESP-IDF v5/v6 firmware workflow, USER CODE guardrails, and ${profile.shortName} (${project.boardPreset}) hardware reference for the ${project.name} project generated by ESP32 Code Symphony.
---

${targetBanner}

# ${project.name} — ESP32 Code Symphony Agent Skill

> **Target CLI Profile:** ${SKILL_TARGET_LABELS[target]}  
> **Hardware Target:** \`${profile.displayName}\` (\`${project.chipTarget}\`) · **Board:** \`${project.boardPreset}\`  
> **Minimum ESP-IDF:** \`${profile.recommendedIdfMinVersion}\`

This project is **managed by ESP32 Code Symphony**. Always follow the rules below so user application code stays clean, ESP-IDF idiomatic, and 100% safe across code regenerations.

---

## 1. Project Structure & Ownership

\`\`\`text
${project.name}/
├── CMakeLists.txt            # Root CMake project (# USER CODE BEGIN/END EXTRA_CMAKE)
├── sdkconfig.defaults        # MANAGED — generated Kconfig defaults (DO NOT EDIT)
├── partitions.csv            # MANAGED — custom flash layout (DO NOT EDIT)
├── .symphony-manifest.json   # MANAGED — SHA-256 generator manifest (DO NOT EDIT)
├── .symphony-backup/         # Automatic backups of overwritten local edits
├── .vscode/settings.json     # VS Code ESP-IDF target & clangd hints
├── README.md                 # Project quick-start guide
└── main/
    ├── CMakeLists.txt        # Component registration (# USER CODE BEGIN/END EXTRA_SRCS, EXTRA_REQUIRES)
    ├── idf_component.yml     # MANAGED — ESP Component Registry deps (DO NOT EDIT)
    ├── board_init.h          # Pin & clock macros (/* USER CODE BEGIN/END CUSTOM_DECLS */)
    ├── board_init.c          # GPIO, RTC, LEDC, ADC, Sleep init (/* USER CODE BEGIN/END CUSTOM_INIT */)
    ├── rtos_config.h         # MANAGED — IPC handles & task prototypes (DO NOT EDIT)
    ├── rtos_config.c         # Tasks & IPC setup (/* USER CODE BEGIN/END CUSTOM_RTOS */)
    └── main.c                # Entry point & task loops (/* USER CODE BEGIN/END ... */)
\`\`\`

### Active Configuration Snapshot

| Setting | Value |
|---------|-------|
| Chip Target | \`${project.chipTarget}\` (${profile.architecture}, ${profile.cores} core${profile.cores > 1 ? 's' : ''}${profile.hasLpCore ? ' + LP Core' : ''}) |
| Board Preset | \`${project.boardPreset}\`${matchedVariant ? ` (${matchedVariant.label})` : ''} |
| Flash | ${project.flashSizeMb} MB · \`${clockConfig.flashMode.toUpperCase()}\` @ ${clockConfig.flashFreqMhz} MHz |
| PSRAM | ${psramDesc} |
| CPU / APB Clock | **${effectiveCpuMhz} MHz** / **${effectiveApbMhz} MHz** |
| XTAL | ${clockConfig.xtalMhz} MHz${project.chipTarget === 'esp32c5' ? ' (`CONFIG_XTAL_FREQ_AUTO=y`)' : ''} |
| RTC Fast / Slow | \`${clockConfig.rtcFastSrc}\` / \`${clockConfig.rtcSlowSrc}\` |
| Sleep Mode | \`${sleepConfig.mode.toUpperCase()}\` (wake: ${wakeSources.join(', ') || 'none'}, timer: ${sleepConfig.sleepMs} ms) |
| Wireless / Radio | ${wirelessSummary} |
| Power Management | \`CONFIG_PM_ENABLE=${kcMap.get('CONFIG_PM_ENABLE') === 'y' ? 'y' : 'n'}\` · Tickless Idle: \`${kcMap.get('CONFIG_FREERTOS_USE_TICKLESS_IDLE') === 'y' ? 'y' : 'n'}\` |
| ADC Calibration | \`${profile.adcCaliScheme}\` (${adcConfigs.length} channel${adcConfigs.length === 1 ? '' : 's'} configured) |
| LEDC PWM | ${ledcTimers.length} timer(s), ${ledcChannels.length} channel(s) |
| DMA (planned) | ${dmaChannels.length} / ${profile.dma.totalChannels} (${profile.dma.type.toUpperCase()}) |
| Managed Components | ${managedComponents.length > 0 ? managedComponents.map((c) => `\`${c.registryName}@${c.versionConstraint}\``).join(', ') : 'None'} |

---

## 2. Strict Rules (Never Break the Generator)

1. **ONLY edit application code inside \`USER CODE\` markers.**
   - In C/H files: \`/* USER CODE BEGIN <TAG> */\` … \`/* USER CODE END <TAG> */\`
   - In CMake files: \`# USER CODE BEGIN <TAG>\` … \`# USER CODE END <TAG>\`
2. **Active \`USER CODE\` regions in this project:**
   - \`main/main.c\`: \`INCLUDES\`, \`PRIVATE_DEFS\`, \`PRE_INIT\`, \`APP_MAIN_LOOP\`
${taskMarkerLines.length > 0 ? taskMarkerLines.join('\n') + '\n' : ''}   - \`main/board_init.h\`: \`CUSTOM_DECLS\`
   - \`main/board_init.c\`: \`CUSTOM_INIT\`
   - \`main/rtos_config.c\`: \`CUSTOM_RTOS\`
   - \`CMakeLists.txt\`: \`EXTRA_CMAKE\`
   - \`main/CMakeLists.txt\`: \`EXTRA_SRCS\`, \`EXTRA_REQUIRES\`
3. **NEVER manually edit configuration or generated infrastructure.**
   - Do **NOT** edit \`sdkconfig.defaults\`, \`partitions.csv\`, \`main/idf_component.yml\`, \`main/rtos_config.h\`, \`.symphony-manifest.json\`, or code **outside** \`USER CODE\` markers.
   - To change **pin assignments, user labels, clocks, flash/PSRAM, silicon revision, partition tables, FreeRTOS task creation, LEDC/ADC setup, sleep wake sources, or \`CONFIG_*\` flags**, instruct the user to update them inside **ESP32 Code Symphony** and click **Generate Code**.
4. **Never nest, rename, delete, or leave unclosed \`USER CODE\` markers.**
   - Regenerating preserves all matched marker bodies automatically and rescues orphaned task blocks inside \`#if 0\`.
   - If you ever edit \`sdkconfig\` via \`idf.py menuconfig\` or change \`partitions.csv\` externally, use **Reverse-Sync Import** inside ESP32 Code Symphony so Studio stays the single source of truth.
5. **Follow native ESP-IDF v5.x / v6.x APIs only.**
   - Do **NOT** introduce Arduino (\`setup()\`/\`loop()\`, \`pinMode\`), legacy pre-v5 drivers (e.g., \`driver/adc.h\`), or deprecated Kconfig symbols (\`CONFIG_ESPTOOLPY_MONITOR_BAUD\`, \`CONFIG_ESP_HOSTED_SDIO_SUPPORT\`).
   - Do **NOT** call \`gpio_config()\` on protected \`UART0\`, \`USB-Serial-JTAG\`, \`USB-OTG\`, or \`SDIO/ESP-Hosted\` pins.
   - Add custom \`.c\` source files or extra IDF components strictly inside \`# USER CODE BEGIN EXTRA_SRCS\` / \`EXTRA_REQUIRES\` in \`main/CMakeLists.txt\`.

---

## 3. ESP-IDF Operating Lifecycle (Windows & Linux / macOS)

### A. Detect & Activate Environment

**Windows (PowerShell):**
\`\`\`powershell
if (-not $env:IDF_PATH) {
    $candidates = @(
        Get-Item "C:\\esp\\*\\esp-idf\\export.ps1" -ErrorAction SilentlyContinue
        Get-Item "C:\\Espressif\\frameworks\\esp-idf-*\\export.ps1" -ErrorAction SilentlyContinue
    )
    if ($candidates.Count -gt 0) {
        . $candidates[0].FullName
    } else {
        throw "ESP-IDF not found. Ask the user for their IDF_PATH."
    }
} else {
    . "$env:IDF_PATH\\export.ps1"
}
idf.py --version
\`\`\`

**Windows (CMD):**
\`\`\`bat
if defined IDF_PATH (call "%IDF_PATH%\\export.bat") else (echo Ask user for IDF_PATH & exit /b 1)
idf.py --version
\`\`\`

**Linux / macOS (Bash / Zsh):**
\`\`\`bash
if [ -z "$IDF_PATH" ]; then
  for p in "$HOME/esp/esp-idf" "/opt/esp-idf" "/usr/local/esp-idf"; do
    [ -f "$p/export.sh" ] && export IDF_PATH="$p" && break
  done
fi
[ -f "$IDF_PATH/export.sh" ] && . "$IDF_PATH/export.sh" || { echo "ESP-IDF not found — ask user for IDF_PATH"; exit 1; }
idf.py --version
\`\`\`

Confirm ESP-IDF version meets minimum **\`${profile.recommendedIdfMinVersion}\`**.

### B. Build

\`\`\`bash
# First build or after switching target MCU:
idf.py set-target ${project.chipTarget}

# Incremental build:
idf.py build

# Clean rebuild ONLY after changing PSRAM, flash size, partitions, or ESP32-P4 silicon revision:
idf.py fullclean && idf.py build
\`\`\`

> **Stale \`sdkconfig\` note:** When critical hardware keys change in \`sdkconfig.defaults\`, ESP32 Code Symphony backs up and removes conflicting \`sdkconfig\` automatically. Run \`idf.py build\` so ESP-IDF regenerates a clean \`sdkconfig\`.

### C. Detect Serial Port & Flash

**Windows (PowerShell):**
\`\`\`powershell
[System.IO.Ports.SerialPort]::GetPortNames()
# Optional USB label inspection:
Get-PnpDevice -Class Ports -Status OK | Select-Object FriendlyName
idf.py -p COMx flash
\`\`\`

**Linux:**
\`\`\`bash
ls /dev/ttyUSB* /dev/ttyACM* 2>/dev/null
idf.py -p /dev/ttyACM0 flash
\`\`\`

**macOS:**
\`\`\`bash
ls /dev/cu.usb* /dev/cu.SLAB* 2>/dev/null
idf.py -p /dev/cu.usbmodemXXXX flash
\`\`\`

### D. Non-Interactive Serial Monitor (Agent-Safe — Never Blocks!)

> **IMPORTANT:** Do **NOT** run interactive \`idf.py monitor\` in automated CLI sessions — it blocks waiting for \`Ctrl+]\`. Always capture boot output with a bounded timeout.

**Cross-Platform Python Capture (Windows, Linux, macOS — requires \`pyserial\`, bundled with ESP-IDF Python):**
\`\`\`bash
python - <<'PY'
import sys, time, serial
port = sys.argv[1] if len(sys.argv) > 1 else "COM3"  # Replace with your port
baud = ${kcMap.get('CONFIG_ESP_CONSOLE_UART_BAUDRATE') || '115200'}
duration_s = 12
with serial.Serial(port, baud, timeout=0.5) as ser:
    # Optional clean reset sequence (RTS -> EN)
    ser.dtr = False; ser.rts = True; time.sleep(0.1)
    ser.rts = False
    deadline = time.time() + duration_s
    buf = []
    while time.time() < deadline:
        chunk = ser.read(ser.in_waiting or 1)
        if chunk:
            text = chunk.decode("utf-8", errors="replace")
            buf.append(text)
            sys.stdout.write(text)
            sys.stdout.flush()
    full = "".join(buf)
    bad = [k for k in ("Guru Meditation Error", "abort() was called", "assert failed", "Failed to init external RAM") if k in full]
    if bad:
        print(f"\\n[SERIAL CHECK FAILED] Detected: {', '.join(bad)}", file=sys.stderr)
        sys.exit(1)
    print("\\n[SERIAL CHECK OK] No panic/bootloop patterns detected.")
PY <PORT>
\`\`\`

**Quick Linux/macOS Shell Alternative:**
\`\`\`bash
timeout 12s python3 -m serial.tools.miniterm <PORT> ${kcMap.get('CONFIG_ESP_CONSOLE_UART_BAUDRATE') || '115200'} --raw
\`\`\`

---

## 4. Board & Hardware Reference (${profile.displayName} — ${project.boardPreset})

### Capabilities
- **Architecture:** ${profile.architecture} · **Cores:** ${profile.cores}${profile.hasLpCore ? ` + LP Core (${profile.lpCoreDesc || 'yes'})` : ''} · **Max CPU:** ${profile.maxCpuFreqMhz} MHz
- **Wireless:** ${profile.wireless.summary}
- **Timers / Peripherals:** LEDC ${profile.features.ledcTimers} timers / ${profile.features.ledcChannels} ch (${profile.features.ledcHighSpeed ? 'High + Low speed' : 'Low speed only'}) · RMT ${profile.features.rmtChannels} ch · PCNT ${profile.features.pcntUnits} u
- **Analog / IO:** ADC Cali = \`${profile.adcCaliScheme}\` · Touch = ${profile.features.touch ? 'Yes' : 'No'} · DAC = ${profile.features.dac ? 'Yes' : 'No'}
- **Interfaces:** USB-Serial-JTAG = ${profile.features.usbSerialJtag ? 'Yes' : 'No'} · USB-OTG = ${profile.features.usbOtg ? 'Yes' : 'No'} · MIPI CSI/DSI = ${profile.features.mipiCsi ? 'Yes' : 'No'} · Ethernet MAC = ${profile.features.ethernetMac ? 'Yes' : 'No'}
- **Strapping pins (avoid pulling wrong level at boot):** ${strappingPins.length > 0 ? strappingPins.join(', ') : 'None listed'}
- **Flash / PSRAM bus pins (reserved when active):** ${flashPsramPins.length > 0 ? flashPsramPins.join(', ') : 'None listed'}

### Board-Specific Notes & Gotchas
${gotchas.map((g) => `- ${g}`).join('\n')}

### Mapped Pins
${pinRows}

### Partition Table (\`partitions.csv\`)
${partRows}

### FreeRTOS Tasks & IPC
${taskRows}

${ipcRows}

---

## 5. Ready-to-Use Snippets for \`USER CODE\` Regions

### \`main/main.c\` — Task Body (\`${ledTaskTag}\`)
\`\`\`c
${mainSnippet}
\`\`\`

### \`main/board_init.c\` — Custom Init (\`CUSTOM_INIT\`)
\`\`\`c
/* USER CODE BEGIN CUSTOM_INIT */
${customInitLines.join('\n')}
/* USER CODE END CUSTOM_INIT */
\`\`\`

### \`main/rtos_config.c\` — IPC Usage (\`CUSTOM_RTOS\`)
\`\`\`c
${rtosSnippet}
\`\`\`

### Sleep Entry Helper (ESP-IDF \`esp_sleep.h\`)
\`\`\`c
${sleepSnippet}
\`\`\`

### \`main/CMakeLists.txt\` — Extra Sources & Components
\`\`\`cmake
${cmakeSnippet}
\`\`\`

---

## 6. Clean Implementation Checklist
- [ ] All edits stay strictly inside \`USER CODE BEGIN/END\` markers.
- [ ] Any pin, clock, flash, PSRAM, partition, FreeRTOS task, LEDC/ADC, sleep, or Kconfig change was directed back to **ESP32 Code Symphony** (not hand-edited in \`sdkconfig.defaults\` or \`partitions.csv\`).
- [ ] All driver calls use native **ESP-IDF v5.x / v6.x** headers with \`ESP_ERROR_CHECK\` or explicit \`esp_err_t\` handling.
- [ ] \`idf.py build\` completes with zero errors.
- [ ] Non-interactive serial capture confirms clean boot with zero panics, asserts, PSRAM errors, or unexpected resets.
`;
}

export function generateSkillArtifacts(
  state: ProjectFullState,
  targets: SkillTarget[]
): GeneratedArtifact[] {
  const uniqueTargets = Array.from(new Set(targets)).filter((t): t is SkillTarget =>
    t === 'opensource' || t === 'claude' || t === 'antigravity'
  );
  return uniqueTargets.map((target) => ({
    path: SKILL_TARGET_PATHS[target],
    description: `AI agent skill guide for ${SKILL_TARGET_LABELS[target]}`,
    content: buildSkillsMarkdown(state, target),
  }));
}

export function writeSkillArtifactsToWorkspace(
  workspaceDir: string,
  state: ProjectFullState,
  targets: SkillTarget[],
  backupDirRel?: string
): { installedSkills: string[]; backedUpSkills: string[] } {
  const resolvedRoot = path.resolve(workspaceDir);
  const skillArtifacts = generateSkillArtifacts(state, targets);
  const installedSkills: string[] = [];
  const backedUpSkills: string[] = [];
  let effectiveBackupDir = backupDirRel;

  for (const art of skillArtifacts) {
    const absPath = path.resolve(resolvedRoot, art.path);
    if (!absPath.startsWith(resolvedRoot + path.sep)) {
      throw new Error(`Invalid skill artifact path: ${art.path}`);
    }
    if (fs.existsSync(absPath)) {
      const existing = fs.readFileSync(absPath, 'utf-8');
      if (existing !== art.content) {
        if (!effectiveBackupDir) {
          effectiveBackupDir = path.join('.symphony-backup', new Date().toISOString().replace(/[:.]/g, '-'));
        }
        const dst = path.resolve(resolvedRoot, effectiveBackupDir, art.path);
        if (dst.startsWith(resolvedRoot + path.sep)) {
          fs.mkdirSync(path.dirname(dst), { recursive: true });
          fs.copyFileSync(absPath, dst);
          backedUpSkills.push(art.path);
        }
      }
    }
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    const tmpPath = `${absPath}.symphony.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(tmpPath, art.content, 'utf-8');
      fs.renameSync(tmpPath, absPath);
    } catch (err) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup failure
      }
      throw err;
    }
    installedSkills.push(art.path);
  }

  return { installedSkills, backedUpSkills };
}
