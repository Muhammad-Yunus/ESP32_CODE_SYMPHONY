import { getChipProfile } from '../chipProfiles/index.ts';
import type {
  AdcConfig,
  ClockConfig,
  DmaChannelConfig,
  HardwareWarning,
  KconfigOverride,
  LedcTimerConfig,
  PartitionEntry,
  PinAssignment,
  ProjectRecord,
  ResourceEstimates,
  RtosSyncObject,
  RtosTask,
  SleepConfig,
} from '../../shared/types.ts';

export function computeEstimatesAndWarnings(input: {
  project: ProjectRecord;
  pins: PinAssignment[];
  rtosTasks: RtosTask[];
  rtosSyncObjects: RtosSyncObject[];
  partitions: PartitionEntry[];
  clockConfig: ClockConfig;
  dmaChannels: DmaChannelConfig[];
  ledcTimers?: LedcTimerConfig[];
  adcConfigs: AdcConfig[];
  sleepConfig: SleepConfig;
  kconfigOverrides: KconfigOverride[];
}): { estimates: ResourceEstimates; warnings: HardwareWarning[] } {
  const profile = getChipProfile(input.project.chipTarget);
  const warnings: HardwareWarning[] = [];

  const getKconfig = (key: string) => input.kconfigOverrides.find((k) => k.key === key)?.value;
  const wifiEnabled = profile.wireless.internalRadio && getKconfig('CONFIG_ESP_WIFI_ENABLED') === 'y';
  const bleEnabled = profile.wireless.internalRadio && getKconfig('CONFIG_BT_ENABLED') === 'y';
  const bluedroidOn = bleEnabled && getKconfig('CONFIG_BT_BLUEDROID_ENABLED') === 'y';
  const nimbleOn = bleEnabled && getKconfig('CONFIG_BT_NIMBLE_ENABLED') === 'y';
  const threadEnabled = profile.wireless.ieee802154 && getKconfig('CONFIG_IEEE802154_ENABLED') === 'y';
  const espHostedEnabled =
    profile.wireless.espHostedSupported && getKconfig('CONFIG_ESP_HOSTED_ENABLED') === 'y';

  // Bluetooth stack conflict check
  if (bluedroidOn && nimbleOn) {
    warnings.push({
      id: 'bt-stack-conflict',
      severity: 'error',
      area: 'wireless',
      message: 'CONFIG_BT_BLUEDROID_ENABLED and CONFIG_BT_NIMBLE_ENABLED are mutually exclusive in ESP-IDF. Enable only one.',
    });
  }

  // Unsupported console / wireless / legacy Kconfig symbol checks
  if (!profile.features.usbSerialJtag && getKconfig('CONFIG_ESP_CONSOLE_USB_SERIAL_JTAG') === 'y') {
    warnings.push({
      id: 'kconfig-usb-jtag-unsupported',
      severity: 'warning',
      area: 'clock',
      message: `CONFIG_ESP_CONSOLE_USB_SERIAL_JTAG is unavailable on ${profile.shortName}; generated sdkconfig.defaults will disable it.`,
    });
  }
  if (!profile.wireless.espHostedSupported && getKconfig('CONFIG_ESP_HOSTED_ENABLED') === 'y') {
    warnings.push({
      id: 'kconfig-esp-hosted-unsupported',
      severity: 'warning',
      area: 'wireless',
      message: `CONFIG_ESP_HOSTED_ENABLED is intended for radio-less MCUs (e.g. ESP32-P4); ${profile.shortName} has an internal radio.`,
    });
  }
  if (getKconfig('CONFIG_ESPTOOLPY_MONITOR_BAUD') !== undefined) {
    warnings.push({
      id: 'kconfig-legacy-monitor-baud',
      severity: 'warning',
      area: 'clock',
      message: 'CONFIG_ESPTOOLPY_MONITOR_BAUD was removed in ESP-IDF v5+; codegen normalizes it to CONFIG_ESP_CONSOLE_UART_BAUDRATE.',
    });
  }
  if (getKconfig('CONFIG_ESP_HOSTED_SDIO_SUPPORT') !== undefined) {
    warnings.push({
      id: 'kconfig-legacy-hosted-sdio',
      severity: 'warning',
      area: 'wireless',
      message: 'CONFIG_ESP_HOSTED_SDIO_SUPPORT does not exist in espressif/esp-hosted-mcu; codegen normalizes it to CONFIG_ESP_HOSTED_SDIO_HOST_INTERFACE.',
    });
  }

  // Static Pre-Build DRAM Estimate (actual footprint comes from `idf.py size` after local build)
  const systemOsKb = 48;
  const wifiKb = wifiEnabled ? 58 : 0;
  const lwipKb =
    wifiEnabled || espHostedEnabled
      ? Math.round(Number(getKconfig('CONFIG_LWIP_MAX_SOCKETS') || 10) * 1.8 + 22)
      : 0;
  const bleKb = bleEnabled ? (bluedroidOn ? 78 : 34) : 0;
  const threadKb = threadEnabled ? 28 : 0;
  const tasksKb = Math.round(
    input.rtosTasks.filter((t) => t.enabled).reduce((acc, t) => acc + t.stackSize, 0) / 1024
  );
  const syncKb = Math.ceil(
    input.rtosSyncObjects.reduce((acc, s) => acc + Math.max(64, s.length * Math.max(4, s.itemSize)), 0) / 1024
  );

  const dramBreakdown = [
    { label: 'ESP-IDF / FreeRTOS Kernel (est.)', kb: systemOsKb },
    ...(wifiKb > 0 ? [{ label: 'Wi-Fi Driver & MAC (est.)', kb: wifiKb }] : []),
    ...(lwipKb > 0 ? [{ label: 'LWIP TCP/IP Stack (est.)', kb: lwipKb }] : []),
    ...(bleKb > 0 ? [{ label: bluedroidOn ? 'BT Bluedroid Stack (est.)' : 'BLE NimBLE Stack (est.)', kb: bleKb }] : []),
    ...(threadKb > 0 ? [{ label: 'OpenThread / 802.15.4 (est.)', kb: threadKb }] : []),
    { label: 'FreeRTOS Task Stacks', kb: tasksKb },
    { label: 'IPC Queues & Mutexes (est.)', kb: syncKb },
  ];

  const internalDramUsedKb = dramBreakdown.reduce((s, d) => s + d.kb, 0);
  const internalDramTotalKb = profile.internalDramKb;
  const internalDramFreeKb = Math.max(0, internalDramTotalKb - internalDramUsedKb);
  const dmaCapableUsedKb = Math.round(input.dmaChannels.length * 16 + (wifiEnabled ? 24 : 0));

  if (internalDramUsedKb > internalDramTotalKb * 0.8) {
    warnings.push({
      id: 'mem-dram-high',
      severity: internalDramUsedKb > internalDramTotalKb ? 'error' : 'warning',
      area: 'memory',
      message: `Estimated internal DRAM usage is high (${internalDramUsedKb}KB / ${internalDramTotalKb}KB). Offload buffers to PSRAM or reduce task stacks.`,
    });
  }
  if (dmaCapableUsedKb > profile.internalDramDmaKb * 0.85) {
    warnings.push({
      id: 'mem-dma-cap',
      severity: 'warning',
      area: 'memory',
      message: `Estimated DMA-capable DRAM usage (${dmaCapableUsedKb}KB) is nearing safe margin (${profile.internalDramDmaKb}KB).`,
    });
  }

  // PSRAM Budget
  if (!profile.supportsPsram && input.project.psramMode !== 'none') {
    warnings.push({
      id: 'mem-psram-unsupported',
      severity: 'error',
      area: 'memory',
      message: `${profile.shortName} does not support external PSRAM. Set PSRAM mode to NONE.`,
    });
  } else if (profile.supportsPsram && !profile.psramModes.includes(input.project.psramMode as 'none' | 'quad' | 'octal' | 'hex')) {
    warnings.push({
      id: 'mem-psram-mode-invalid',
      severity: 'error',
      area: 'memory',
      message: `PSRAM mode "${input.project.psramMode.toUpperCase()}" is not supported on ${profile.shortName}. Supported: ${profile.psramModes.join(', ').toUpperCase()}.`,
    });
  }

  const boardPreset = profile.boards.find((b) => b.id === input.project.boardPreset) || profile.boards[0];
  const matchedVariant = boardPreset.memoryVariants?.find(
    (v) => v.flashSizeMb === input.project.flashSizeMb && v.psramMode === input.project.psramMode
  );
  const psramTotalMb =
    !profile.supportsPsram || input.project.psramMode === 'none'
      ? 0
      : matchedVariant?.psramSizeMb ||
        boardPreset.psramSizeMb ||
        (input.project.psramMode === 'hex' ? 32 : input.project.psramMode === 'octal' ? 8 : 4);
  const psramUsedMb =
    psramTotalMb === 0
      ? 0
      : Number(((wifiEnabled ? 0.6 : 0) + (profile.features.mipiDsi ? 4.8 : 1.2) + input.rtosTasks.length * 0.15).toFixed(2));
  const psramFreeMb = Math.max(0, Number((psramTotalMb - psramUsedMb).toFixed(2)));

  // Pinout Guardrails
  for (const pin of input.pins) {
    const cap = profile.pins.find((p) => p.gpio === pin.gpioNum);
    if (!cap) {
      warnings.push({
        id: `pin-unknown-${pin.gpioNum}`,
        severity: 'error',
        area: 'pinout',
        gpioNum: pin.gpioNum,
        message: `GPIO${pin.gpioNum} (${pin.signal}) is not present in the ${profile.shortName} board profile.`,
      });
      continue;
    }

    if (cap.strapping) {
      warnings.push({
        id: `pin-strap-${pin.gpioNum}`,
        severity: 'warning',
        area: 'pinout',
        gpioNum: pin.gpioNum,
        message: `GPIO${pin.gpioNum} (${pin.signal}) is a strapping pin: ${cap.strappingNote}`,
      });
    }
    if (cap.flashPsram && (input.project.psramMode === 'octal' || input.project.psramMode === 'hex')) {
      warnings.push({
        id: `pin-psram-${pin.gpioNum}`,
        severity: 'error',
        area: 'pinout',
        gpioNum: pin.gpioNum,
        message: `GPIO${pin.gpioNum} conflicts with ${input.project.psramMode.toUpperCase()} PSRAM/Flash bus (${cap.flashPsramNote}).`,
      });
    }
    if (cap.adc?.unit === 'ADC2' && pin.signal.startsWith('ADC2') && wifiEnabled) {
      warnings.push({
        id: `pin-adc2-${pin.gpioNum}`,
        severity: 'error',
        area: 'pinout',
        gpioNum: pin.gpioNum,
        message: `GPIO${pin.gpioNum} uses ADC2, which cannot run concurrently while Wi-Fi is active. Move to ADC1.`,
      });
    }
    if (pin.isRtcWakeup && !cap.rtcIo) {
      warnings.push({
        id: `pin-rtc-${pin.gpioNum}`,
        severity: 'warning',
        area: 'sleep',
        gpioNum: pin.gpioNum,
        message: `GPIO${pin.gpioNum} is marked for RTC/LP wake-up but is not RTC IO capable on ${profile.shortName}.`,
      });
    }
    if (cap.inputOnly) {
      if (pin.ioMode === 'output' || pin.ioMode === 'input_output' || pin.ioMode === 'open_drain') {
        warnings.push({
          id: `pin-inputonly-${pin.gpioNum}`,
          severity: 'error',
          area: 'pinout',
          gpioNum: pin.gpioNum,
          message: `GPIO${pin.gpioNum} is input-only hardware on ${profile.shortName}; cannot be driven as output.`,
        });
      }
      if (pin.pullMode !== 'none') {
        warnings.push({
          id: `pin-inputonly-pull-${pin.gpioNum}`,
          severity: 'warning',
          area: 'pinout',
          gpioNum: pin.gpioNum,
          message: `GPIO${pin.gpioNum} lacks internal pull-up/pull-down resistors on ${profile.shortName}; use external resistors.`,
        });
      }
    }
  }

  // ADC checks
  for (const adc of input.adcConfigs) {
    if (adc.unit === 'ADC2' && wifiEnabled) {
      warnings.push({
        id: `adc2-conflict-${adc.channel}`,
        severity: 'error',
        area: 'wireless',
        gpioNum: adc.gpioNum,
        message: `ADC2_CH${adc.channel} (GPIO${adc.gpioNum}) conflicts with active Wi-Fi radio. Switch to ADC1.`,
      });
    }
    if (profile.id === 'esp32c3' && adc.unit === 'ADC2') {
      warnings.push({
        id: `adc2-c3-errata-${adc.channel}`,
        severity: 'warning',
        area: 'pinout',
        gpioNum: adc.gpioNum,
        message: `ESP32-C3 ADC2 (GPIO${adc.gpioNum}) is officially unsupported/unreliable in ESP-IDF v5 due to silicon errata. Prefer ADC1 (GPIO0–4).`,
      });
    }
  }

  // LEDC mode check
  if (input.ledcTimers) {
    for (const t of input.ledcTimers) {
      if (!profile.features.ledcHighSpeed && t.speedMode === 'HIGH_SPEED') {
        warnings.push({
          id: `ledc-hs-${t.timerIdx}`,
          severity: 'error',
          area: 'clock',
          message: `LEDC Timer ${t.timerIdx} uses HIGH_SPEED mode, which only exists on Classic ESP32 (not ${profile.shortName}).`,
        });
      }
    }
  }

  // Sleep wake-up validation per chip silicon
  let wakeSources: string[] = [];
  try {
    const parsed = JSON.parse(input.sleepConfig.wakeupSourcesJson);
    if (Array.isArray(parsed)) wakeSources = parsed.filter((s) => typeof s === 'string');
  } catch {
    warnings.push({
      id: 'sleep-json-invalid',
      severity: 'error',
      area: 'sleep',
      message: 'Sleep wake-up configuration JSON is malformed.',
    });
  }
  if (wakeSources.includes('ext0') && !profile.features.supportsExt0) {
    warnings.push({
      id: 'sleep-ext0-na',
      severity: 'error',
      area: 'sleep',
      message: `EXT0 wake-up is NOT supported on ${profile.shortName}. Use GPIO Deep-Sleep Wakeup instead.`,
    });
  }
  if (wakeSources.includes('ext1') && !profile.features.supportsExt1) {
    warnings.push({
      id: 'sleep-ext1-na',
      severity: 'error',
      area: 'sleep',
      message: `EXT1 wake-up is NOT supported on ${profile.shortName}.`,
    });
  }
  if (wakeSources.includes('touch') && !profile.features.touch) {
    warnings.push({
      id: 'sleep-touch-na',
      severity: 'error',
      area: 'sleep',
      message: `Touch sensor wake-up is NOT supported on ${profile.shortName}.`,
    });
  }
  if (
    input.sleepConfig.mode === 'deep' &&
    wakeSources.includes('gpio_wakeup') &&
    !profile.features.supportsGpioDeepSleepWakeup
  ) {
    warnings.push({
      id: 'sleep-gpio-deep-na',
      severity: 'error',
      area: 'sleep',
      message: `Deep-sleep GPIO wake-up is not supported on ${profile.shortName}. Switch to Light Sleep or use EXT0/EXT1.`,
    });
  }

  // DMA Overflow & Peripheral Support Check
  const dmaChannelsUsed = input.dmaChannels.length;
  const dmaChannelsMax = profile.dma.totalChannels;
  if (dmaChannelsUsed > dmaChannelsMax) {
    warnings.push({
      id: 'dma-overflow',
      severity: 'error',
      area: 'dma',
      message: `${dmaChannelsUsed} DMA channels requested, exceeding ${profile.shortName} limit of ${dmaChannelsMax}.`,
    });
  }
  for (const ch of input.dmaChannels) {
    if (!profile.dma.peripherals.includes(ch.peripheral)) {
      warnings.push({
        id: `dma-periph-${ch.id}`,
        severity: 'error',
        area: 'dma',
        message: `DMA peripheral "${ch.peripheral}" is not supported on ${profile.shortName}.`,
      });
    }
  }

  // Single-core affinity & duplicate C identifier checks
  if (profile.cores === 1) {
    const badTasks = input.rtosTasks.filter((t) => t.coreAffinity === 1);
    if (badTasks.length > 0) {
      warnings.push({
        id: 'rtos-core1-invalid',
        severity: 'error',
        area: 'wireless',
        message: `${profile.shortName} is single-core; tasks ${badTasks.map((t) => t.name).join(', ')} must be pinned to Core 0.`,
      });
    }
  }
  const sanitizeIdent = (raw: string) => {
    const clean = raw.replace(/[^a-zA-Z0-9_]/g, '_');
    return /^[0-9]/.test(clean) ? `_${clean}` : clean;
  };
  const seenTaskNames = new Set<string>();
  const seenEntryFns = new Set<string>();
  for (const t of input.rtosTasks.filter((task) => task.enabled)) {
    const sym = sanitizeIdent(t.name);
    const fn = sanitizeIdent(t.entryFn);
    if (seenTaskNames.has(sym)) {
      warnings.push({
        id: `rtos-dup-task-${sym}`,
        severity: 'error',
        area: 'memory',
        message: `Duplicate FreeRTOS task C identifier "${sym}" detected. Rename to avoid compile errors.`,
      });
    }
    seenTaskNames.add(sym);
    if (seenEntryFns.has(fn)) {
      warnings.push({
        id: `rtos-dup-fn-${fn}`,
        severity: 'error',
        area: 'memory',
        message: `Duplicate FreeRTOS task entry function "${fn}()" detected. Rename to avoid linker errors.`,
      });
    }
    seenEntryFns.add(fn);
  }
  const seenSyncNames = new Set<string>();
  for (const s of input.rtosSyncObjects) {
    const sym = sanitizeIdent(s.name);
    if (seenSyncNames.has(sym)) {
      warnings.push({
        id: `rtos-dup-sync-${sym}`,
        severity: 'error',
        area: 'memory',
        message: `Duplicate FreeRTOS IPC handle "${sym}" detected. Rename to avoid compile errors.`,
      });
    }
    seenSyncNames.add(sym);
  }

  // Clock checks
  if (input.clockConfig.cpuFreqMhz > profile.maxCpuFreqMhz) {
    warnings.push({
      id: 'clock-over',
      severity: 'error',
      area: 'clock',
      message: `CPU frequency ${input.clockConfig.cpuFreqMhz}MHz exceeds ${profile.shortName} max of ${profile.maxCpuFreqMhz}MHz.`,
    });
  } else if (profile.id === 'esp32p4' && input.clockConfig.cpuFreqMhz >= 400) {
    const revLessV3 = getKconfig('CONFIG_ESP32P4_SELECTS_REV_LESS_V3') === 'y';
    warnings.push({
      id: 'clock-p4-rev-v3',
      severity: revLessV3 ? 'error' : 'info',
      area: 'clock',
      message: revLessV3
        ? 'FATAL CONFLICT: 400MHz crashes ESP32-P4 rev < v3.0 at boot (rtc_clk_cpu_freq_mhz_to_config(400) assert at clk.c:105). Codegen auto-clamps to 360MHz while CONFIG_ESP32P4_SELECTS_REV_LESS_V3=y.'
        : 'ESP32-P4 400MHz requires rev v3.x+ silicon (early v1.0/v1.3 boards run safely at 360MHz with CONFIG_ESP32P4_SELECTS_REV_LESS_V3=y).',
    });
  }
  if (!profile.flashFreqOptionsMhz.includes(input.clockConfig.flashFreqMhz)) {
    warnings.push({
      id: 'clock-flash-freq',
      severity: 'warning',
      area: 'clock',
      message: `Flash frequency ${input.clockConfig.flashFreqMhz}MHz is outside standard ${profile.shortName} options (${profile.flashFreqOptionsMhz.join('/')} MHz).`,
    });
  } else if (input.clockConfig.flashFreqMhz >= 120) {
    warnings.push({
      id: 'clock-flash-120m',
      severity: 'warning',
      area: 'clock',
      message: `Flash frequency ${input.clockConfig.flashFreqMhz}MHz can boot-loop on modules not rated for 120MHz timing. Drop to 80MHz if unstable.`,
    });
  }
  if (input.clockConfig.flashMode === 'qio' || input.clockConfig.flashMode === 'qout') {
    warnings.push({
      id: 'clock-flash-qio',
      severity: 'info',
      area: 'clock',
      message: `Flash mode ${input.clockConfig.flashMode.toUpperCase()} requires Quad I/O flash wiring; switch to DIO if the board fails to boot after flashing.`,
    });
  }
  if (input.clockConfig.rtcSlowSrc === 'XTAL_32K') {
    warnings.push({
      id: 'clock-rtc-ext-crys',
      severity: 'warning',
      area: 'clock',
      message: `External 32.768kHz crystal selected (CONFIG_RTC_CLK_SRC_EXT_CRYS=y). Dev boards without a soldered 32kHz crystal stall during boot calibration; prefer internal RC oscillator.`,
    });
  }
  const isRiscV = ['esp32c3', 'esp32c6', 'esp32c5', 'esp32p4'].includes(profile.id);
  if (isRiscV) {
    const lowStackTasks = input.rtosTasks.filter((t) => t.enabled && t.stackSize < 3072);
    if (lowStackTasks.length > 0) {
      warnings.push({
        id: 'rtos-low-stack-riscv',
        severity: 'warning',
        area: 'memory',
        message: `Task(s) ${lowStackTasks.map((t) => `${t.name} (${t.stackSize}B)`).join(', ')} have small stacks on RISC-V (${profile.shortName}). Logging via ESP_LOGI/printf can trigger a stack-overflow reboot loop; recommend >= 4096B.`,
      });
    }
  }

  // Partition alignment, overlap, otadata & bounds checks (4KB data, 64KB app)
  const flashTotalBytes = input.project.flashSizeMb * 1024 * 1024;
  let partitionAlignmentOk = true;
  let flashUsedBytes = 0;

  const ranges: Array<{ name: string; start: number; end: number }> = [];
  for (const part of input.partitions) {
    const offset = parseInt(part.offsetHex, 16);
    const alignReq = part.type === 'app' ? 65536 : 4096;
    if (Number.isNaN(offset) || offset % alignReq !== 0) {
      partitionAlignmentOk = false;
      warnings.push({
        id: `part-align-${part.name}`,
        severity: 'error',
        area: 'partition',
        message: `Partition "${part.name}" offset ${part.offsetHex} is not ${part.type === 'app' ? '64KB' : '4KB'} aligned.`,
      });
    } else if (offset < 0x9000) {
      partitionAlignmentOk = false;
      warnings.push({
        id: `part-reserved-${part.name}`,
        severity: 'error',
        area: 'partition',
        message: `Partition "${part.name}" offset ${part.offsetHex} overlaps bootloader/partition table area (< 0x009000).`,
      });
    }
    if (part.sizeBytes % 4096 !== 0) {
      partitionAlignmentOk = false;
      warnings.push({
        id: `part-size-${part.name}`,
        severity: 'warning',
        area: 'partition',
        message: `Partition "${part.name}" size (${part.sizeBytes}B) should be a multiple of 4KB.`,
      });
    }
    if (!Number.isNaN(offset)) {
      ranges.push({ name: part.name, start: offset, end: offset + part.sizeBytes });
      if (offset + part.sizeBytes > flashTotalBytes) {
        partitionAlignmentOk = false;
        warnings.push({
          id: `part-bounds-${part.name}`,
          severity: 'error',
          area: 'partition',
          message: `Partition "${part.name}" ends at 0x${(offset + part.sizeBytes).toString(16).toUpperCase()}, beyond ${input.project.flashSizeMb}MB flash.`,
        });
      }
    }
    flashUsedBytes += part.sizeBytes;
  }

  // Overlap detection
  ranges.sort((a, b) => a.start - b.start);
  for (let i = 1; i < ranges.length; i++) {
    if (ranges[i].start < ranges[i - 1].end) {
      partitionAlignmentOk = false;
      warnings.push({
        id: `part-overlap-${ranges[i - 1].name}-${ranges[i].name}`,
        severity: 'error',
        area: 'partition',
        message: `Partitions "${ranges[i - 1].name}" and "${ranges[i].name}" overlap (0x${ranges[i].start.toString(16).toUpperCase()} < 0x${ranges[i - 1].end.toString(16).toUpperCase()}).`,
      });
    }
  }

  // Missing otadata check
  const hasOtaApp = input.partitions.some((p) => p.type === 'app' && p.subtype.startsWith('ota_'));
  const hasOtaData = input.partitions.some((p) => p.type === 'data' && p.subtype === 'ota');
  if (hasOtaApp && !hasOtaData) {
    partitionAlignmentOk = false;
    warnings.push({
      id: 'part-missing-otadata',
      severity: 'error',
      area: 'partition',
      message: 'OTA app partition(s) detected without an "otadata" (type=data, subtype=ota, 8KB) partition. Required by ESP-IDF OTA bootloader.',
    });
  }

  // Bootloader slot headroom check (especially critical on ESP32-P4 under ESP-IDF v6.x)
  if (ranges.length > 0) {
    const firstPartStart = ranges[0].start;
    const maxTableOff = Math.floor((firstPartStart - 0x1000) / 0x1000) * 0x1000;
    const bootloaderStart = profile.id === 'esp32' ? 0x1000 : 0x2000;
    const bootloaderSlot = maxTableOff - bootloaderStart;
    if (profile.id === 'esp32p4' && bootloaderSlot < 0x8000) {
      warnings.push({
        id: 'part-p4-bootloader-tight',
        severity: 'warning',
        area: 'partition',
        message: `First partition at 0x${firstPartStart.toString(16).toUpperCase()} leaves only 0x${Math.max(0, bootloaderSlot).toString(16).toUpperCase()} bytes for ESP32-P4 bootloader. Move nvs to >= 0x011000 (partition table @ 0x10000) to avoid IDF v6.x overflow.`,
      });
    }
  }

  if (flashUsedBytes > flashTotalBytes) {
    partitionAlignmentOk = false;
    warnings.push({
      id: 'part-overflow',
      severity: 'error',
      area: 'partition',
      message: `Total partition size (${(flashUsedBytes / (1024 * 1024)).toFixed(2)}MB) exceeds Flash (${input.project.flashSizeMb}MB).`,
    });
  }

  // Battery Life Calculation
  const activeMs = Math.max(1, input.sleepConfig.activeMs);
  const sleepMs = Math.max(0, input.sleepConfig.sleepMs);
  const totalMs = activeMs + sleepMs;
  const sleepMa = input.sleepConfig.sleepCurrentUa / 1000;
  const averageCurrentMa = Number(
    ((activeMs * input.sleepConfig.activeCurrentMa + sleepMs * sleepMa) / totalMs).toFixed(3)
  );
  const batteryHours = averageCurrentMa > 0 ? input.sleepConfig.batteryMah / averageCurrentMa : 0;
  const batteryLifeDays = Math.round(batteryHours / 24);

  return {
    estimates: {
      internalDramTotalKb,
      internalDramUsedKb,
      internalDramFreeKb,
      dmaCapableUsedKb,
      psramTotalMb,
      psramUsedMb,
      psramFreeMb,
      dramBreakdown,
      dmaChannelsUsed,
      dmaChannelsMax,
      batteryLifeDays,
      averageCurrentMa,
      flashUsedBytes,
      flashTotalBytes,
      partitionAlignmentOk,
      isStaticEstimate: true,
    },
    warnings,
  };
}
