export type ChipTarget =
  | 'esp32'
  | 'esp32s3'
  | 'esp32c3'
  | 'esp32c6'
  | 'esp32c5'
  | 'esp32p4';

export type PinIoMode = 'input' | 'output' | 'input_output' | 'open_drain' | 'analog' | 'disabled';
export type PullMode = 'none' | 'pullup' | 'pulldown' | 'pullup_pulldown';
export type DriveStrength = 0 | 1 | 2 | 3; // 0:5mA, 1:10mA, 2:20mA (default), 3:40mA

export type RtosSyncType = 'queue' | 'mutex' | 'semaphore' | 'event_group';
export type PartitionType = 'app' | 'data';
export type DmaDirection = 'tx' | 'rx' | 'both';
export type SleepMode = 'light' | 'deep';
export type KconfigCategory = 'wireless' | 'lwip' | 'power' | 'system' | 'component';

export interface PinCapability {
  gpio: number;
  label: string;
  side: 'left' | 'right';
  order: number;
  rtcIo?: boolean;
  strapping?: boolean;
  strappingNote?: string;
  flashPsram?: boolean;
  flashPsramNote?: string;
  usbJtag?: boolean;
  inputOnly?: boolean;
  adc?: { unit: 'ADC1' | 'ADC2'; channel: number };
  dac?: number;
  touch?: number;
  functions: string[];
  defaultFunction?: string;
  defaultPeripheral?: string;
}

export interface BoardMemoryVariant {
  id: string;
  label: string;
  flashSizeMb: number;
  psramMode: 'none' | 'quad' | 'octal' | 'hex';
  psramSizeMb: number;
  isDefault?: boolean;
  note?: string;
}

export interface BoardPreset {
  id: string;
  name: string;
  chipTarget: ChipTarget;
  module: string;
  flashSizeMb: number;
  psramMode: 'none' | 'quad' | 'octal' | 'hex';
  psramSizeMb: number;
  memoryVariants?: BoardMemoryVariant[];
  defaultKconfigOverrides?: Record<string, string>;
  description: string;
  defaultPins: Array<{
    gpioNum: number;
    peripheral: string;
    signal: string;
    ioMode: PinIoMode;
    pullMode: PullMode;
    driveStrength: DriveStrength;
    isRtcWakeup: boolean;
  }>;
}

export interface ChipProfile {
  id: ChipTarget;
  displayName: string;
  shortName: string;
  architecture: string;
  cores: number;
  hasLpCore: boolean;
  lpCoreDesc?: string;
  maxCpuFreqMhz: number;
  cpuFreqOptions: number[];
  xtalOptionsMhz: number[];
  defaultXtalMhz: number;
  apbFreqMhz: number;
  pllFreqMhz: number;
  pllLabel: string;
  rcFastMhz: number;
  rcSlowKhz: number;
  flashFreqOptionsMhz: number[];
  recommendedIdfMinVersion: string;
  adcCaliScheme: 'line_fitting' | 'curve_fitting';
  internalDramKb: number;
  internalDramDmaKb: number;
  supportsPsram: boolean;
  psramModes: Array<'none' | 'quad' | 'octal' | 'hex'>;
  flashSizeOptionsMb: number[];
  dma: {
    type: 'legacy' | 'gdma';
    label: string;
    totalChannels: number;
    peripherals: string[];
    note: string;
  };
  wireless: {
    internalRadio: boolean;
    wifiGen: 'none' | 'wifi4' | 'wifi6_24' | 'wifi6_dual';
    bluetooth: 'none' | 'bt_classic_ble' | 'ble5';
    ieee802154: boolean;
    espHostedSupported: boolean;
    summary: string;
  };
  features: {
    touch: boolean;
    dac: boolean;
    usbOtg: boolean;
    usbSerialJtag: boolean;
    lcdCam: boolean;
    mipiCsi: boolean;
    mipiDsi: boolean;
    usb2Hs: boolean;
    ethernetMac: boolean;
    h264Ppa: boolean;
    rmtChannels: number;
    pcntUnits: number;
    ledcTimers: number;
    ledcChannels: number;
    ledcHighSpeed: boolean;
    supportsExt0: boolean;
    supportsExt1: boolean;
    supportsGpioDeepSleepWakeup: boolean;
    supportsUlp: boolean;
  };
  defaultTaskCores: number[]; // [0] for single core, [0, 1] for dual core
  defaultBoardPreset: string;
  boards: BoardPreset[];
  pins: PinCapability[];
  peripheralTree: Array<{
    category: string;
    items: Array<{
      id: string;
      label: string;
      color: 'green' | 'yellow' | 'pink' | 'blue' | 'orange' | 'purple';
      supported: boolean;
    }>;
  }>;
}

export interface ProjectRecord {
  id: string;
  name: string;
  chipTarget: ChipTarget;
  boardPreset: string;
  workspacePath: string;
  idfPath: string;
  flashSizeMb: number;
  psramMode: string;
  updatedAt: string;
}

export interface PinAssignment {
  id: string;
  projectId: string;
  gpioNum: number;
  peripheral: string;
  signal: string;
  userLabel?: string;
  ioMode: PinIoMode;
  pullMode: PullMode;
  driveStrength: DriveStrength;
  isRtcWakeup: boolean;
}

export interface RtosTask {
  id: string;
  projectId: string;
  name: string;
  coreAffinity: -1 | 0 | 1;
  stackSize: number;
  priority: number;
  entryFn: string;
  isStaticAlloc: boolean;
  enabled: boolean;
}

export interface RtosSyncObject {
  id: string;
  projectId: string;
  name: string;
  type: RtosSyncType;
  length: number;
  itemSize: number;
}

export interface PartitionEntry {
  id: string;
  projectId: string;
  name: string;
  type: PartitionType;
  subtype: string;
  offsetHex: string;
  sizeBytes: number;
  flags: string;
  orderIndex: number;
}

export interface ClockConfig {
  id: string;
  projectId: string;
  xtalMhz: number;
  cpuFreqMhz: number;
  apbFreqMhz: number;
  rtcFastSrc: string;
  rtcSlowSrc: string;
  flashFreqMhz: number;
  flashMode: string;
}

export interface DmaChannelConfig {
  id: string;
  projectId: string;
  channelIdx: number;
  peripheral: string;
  direction: DmaDirection;
  priority: number;
}

export interface LedcTimerConfig {
  id: string;
  projectId: string;
  timerIdx: number;
  speedMode: string;
  dutyResolution: number;
  freqHz: number;
}

export interface LedcChannelConfig {
  id: string;
  projectId: string;
  channelIdx: number;
  timerIdx: number;
  gpioNum: number;
  defaultDuty: number;
  hpoint: number;
}

export interface AdcConfig {
  id: string;
  projectId: string;
  unit: 'ADC1' | 'ADC2';
  channel: number;
  gpioNum: number;
  attenuation: string;
  bitWidth: number;
  enableCali: boolean;
}

export interface SleepConfig {
  id: string;
  projectId: string;
  mode: SleepMode;
  wakeupSourcesJson: string;
  batteryMah: number;
  activeCurrentMa: number;
  sleepCurrentUa: number;
  activeMs: number;
  sleepMs: number;
}

export interface KconfigOverride {
  id: string;
  projectId: string;
  key: string;
  value: string;
  category: KconfigCategory;
}

export interface ManagedComponent {
  id: string;
  projectId: string;
  registryName: string;
  versionConstraint: string;
}

export interface BuildLogEntry {
  id: string;
  projectId: string;
  command: string;
  status: 'running' | 'success' | 'error' | 'unavailable';
  durationMs: number;
  errorCount: number;
  outputSnippet: string;
  createdAt: string;
}

export interface ProjectFullState {
  project: ProjectRecord;
  pins: PinAssignment[];
  rtosTasks: RtosTask[];
  rtosSyncObjects: RtosSyncObject[];
  partitions: PartitionEntry[];
  clockConfig: ClockConfig;
  dmaChannels: DmaChannelConfig[];
  ledcTimers: LedcTimerConfig[];
  ledcChannels: LedcChannelConfig[];
  adcConfigs: AdcConfig[];
  sleepConfig: SleepConfig;
  kconfigOverrides: KconfigOverride[];
  managedComponents: ManagedComponent[];
  buildLogs: BuildLogEntry[];
  estimates: ResourceEstimates;
  warnings: HardwareWarning[];
}

export interface HardwareWarning {
  id: string;
  severity: 'error' | 'warning' | 'info';
  area: 'pinout' | 'dma' | 'memory' | 'partition' | 'clock' | 'sleep' | 'wireless';
  message: string;
  gpioNum?: number;
}

export interface ResourceEstimates {
  internalDramTotalKb: number;
  internalDramUsedKb: number;
  internalDramFreeKb: number;
  dmaCapableUsedKb: number;
  psramTotalMb: number;
  psramUsedMb: number;
  psramFreeMb: number;
  dramBreakdown: Array<{ label: string; kb: number }>;
  dmaChannelsUsed: number;
  dmaChannelsMax: number;
  batteryLifeDays: number;
  averageCurrentMa: number;
  flashUsedBytes: number;
  flashTotalBytes: number;
  partitionAlignmentOk: boolean;
  isStaticEstimate: true;
}

export interface IdfEnvStatus {
  detected: boolean;
  idfPath: string | null;
  idfPathSource?: 'env' | 'project' | 'none';
  idfVersion: string | null;
  cmakeVersion: string | null;
  platform: string;
  serialPorts: string[];
  workspaceRoot: string;
  reason?: string;
  warnings?: string[];
}

export interface GeneratedArtifact {
  path: string;
  description: string;
  content: string;
  preservedUserBlocks?: number;
  orphanedUserBlocks?: string[];
}

export type SkillTarget = 'opensource' | 'claude' | 'antigravity';

export interface SkillsInstallOptions {
  enabled: boolean;
  targets: SkillTarget[];
}

export interface CompilerDiagnostic {
  file: string;
  line: number;
  col: number;
  severity: 'error' | 'warning' | 'note';
  message: string;
}

export interface WsServerMessage {
  type: 'log' | 'diagnostic' | 'status' | 'progress' | 'state_updated';
  command?: string;
  stream?: 'stdout' | 'stderr' | 'system';
  text?: string;
  diagnostic?: CompilerDiagnostic;
  status?: 'idle' | 'running' | 'success' | 'error' | 'unavailable';
  progress?: number;
  projectId?: string;
  timestamp: string;
}
