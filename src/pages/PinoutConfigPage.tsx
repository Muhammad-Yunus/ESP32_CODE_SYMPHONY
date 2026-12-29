import { useMemo, useState } from 'react';
import {
  Search,
  ChevronDown,
  ChevronRight,
  Cpu,
  AlertTriangle,
  Plus,
  Trash2,
  Package,
  MapPin,
  Sliders,
  LayoutGrid,
  ChevronsUpDown,
} from 'lucide-react';
import { MENUCONFIG_SECTIONS, ALL_MENUCONFIG_ITEMS, type MenuconfigItem } from '../lib/menuconfigCatalog.ts';
import { KconfigControlList } from '../components/KconfigControlList.tsx';
import { PinoutPage } from './PinoutPage.tsx';
import { PeripheralsRtosPage, type SubView as RtosSubView } from './PeripheralsRtosPage.tsx';
import { PowerSleepPage } from './PowerSleepPage.tsx';
import type {
  ChipProfile,
  DriveStrength,
  KconfigCategory,
  PinIoMode,
  ProjectFullState,
  PullMode,
  SleepConfig,
} from '../../shared/types.ts';

interface PinoutConfigPageProps {
  state: ProjectFullState;
  chip: ChipProfile;
  onSavePin: (pin: {
    gpioNum: number;
    peripheral: string;
    signal: string;
    userLabel?: string;
    ioMode: PinIoMode;
    pullMode: PullMode;
    driveStrength: DriveStrength;
    isRtcWakeup: boolean;
  }) => Promise<void>;
  onResetPin: (gpioNum: number) => Promise<void>;
  onSetKconfig: (key: string, value: string, category: KconfigCategory) => Promise<void>;
  onAddComponent: (registryName: string, versionConstraint: string) => Promise<void>;
  onDeleteComponent: (compId: string) => Promise<void>;
  onCreateTask: (body: {
    name: string;
    coreAffinity: number;
    stackSize: number;
    priority: number;
    isStaticAlloc?: boolean;
  }) => Promise<void>;
  onUpdateTask: (taskId: string, body: Record<string, unknown>) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onCreateSync: (body: { name: string; type: string; length: number; itemSize: number }) => Promise<void>;
  onDeleteSync: (syncId: string) => Promise<void>;
  onCreateDma: (body: { channelIdx: number; peripheral: string; direction: string; priority: number }) => Promise<void>;
  onDeleteDma: (dmaId: string) => Promise<void>;
  onCreateLedcTimer: (body: {
    timerIdx: number;
    speedMode: string;
    dutyResolution: number;
    freqHz: number;
  }) => Promise<void>;
  onUpdateLedcTimer: (timerId: string, body: Record<string, unknown>) => Promise<void>;
  onDeleteLedcTimer: (timerId: string) => Promise<void>;
  onCreateLedcChannel: (body: { channelIdx: number; timerIdx: number; gpioNum: number; defaultDuty: number }) => Promise<void>;
  onDeleteLedcChannel: (chId: string) => Promise<void>;
  onCreateAdc: (body: {
    unit: 'ADC1' | 'ADC2';
    channel: number;
    gpioNum: number;
    attenuation: string;
    bitWidth: number;
    enableCali: boolean;
  }) => Promise<void>;
  onUpdateAdc: (adcId: string, body: Record<string, unknown>) => Promise<void>;
  onDeleteAdc: (adcId: string) => Promise<void>;
  onUpdateSleep: (cfg: Omit<SleepConfig, 'id' | 'projectId'>) => Promise<void>;
}

type MainView = 'pinout' | 'config' | 'system';

interface TreeNode {
  id: string;
  label: string;
  badge?: string;
  active?: boolean;
  color: string;
  kind: 'periph' | 'module' | 'kconfig_section' | 'components' | 'custom_kc';
  periphId?: string;
  periphIds?: string[];
  rtosSubView?: RtosSubView;
  kconfigSectionId?: string;
  kconfigKeys?: string[];
  searchKeywords?: string;
}

interface TreeGroup {
  id: string;
  label: string;
  accent: string;
  nodes: TreeNode[];
}

const COLOR_HEX: Record<string, string> = {
  green: 'bg-[#4ADE80]',
  yellow: 'bg-[#FFD600]',
  pink: 'bg-[#FF6B9D]',
  blue: 'bg-[#38BDF8]',
  orange: 'bg-[#FB923C]',
  purple: 'bg-[#A78BFA]',
};

const PERIPH_DRIVER_KEYS: Record<string, string[]> = {
  GPIO: ['CONFIG_GPIO_CTRL_FUNC_IN_IRAM'],
  UART0: ['CONFIG_UART_ISR_IN_IRAM'],
  UART1: ['CONFIG_UART_ISR_IN_IRAM'],
  UART2: ['CONFIG_UART_ISR_IN_IRAM'],
  LP_UART: ['CONFIG_UART_ISR_IN_IRAM'],
  I2C0: ['CONFIG_I2C_ENABLE_SLAVE_DRIVER_VERSION_2'],
  I2C1: ['CONFIG_I2C_ENABLE_SLAVE_DRIVER_VERSION_2'],
  LP_I2C: ['CONFIG_I2C_ENABLE_SLAVE_DRIVER_VERSION_2'],
  SPI2: ['CONFIG_SPI_MASTER_IN_IRAM', 'CONFIG_SPI_SLAVE_IN_IRAM'],
  SPI3: ['CONFIG_SPI_MASTER_IN_IRAM', 'CONFIG_SPI_SLAVE_IN_IRAM'],
  GPTIMER: ['CONFIG_GPTIMER_CTRL_FUNC_IN_IRAM'],
  LEDC: ['CONFIG_LEDC_CTRL_FUNC_IN_IRAM'],
  RMT: ['CONFIG_RMT_ISR_IRAM_SAFE'],
  TWAI: ['CONFIG_TWAI_ISR_IN_IRAM'],
  ADC1: ['CONFIG_ADC_ONESHOT_CTRL_FUNC_IN_IRAM'],
  ADC2: ['CONFIG_ADC_ONESHOT_CTRL_FUNC_IN_IRAM'],
};

const SHARED_DRIVER_FAMILIES: Array<{ family: string; members: string[] }> = [
  { family: 'UART', members: ['UART0', 'UART1', 'UART2', 'LP_UART'] },
  { family: 'I2C', members: ['I2C0', 'I2C1', 'LP_I2C'] },
  { family: 'SPI', members: ['SPI2', 'SPI3'] },
  { family: 'ADC', members: ['ADC1', 'ADC2'] },
];

const REGISTRY_CATALOG = [
  { name: 'espressif/led_strip', version: '^3.0.0', desc: 'RMT/SPI addressable WS2812 LED driver' },
  { name: 'espressif/cjson', version: '^1.7.19', desc: 'Lightweight JSON parser/encoder' },
  { name: 'espressif/mqtt', version: '^1.2.0', desc: 'ESP-MQTT client (required via registry on ESP-IDF v6+)' },
  { name: 'espressif/esp_hosted', version: '^1.2.0', desc: 'External Wi-Fi/BT co-processor over SDIO/SPI (P4)' },
  { name: 'espressif/esp_wifi_remote', version: '^0.6.0', desc: 'Remote esp_wifi API shim for ESP32-P4' },
  { name: 'espressif/esp_matter', version: '^1.2.0', desc: 'Matter SDK over Wi-Fi 6 / Thread' },
  { name: 'espressif/mdns', version: '^1.3.2', desc: 'Multicast DNS service discovery' },
  { name: 'lvgl/lvgl', version: '^9.1.0', desc: 'Embedded graphics UI library' },
];

const COMPONENT_REGEX = /^[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9._-]*$/i;
const KCONFIG_KEY_REGEX = /^CONFIG_[A-Z0-9_]+$/;

function getSectionItems(sectionId: string): MenuconfigItem[] {
  return MENUCONFIG_SECTIONS.find((s) => s.id === sectionId)?.items || [];
}

function getItemsByKeys(keys: string[]): MenuconfigItem[] {
  const keySet = new Set(keys);
  return ALL_MENUCONFIG_ITEMS.filter((i) => keySet.has(i.key));
}

export function PinoutConfigPage(props: PinoutConfigPageProps) {
  const { state, chip, onSavePin, onResetPin, onSetKconfig, onAddComponent, onDeleteComponent } = props;

  const [mainView, setMainView] = useState<MainView>('pinout');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('GPIO');
  const [search, setSearch] = useState('');
  const [jumpGpio, setJumpGpio] = useState<number | null>(null);

  // Collapsible accordion group open state
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    system_core: true,
    analog: false,
    timers: false,
    connectivity: true,
    multimedia: false,
    middleware: true,
  });

  // Custom Kconfig & Component Registry state
  const [customKey, setCustomKey] = useState('');
  const [customVal, setCustomVal] = useState('y');
  const [customKcErr, setCustomKcErr] = useState<string | null>(null);
  const [customPkg, setCustomPkg] = useState('');
  const [customVer, setCustomVer] = useState('^1.0.0');
  const [pkgError, setPkgError] = useState<string | null>(null);

  const overrideMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const o of state.kconfigOverrides) m.set(o.key, o.value);
    return m;
  }, [state.kconfigOverrides]);

  const pinCountFor = (periphIds: string[]) =>
    state.pins.filter((p) => periphIds.includes(p.peripheral)).length;

  const modCountForItems = (items: MenuconfigItem[]) =>
    items.filter((i) => overrideMap.has(i.key) && overrideMap.get(i.key) !== i.defaultValue).length;

  const allPeriphItems = useMemo(
    () => chip.peripheralTree.flatMap((c) => c.items),
    [chip]
  );
  const hasPeriph = (id: string) => allPeriphItems.some((i) => i.id === id);

  // Build exact STM32CubeMX-style collapsible category tree per chip
  const treeGroups: TreeGroup[] = useMemo(() => {
    const pinBadge = (ids: string[]) => {
      const c = pinCountFor(ids);
      return c > 0 ? `${c}` : undefined;
    };

    const sysCoreNodes: TreeNode[] = [
      {
        id: 'GPIO',
        label: 'GPIO Matrix',
        badge: pinBadge(['GPIO']),
        active: pinCountFor(['GPIO']) > 0,
        color: 'green',
        kind: 'periph',
        periphId: 'GPIO',
        periphIds: ['GPIO'],
        kconfigKeys: PERIPH_DRIVER_KEYS.GPIO,
      },
      {
        id: 'DMA_ENGINE',
        label: chip.dma.type === 'gdma' ? 'GDMA Crossbar' : 'Legacy DMA',
        badge: state.dmaChannels.length > 0 ? `${state.dmaChannels.length}` : undefined,
        active: state.dmaChannels.length > 0,
        color: 'blue',
        kind: 'module',
        rtosSubView: 'dma',
        searchKeywords: 'dma gdma crossbar channel',
      },
      {
        id: 'SYS_KCONFIG',
        label: 'SYS (System & WDT)',
        badge: modCountForItems(getSectionItems('system')) > 0 ? `${modCountForItems(getSectionItems('system'))}*` : undefined,
        active: modCountForItems(getSectionItems('system')) > 0,
        color: 'blue',
        kind: 'kconfig_section',
        periphIds: ['SYS'],
        kconfigSectionId: 'system',
      },
      {
        id: 'LOG_KCONFIG',
        label: 'LOG (esp_log)',
        badge: modCountForItems(getSectionItems('log')) > 0 ? `${modCountForItems(getSectionItems('log'))}*` : undefined,
        active: modCountForItems(getSectionItems('log')) > 0,
        color: 'blue',
        kind: 'kconfig_section',
        kconfigSectionId: 'log',
      },
      {
        id: 'PSRAM_KCONFIG',
        label: 'PSRAM (External RAM)',
        badge: chip.supportsPsram && state.project.psramMode !== 'none' ? state.project.psramMode.toUpperCase() : undefined,
        active: chip.supportsPsram && state.project.psramMode !== 'none',
        color: 'blue',
        kind: 'kconfig_section',
        kconfigSectionId: 'spiram',
      },
      {
        id: 'POWER_SLEEP',
        label: 'Power & Sleep (esp_pm)',
        badge: overrideMap.get('CONFIG_PM_ENABLE') === 'y' ? 'DFS' : undefined,
        active: overrideMap.get('CONFIG_PM_ENABLE') === 'y' || modCountForItems(getSectionItems('power_pm')) > 0,
        color: 'orange',
        kind: 'module',
        periphIds: ['RTC'],
        kconfigSectionId: 'power_pm',
      },
      {
        id: 'DRIVERS_KCONFIG',
        label: 'Hardware Drivers (IRAM / ISR)',
        badge: modCountForItems(getSectionItems('drivers')) > 0 ? `${modCountForItems(getSectionItems('drivers'))}*` : undefined,
        active: modCountForItems(getSectionItems('drivers')) > 0,
        color: 'orange',
        kind: 'kconfig_section',
        kconfigSectionId: 'drivers',
        searchKeywords: 'driver iram isr safe uart i2c spi rmt twai ledc gpio gptimer adc',
      },
    ];

    const analogNodes: TreeNode[] = [];
    if (hasPeriph('ADC1') || hasPeriph('ADC2')) {
      const adcIds = ['ADC1', 'ADC2'].filter(hasPeriph);
      analogNodes.push({
        id: 'ADC',
        label: adcIds.join(' / '),
        badge: state.adcConfigs.length > 0 ? `${state.adcConfigs.length}` : pinBadge(adcIds),
        active: state.adcConfigs.length > 0 || pinCountFor(adcIds) > 0,
        color: 'blue',
        kind: 'module',
        rtosSubView: 'adc',
        periphIds: adcIds,
        kconfigKeys: PERIPH_DRIVER_KEYS.ADC1,
      });
    }
    for (const id of ['DAC', 'TOUCH', 'TEMP']) {
      const pItem = allPeriphItems.find((i) => i.id === id);
      if (pItem) {
        analogNodes.push({
          id: pItem.id,
          label: pItem.label,
          badge: pinBadge([pItem.id]),
          active: pinCountFor([pItem.id]) > 0,
          color: pItem.color,
          kind: 'periph',
          periphId: pItem.id,
          periphIds: [pItem.id],
        });
      }
    }

    const timerNodes: TreeNode[] = [];
    if (hasPeriph('LEDC')) {
      timerNodes.push({
        id: 'LEDC',
        label: 'LEDC (PWM)',
        badge: state.ledcChannels.length > 0 ? `${state.ledcChannels.length}` : pinBadge(['LEDC']),
        active: state.ledcChannels.length > 0 || pinCountFor(['LEDC']) > 0,
        color: 'orange',
        kind: 'module',
        rtosSubView: 'ledc',
        periphIds: ['LEDC'],
        kconfigKeys: PERIPH_DRIVER_KEYS.LEDC,
      });
    }
    for (const id of ['MCPWM', 'RMT', 'PCNT', 'GPTIMER']) {
      const pItem = allPeriphItems.find((i) => i.id === id);
      if (pItem) {
        const drvKeys = PERIPH_DRIVER_KEYS[id];
        timerNodes.push({
          id: pItem.id,
          label: pItem.label,
          badge: pinBadge([pItem.id]),
          active: pinCountFor([pItem.id]) > 0,
          color: pItem.color,
          kind: 'periph',
          periphId: pItem.id,
          periphIds: [pItem.id],
          kconfigKeys: drvKeys,
        });
      }
    }

    const connIds = [
      'UART0', 'UART1', 'UART2', 'LP_UART',
      'I2C0', 'I2C1', 'LP_I2C',
      'SPI2', 'SPI3',
      'I2S0', 'I2S1',
      'TWAI', 'SDIO', 'SDMMC', 'EMAC', 'USB', 'USB_JTAG',
    ];
    const connNodes: TreeNode[] = [];
    for (const id of connIds) {
      const pItem = allPeriphItems.find((i) => i.id === id);
      if (pItem) {
        const drvKeys = PERIPH_DRIVER_KEYS[id];
        connNodes.push({
          id: pItem.id,
          label: pItem.label,
          badge: pinBadge([pItem.id]),
          active: pinCountFor([pItem.id]) > 0,
          color: pItem.color,
          kind: 'periph',
          periphId: pItem.id,
          periphIds: [pItem.id],
          kconfigKeys: drvKeys,
        });
      }
    }
    // Wireless radios directly inside Connectivity
    connNodes.push({
      id: 'WIFI',
      label: 'Wi-Fi (esp_wifi)',
      badge: overrideMap.get('CONFIG_ESP_WIFI_ENABLED') === 'y' ? 'ON' : undefined,
      active: overrideMap.get('CONFIG_ESP_WIFI_ENABLED') === 'y' || modCountForItems(getSectionItems('wifi')) > 0,
      color: 'blue',
      kind: 'kconfig_section',
      kconfigSectionId: 'wifi',
    });
    connNodes.push({
      id: 'BT',
      label: 'Bluetooth (NimBLE/Bluedroid)',
      badge: overrideMap.get('CONFIG_BT_ENABLED') === 'y' ? 'ON' : undefined,
      active: overrideMap.get('CONFIG_BT_ENABLED') === 'y' || modCountForItems(getSectionItems('bluetooth')) > 0,
      color: 'purple',
      kind: 'kconfig_section',
      kconfigSectionId: 'bluetooth',
    });
    connNodes.push({
      id: 'IEEE802154',
      label: chip.wireless.espHostedSupported ? 'ESP-Hosted / 802.15.4' : 'IEEE 802.15.4 / Thread',
      badge:
        overrideMap.get('CONFIG_IEEE802154_ENABLED') === 'y' ||
        overrideMap.get('CONFIG_ESP_HOSTED_ENABLED') === 'y'
          ? 'ON'
          : undefined,
      active:
        overrideMap.get('CONFIG_IEEE802154_ENABLED') === 'y' ||
        overrideMap.get('CONFIG_ESP_HOSTED_ENABLED') === 'y' ||
        modCountForItems(getSectionItems('radio_154')) > 0,
      color: 'yellow',
      kind: 'kconfig_section',
      kconfigSectionId: 'radio_154',
    });

    const mediaNodes: TreeNode[] = [];
    for (const id of ['LCD_CAM', 'MIPI', 'H264']) {
      const pItem = allPeriphItems.find((i) => i.id === id);
      if (pItem) {
        mediaNodes.push({
          id: pItem.id,
          label: pItem.label,
          badge: pinBadge([pItem.id]),
          active: pinCountFor([pItem.id]) > 0,
          color: pItem.color,
          kind: 'periph',
          periphId: pItem.id,
          periphIds: [pItem.id],
        });
      }
    }

    const catalogKeys = new Set(ALL_MENUCONFIG_ITEMS.map((i) => i.key));
    const extraCount = state.kconfigOverrides.filter((o) => !catalogKeys.has(o.key)).length;

    const middlewareNodes: TreeNode[] = [
      {
        id: 'FREERTOS',
        label: 'FreeRTOS (Tasks & Kernel)',
        badge: `${state.rtosTasks.length}`,
        active: state.rtosTasks.length > 0 || modCountForItems(getSectionItems('freertos')) > 0,
        color: 'green',
        kind: 'module',
        rtosSubView: 'rtos',
        kconfigSectionId: 'freertos',
      },
      {
        id: 'LWIP',
        label: 'LWIP (TCP/IP Stack)',
        badge: modCountForItems(getSectionItems('lwip')) > 0 ? `${modCountForItems(getSectionItems('lwip'))}*` : undefined,
        active: modCountForItems(getSectionItems('lwip')) > 0,
        color: 'blue',
        kind: 'kconfig_section',
        kconfigSectionId: 'lwip',
      },
      {
        id: 'SECURITY',
        label: 'mbedTLS & Security',
        badge: modCountForItems(getSectionItems('security')) > 0 ? `${modCountForItems(getSectionItems('security'))}*` : undefined,
        active: modCountForItems(getSectionItems('security')) > 0,
        color: 'pink',
        kind: 'kconfig_section',
        kconfigSectionId: 'security',
      },
      {
        id: 'PROTOCOLS',
        label: 'HTTP / MQTT / Filesystems',
        badge: modCountForItems(getSectionItems('protocols')) > 0 ? `${modCountForItems(getSectionItems('protocols'))}*` : undefined,
        active: modCountForItems(getSectionItems('protocols')) > 0,
        color: 'green',
        kind: 'kconfig_section',
        kconfigSectionId: 'protocols',
      },
      {
        id: 'COMPONENTS',
        label: 'ESP Component Registry',
        badge: state.managedComponents.length > 0 ? `${state.managedComponents.length}` : undefined,
        active: state.managedComponents.length > 0,
        color: 'yellow',
        kind: 'components',
        searchKeywords: 'idf_component.yml registry package library',
      },
      {
        id: 'CUSTOM_KC',
        label: 'Custom Kconfig (Any CONFIG_*)',
        badge: extraCount > 0 ? `${extraCount}` : undefined,
        active: extraCount > 0,
        color: 'orange',
        kind: 'custom_kc',
        searchKeywords: 'custom sdkconfig override symbol',
      },
    ];

    const groups: TreeGroup[] = [
      { id: 'system_core', label: 'System Core', accent: 'bg-[#E0F7FA]', nodes: sysCoreNodes },
      ...(analogNodes.length > 0 ? [{ id: 'analog', label: 'Analog', accent: 'bg-[#E0F2FE]', nodes: analogNodes }] : []),
      ...(timerNodes.length > 0 ? [{ id: 'timers', label: 'Timers', accent: 'bg-[#FFF7ED]', nodes: timerNodes }] : []),
      { id: 'connectivity', label: 'Connectivity', accent: 'bg-[#DCFCE7]', nodes: connNodes },
      ...(mediaNodes.length > 0 ? [{ id: 'multimedia', label: 'Multimedia', accent: 'bg-[#FCE7F3]', nodes: mediaNodes }] : []),
      { id: 'middleware', label: 'Middleware & Software Packs', accent: 'bg-[#F3E8FF]', nodes: middlewareNodes },
    ];
    return groups;
  }, [chip, state, allPeriphItems, overrideMap]);

  // Filter tree nodes by peripheral label, ID, or any distributed CONFIG_* symbol
  const q = search.trim().toLowerCase();
  const filteredGroups = useMemo(() => {
    if (!q) return treeGroups;
    return treeGroups
      .map((g) => ({
        ...g,
        nodes: g.nodes.filter((n) => {
          if (n.label.toLowerCase().includes(q) || n.id.toLowerCase().includes(q)) return true;
          if (n.searchKeywords?.toLowerCase().includes(q)) return true;
          if (n.kconfigSectionId) {
            const items = getSectionItems(n.kconfigSectionId);
            if (items.some((i) => i.key.toLowerCase().includes(q) || i.label.toLowerCase().includes(q) || i.description.toLowerCase().includes(q))) {
              return true;
            }
          }
          if (n.kconfigKeys) {
            const items = getItemsByKeys(n.kconfigKeys);
            if (items.some((i) => i.key.toLowerCase().includes(q) || i.label.toLowerCase().includes(q))) {
              return true;
            }
          }
          return false;
        }),
      }))
      .filter((g) => g.nodes.length > 0);
  }, [treeGroups, q]);

  const allNodes = useMemo(() => treeGroups.flatMap((g) => g.nodes), [treeGroups]);
  const selectedNode = allNodes.find((n) => n.id === selectedNodeId) || allNodes[0];

  const allExpanded = treeGroups.every((g) => openGroups[g.id]);
  const toggleAllGroups = () => {
    const nextVal = !allExpanded;
    const next: Record<string, boolean> = {};
    for (const g of treeGroups) next[g.id] = nextVal;
    setOpenGroups(next);
  };

  const jumpToPinOnBoard = (gpioNum: number) => {
    setJumpGpio(gpioNum);
    setMainView('pinout');
  };

  const findFirstCompatiblePin = (periphIds: string[]): number | null => {
    const assigned = state.pins.find((p) => periphIds.includes(p.peripheral));
    if (assigned) return assigned.gpioNum;
    for (const rawId of periphIds) {
      const idUpper = rawId.toUpperCase();
      const compat = chip.pins.find((cp) => {
        if (idUpper === 'ADC1') return cp.adc?.unit === 'ADC1';
        if (idUpper === 'ADC2') return cp.adc?.unit === 'ADC2';
        if (idUpper === 'DAC') return cp.dac !== undefined;
        if (idUpper === 'TOUCH') return cp.touch !== undefined;
        if (idUpper === 'RTC') return Boolean(cp.rtcIo);
        if (idUpper === 'USB' || idUpper === 'USB_JTAG') return Boolean(cp.usbJtag);
        if (idUpper === 'SYS') return Boolean(cp.strapping);
        return cp.functions.some((fn) => fn.toUpperCase().includes(idUpper.replace(/[0-9]$/, '')));
      });
      if (compat) return compat.gpio;
    }
    return chip.pins.find((cp) => !cp.flashPsram && !cp.inputOnly)?.gpio ?? chip.pins[0]?.gpio ?? null;
  };

  const handleSelectNode = (node: TreeNode) => {
    setSelectedNodeId(node.id);
    setMainView('config');
    if (node.periphIds?.length) {
      const gpio = findFirstCompatiblePin(node.periphIds);
      if (gpio !== null) setJumpGpio(gpio);
    }
  };

  const catalogKeys = useMemo(() => new Set(ALL_MENUCONFIG_ITEMS.map((i) => i.key)), []);
  const extraOverrides = state.kconfigOverrides.filter((o) => !catalogKeys.has(o.key));

  const handleAddCustomKconfig = async () => {
    const key = customKey.trim().toUpperCase();
    if (!KCONFIG_KEY_REGEX.test(key)) {
      setCustomKcErr('Use valid ESP-IDF Kconfig format: CONFIG_SYMBOL_NAME');
      return;
    }
    setCustomKcErr(null);
    await onSetKconfig(key, customVal.trim() || 'y', 'system');
    setCustomKey('');
  };

  const handleAddCustomPkg = async () => {
    const trimmed = customPkg.trim();
    if (!COMPONENT_REGEX.test(trimmed)) {
      setPkgError('Use valid ESP Component Registry format: owner/component (e.g. espressif/mdns).');
      return;
    }
    setPkgError(null);
    await onAddComponent(trimmed, customVer.trim() || '*');
    setCustomPkg('');
  };

  const dramPct = Math.min(
    100,
    Math.round((state.estimates.internalDramUsedKb / state.estimates.internalDramTotalKb) * 100)
  );
  const psramPct =
    state.estimates.psramTotalMb > 0
      ? Math.min(100, Math.round((state.estimates.psramUsedMb / state.estimates.psramTotalMb) * 100))
      : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left STM32CubeMX Collapsible Peripheral, Power & Middleware Tree */}
      <aside className="lg:col-span-3 nb-card p-3 space-y-2.5 lg:sticky lg:top-3 max-h-[calc(100vh-140px)] flex flex-col">
        <div className="flex items-center justify-between border-b-2 border-black pb-2 px-0.5">
          <span className="text-xs font-extrabold uppercase tracking-wide">
            Categories
          </span>
          <button
            type="button"
            onClick={toggleAllGroups}
            title={allExpanded ? 'Collapse all categories' : 'Expand all categories'}
            className="text-[10px] font-mono font-bold px-2 py-0.5 rounded border border-black bg-white hover:bg-[#FFE066] flex items-center gap-1"
          >
            <ChevronsUpDown className="w-3 h-3" />
            {allExpanded ? 'Collapse' : 'Expand'}
          </button>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search peripheral or CONFIG_*..."
            className="nb-input w-full pl-9 pr-3 py-1.5 text-xs font-mono"
          />
        </div>

        <div className="overflow-y-auto pr-1 space-y-2 flex-1">
          {filteredGroups.map((group) => {
            const isOpen = q ? true : Boolean(openGroups[group.id]);
            const activeCount = group.nodes.filter((n) => n.active).length;
            return (
              <div key={group.id} className="border-2 border-black rounded-lg overflow-hidden bg-white">
                <button
                  type="button"
                  onClick={() => setOpenGroups((prev) => ({ ...prev, [group.id]: !prev[group.id] }))}
                  className={`w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left text-[11.5px] font-extrabold uppercase ${group.accent} ${
                    isOpen ? 'border-b-2 border-black' : ''
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 shrink-0" strokeWidth={2.8} />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 shrink-0" strokeWidth={2.8} />
                    )}
                    <span className="truncate">{group.label}</span>
                  </span>
                  <span className="font-mono text-[9.5px] bg-white px-1.5 py-0.2 rounded border border-black shrink-0">
                    {activeCount > 0 ? `${activeCount}/` : ''}
                    {group.nodes.length}
                  </span>
                </button>

                {isOpen && (
                  <div className="p-1.5 space-y-1 bg-white">
                    {group.nodes.map((node) => {
                      const isSelected = mainView === 'config' && selectedNode?.id === node.id;
                      return (
                        <button
                          key={node.id}
                          type="button"
                          onClick={() => handleSelectNode(node)}
                          className={`w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-md border text-[11.5px] font-bold text-left transition-colors ${
                            isSelected
                              ? `${COLOR_HEX[node.color] || 'bg-[#FFE066]'} border-black border-2 shadow-[2px_2px_0_#000]`
                              : node.active
                                ? 'bg-[#F0FDF4] border-black/40 hover:border-black'
                                : 'bg-white border-transparent hover:bg-slate-50 hover:border-black/25'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`w-2 h-2 rounded-full border border-black shrink-0 ${
                                node.active ? 'bg-[#4ADE80]' : 'bg-slate-200'
                              }`}
                            />
                            <span className="truncate">{node.label}</span>
                          </span>
                          {node.badge && (
                            <span className="font-mono text-[9.5px] bg-white px-1.5 rounded border border-black shrink-0">
                              {node.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          {filteredGroups.length === 0 && (
            <div className="text-center text-xs font-mono text-slate-500 py-4">
              No matches for "{search}".
            </div>
          )}
        </div>

        {/* Active Hardware Guardrails */}
        {state.warnings.length > 0 && (
          <div className="border-t-2 border-black pt-2 space-y-1 shrink-0">
            <div className="text-[10.5px] font-extrabold uppercase flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-[#FB923C]" strokeWidth={2.5} />
              Guardrails ({state.warnings.length})
            </div>
            <div className="max-h-24 overflow-y-auto space-y-1">
              {state.warnings.slice(0, 4).map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => w.gpioNum !== undefined && jumpToPinOnBoard(w.gpioNum)}
                  className={`w-full text-left px-2 py-1 rounded border border-black text-[10px] leading-snug ${
                    w.severity === 'error' ? 'bg-[#FF6B9D]/35' : 'bg-[#FFE066]/45'
                  }`}
                >
                  {w.message}
                </button>
              ))}
            </div>
          </div>
        )}
      </aside>

      {/* Right Main Workspace (STM32CubeMX Pinout View | Configuration | System View) */}
      <div className="lg:col-span-9 space-y-3">
        {/* Compact Sub-View Bar */}
        <div className="nb-card px-3 py-2 flex flex-wrap items-center justify-between gap-2 bg-white">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setMainView('pinout')}
              className={`nb-btn px-3 py-1.5 text-xs flex items-center gap-1.5 ${
                mainView === 'pinout' ? 'bg-[#FFD600]' : 'bg-white'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" /> Pinout View (DevBoard)
            </button>
            <button
              type="button"
              onClick={() => setMainView('config')}
              className={`nb-btn px-3 py-1.5 text-xs flex items-center gap-1.5 ${
                mainView === 'config' ? 'bg-[#38BDF8]' : 'bg-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              Configuration: {selectedNode?.label}
            </button>
            <button
              type="button"
              onClick={() => setMainView('system')}
              className={`nb-btn px-3 py-1.5 text-xs flex items-center gap-1.5 ${
                mainView === 'system' ? 'bg-[#4ADE80]' : 'bg-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> System View
            </button>
          </div>
          <div className="text-[11px] font-mono text-slate-600 hidden sm:block">
            {state.pins.length} pins mapped · {state.kconfigOverrides.length} sdkconfig opts
          </div>
        </div>

        {/* SUB-VIEW 1: Real 2D DevBoard Pinout View (never bare chip) */}
        {mainView === 'pinout' && (
          <PinoutPage
            state={state}
            chip={chip}
            hideSidebar
            externalSelectedGpio={jumpGpio}
            onSavePin={onSavePin}
            onResetPin={onResetPin}
          />
        )}

        {/* SUB-VIEW 2: Contextual Configuration Panel for the Selected Left-Tree Item */}
        {mainView === 'config' && selectedNode && (
          <div className="space-y-4">
            {/* Context Header + Mapped Pins Quick-Jump */}
            <div className="nb-card p-4 flex flex-wrap items-center justify-between gap-3 bg-white">
              <div>
                <div className="text-base font-extrabold uppercase tracking-tight flex items-center gap-2">
                  <span className={`w-3 h-3 rounded-full border-2 border-black ${COLOR_HEX[selectedNode.color] || 'bg-[#FFD600]'}`} />
                  {selectedNode.label}
                </div>
                <div className="text-xs font-mono text-slate-600">
                  Target: {chip.shortName} · Board: {state.project.boardPreset}
                </div>
              </div>
              {selectedNode.periphIds && selectedNode.periphIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const g = findFirstCompatiblePin(selectedNode.periphIds!);
                    if (g !== null) jumpToPinOnBoard(g);
                    else setMainView('pinout');
                  }}
                  className="nb-btn bg-[#FFD600] px-3 py-1.5 text-xs flex items-center gap-1.5"
                >
                  <MapPin className="w-3.5 h-3.5" /> Assign on DevBoard
                </button>
              )}
            </div>

            {/* Mapped Pins Card for Pin-Capable Peripherals */}
            {selectedNode.periphIds && selectedNode.periphIds.length > 0 && (() => {
              const mapped = state.pins.filter((p) => selectedNode.periphIds!.includes(p.peripheral));
              return (
                <div className="nb-card p-3.5 space-y-2 bg-white">
                  <div className="text-xs font-extrabold uppercase">
                    Mapped DevBoard Pins ({mapped.length})
                  </div>
                  {mapped.length === 0 ? (
                    <div className="text-xs font-mono text-slate-500">
                      No GPIO pins mapped to {selectedNode.label} yet. Click "Assign on DevBoard" to map signals visually.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {mapped.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => jumpToPinOnBoard(p.gpioNum)}
                          className="nb-btn bg-[#4ADE80]/40 px-2.5 py-1 text-xs font-mono flex items-center gap-1.5"
                        >
                          <span>GPIO{String(p.gpioNum).padStart(2, '0')}</span>
                          <span className="text-slate-700">
                            → {p.userLabel?.trim() ? `${p.userLabel.trim()} (${p.signal})` : p.signal}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Dedicated Interactive Module Editors */}
            {selectedNode.id === 'POWER_SLEEP' && (
              <PowerSleepPage state={state} chip={chip} onUpdateSleep={props.onUpdateSleep} />
            )}

            {selectedNode.rtosSubView && (
              <PeripheralsRtosPage
                state={state}
                chip={chip}
                embedded
                forcedSubView={selectedNode.rtosSubView}
                onJumpToPinout={() => setMainView('pinout')}
                onSetKconfig={onSetKconfig}
                onCreateTask={props.onCreateTask}
                onUpdateTask={props.onUpdateTask}
                onDeleteTask={props.onDeleteTask}
                onCreateSync={props.onCreateSync}
                onDeleteSync={props.onDeleteSync}
                onCreateDma={props.onCreateDma}
                onDeleteDma={props.onDeleteDma}
                onCreateLedcTimer={props.onCreateLedcTimer}
                onUpdateLedcTimer={props.onUpdateLedcTimer}
                onDeleteLedcTimer={props.onDeleteLedcTimer}
                onCreateLedcChannel={props.onCreateLedcChannel}
                onDeleteLedcChannel={props.onDeleteLedcChannel}
                onCreateAdc={props.onCreateAdc}
                onUpdateAdc={props.onUpdateAdc}
                onDeleteAdc={props.onDeleteAdc}
              />
            )}

            {/* Distributed ESP-IDF v5 Menuconfig Section Controls */}
            {selectedNode.kconfigSectionId && (() => {
              const sec = MENUCONFIG_SECTIONS.find((s) => s.id === selectedNode.kconfigSectionId);
              if (!sec) return null;
              return (
                <KconfigControlList
                  title={sec.title}
                  subtitle={sec.subtitle}
                  accent={sec.accent}
                  items={sec.items}
                  state={state}
                  chip={chip}
                  onSetKconfig={onSetKconfig}
                  filterQuery={q}
                />
              );
            })()}

            {/* Per-Peripheral Driver IRAM / ISR Controls */}
            {selectedNode.kconfigKeys && selectedNode.kconfigKeys.length > 0 && (() => {
              const familyMatch = selectedNode.periphIds?.length
                ? SHARED_DRIVER_FAMILIES.find((f) =>
                    selectedNode.periphIds!.some((pid) => f.members.includes(pid))
                  )
                : undefined;
              const chipSiblings = familyMatch
                ? familyMatch.members.filter((m) => hasPeriph(m))
                : [];
              const isShared = chipSiblings.length > 1;
              return (
                <KconfigControlList
                  title={
                    isShared && familyMatch
                      ? `Shared ${familyMatch.family} Driver Options (sdkconfig)`
                      : `${selectedNode.label} Driver Options (sdkconfig)`
                  }
                  subtitle={
                    isShared && familyMatch
                      ? `Global ESP-IDF option — applies to all ${familyMatch.family} ports on ${chip.shortName} (${chipSiblings.join(', ')}). Does not assign pins or enable individual ports.`
                      : 'Global ESP-IDF v5 IRAM-safe ISR placement toggle (separate from GPIO pin mapping).'
                  }
                  accent="bg-[#FB923C]/60"
                  items={getItemsByKeys(selectedNode.kconfigKeys)}
                  state={state}
                  chip={chip}
                  onSetKconfig={onSetKconfig}
                  filterQuery={q}
                />
              );
            })()}

            {/* ESP Component Registry Panel */}
            {selectedNode.kind === 'components' && (
              <div className="nb-card p-4 space-y-3 bg-white">
                <div className="flex items-center justify-between border-b-2 border-black pb-2">
                  <h3 className="text-sm font-extrabold uppercase flex items-center gap-1.5">
                    <Package className="w-4 h-4" /> ESP Component Registry (idf_component.yml)
                  </h3>
                  <span className="font-mono text-xs font-bold">{state.managedComponents.length} active</span>
                </div>

                <div className="space-y-1.5">
                  {state.managedComponents.length === 0 && (
                    <div className="text-xs font-mono text-slate-500">
                      No managed components added yet. Pick from popular packages below or enter any owner/component.
                    </div>
                  )}
                  {state.managedComponents.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between px-3 py-2 rounded-lg border-2 border-black bg-[#4ADE80]/25 font-mono text-xs"
                    >
                      <span className="font-bold">
                        {c.registryName} <span className="text-slate-600">{c.versionConstraint}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteComponent(c.id)}
                        className="p-1 rounded border border-black bg-white hover:bg-[#FF6B9D]"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-black/15">
                  {REGISTRY_CATALOG.filter(
                    (cat) => !state.managedComponents.some((m) => m.registryName === cat.name)
                  ).map((cat) => (
                    <button
                      key={cat.name}
                      type="button"
                      onClick={() => onAddComponent(cat.name, cat.version)}
                      title={cat.desc}
                      className="nb-btn bg-white px-2.5 py-1 text-[11px] font-mono flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" /> {cat.name}
                    </button>
                  ))}
                </div>

                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center gap-2">
                    <input
                      value={customPkg}
                      onChange={(e) => {
                        setCustomPkg(e.target.value);
                        if (pkgError) setPkgError(null);
                      }}
                      placeholder="owner/component"
                      className="nb-input flex-1 py-1.5 text-xs font-mono"
                    />
                    <input
                      value={customVer}
                      onChange={(e) => setCustomVer(e.target.value)}
                      className="nb-input w-24 py-1.5 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomPkg}
                      className="nb-btn bg-[#FFD600] px-3 py-1.5 text-xs"
                    >
                      Add
                    </button>
                  </div>
                  {pkgError && <div className="text-[11px] font-bold text-red-700">{pkgError}</div>}
                </div>
              </div>
            )}

            {/* Custom Kconfig Override Panel */}
            {selectedNode.kind === 'custom_kc' && (
              <div className="nb-card p-4 space-y-3 bg-white">
                <h3 className="text-sm font-extrabold uppercase">Custom Kconfig Override (Any CONFIG_* Symbol)</h3>
                <p className="text-xs text-slate-600">
                  Add any advanced ESP-IDF symbol not already shown in the categorized panels. Reverse-synced symbols from imported <code>sdkconfig</code> files also appear here.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={customKey}
                    onChange={(e) => {
                      setCustomKey(e.target.value);
                      if (customKcErr) setCustomKcErr(null);
                    }}
                    placeholder="CONFIG_MY_CUSTOM_FLAG"
                    className="nb-input flex-1 min-w-[220px] py-1.5 text-xs font-mono"
                  />
                  <input
                    value={customVal}
                    onChange={(e) => setCustomVal(e.target.value)}
                    placeholder='y / n / 42 / "str"'
                    className="nb-input w-36 py-1.5 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomKconfig}
                    className="nb-btn bg-[#FFD600] px-3 py-1.5 text-xs flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Set Symbol
                  </button>
                </div>
                {customKcErr && <div className="text-[11px] font-bold text-red-700">{customKcErr}</div>}

                {extraOverrides.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-black/15">
                    {extraOverrides.map((ov) => (
                      <div
                        key={ov.id}
                        className="flex items-center justify-between gap-2 px-3 py-1.5 rounded border-2 border-black bg-[#F8FAFC] font-mono text-[11px]"
                      >
                        <span className="truncate font-bold">{ov.key}</span>
                        <span className="px-2 py-0.5 rounded bg-[#FFE066] border border-black shrink-0">
                          {ov.value}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs font-mono text-slate-500 pt-1">
                    No extra custom symbols stored yet.
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* SUB-VIEW 3: STM32CubeMX System View (All Categories Matrix + Memory Budget) */}
        {mainView === 'system' && (
          <div className="space-y-4">
            {/* Static Memory Budget */}
            <div className="nb-card p-4 space-y-3 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-extrabold uppercase">
                  Static Memory Budget ({chip.shortName})
                </div>
                <span className={`nb-pill px-2.5 py-0.5 text-[10.5px] font-mono ${dramPct > 85 ? 'bg-[#FF6B9D]' : 'bg-[#4ADE80]'}`}>
                  DMA Used: {state.estimates.dmaCapableUsedKb} KB
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-bold font-mono">
                    <span>Internal DRAM (est.)</span>
                    <span>{state.estimates.internalDramUsedKb} / {state.estimates.internalDramTotalKb} KB</span>
                  </div>
                  <div className="h-4 w-full rounded border-2 border-black bg-[#FEF9C3] overflow-hidden">
                    <div className={`h-full border-r-2 border-black ${dramPct > 85 ? 'bg-[#FF6B9D]' : 'bg-[#FFD600]'}`} style={{ width: `${dramPct}%` }} />
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-bold font-mono">
                    <span>External PSRAM ({state.project.psramMode.toUpperCase()})</span>
                    <span>{state.estimates.psramTotalMb > 0 ? `${state.estimates.psramUsedMb} / ${state.estimates.psramTotalMb} MB` : 'Disabled'}</span>
                  </div>
                  <div className="h-4 w-full rounded border-2 border-black bg-[#E0F2FE] overflow-hidden">
                    <div className="h-full bg-[#38BDF8] border-r-2 border-black" style={{ width: `${psramPct}%` }} />
                  </div>
                </div>
              </div>
            </div>

            {/* Category Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {treeGroups.map((group) => (
                <div key={group.id} className="nb-card overflow-hidden bg-white">
                  <div className={`${group.accent} px-4 py-2 border-b-2 border-black flex items-center justify-between`}>
                    <h3 className="text-xs font-extrabold uppercase">{group.label}</h3>
                    <span className="font-mono text-[10px] font-bold">{group.nodes.length} modules</span>
                  </div>
                  <div className="p-2.5 flex flex-wrap gap-1.5">
                    {group.nodes.map((node) => (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => handleSelectNode(node)}
                        className={`px-2.5 py-1.5 rounded-lg border-2 border-black text-[11px] font-bold flex items-center gap-1.5 ${
                          node.active ? `${COLOR_HEX[node.color] || 'bg-[#FFE066]'}` : 'bg-white hover:bg-slate-50'
                        }`}
                      >
                        <span>{node.label}</span>
                        {node.badge && (
                          <span className="font-mono text-[9.5px] bg-white px-1 rounded border border-black">
                            {node.badge}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
