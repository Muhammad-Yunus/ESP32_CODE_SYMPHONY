import type { ChipProfile, ChipTarget } from './types.ts';

export type ProjectPresetId =
  | 'empty'
  | 'blink_led'
  | 'hello_world'
  | 'iot_sensor'
  | 'wifi_ble'
  | 'thread_zigbee'
  | 'ethernet'
  | 'board_demo';

export interface ProjectPresetDef {
  id: Exclude<ProjectPresetId, 'empty'>;
  name: string;
  tagline: string;
  description: string;
  includes: string[];
  requiresIeee802154?: boolean;
  recommendedFor?: ChipTarget[];
}

export const PROJECT_PRESETS: ProjectPresetDef[] = [
  {
    id: 'blink_led',
    name: 'Blink LED',
    tagline: 'GPIO output + BlinkTask',
    description:
      'Minimal hardware bring-up preset that maps a safe board GPIO as an output (LED_OUT) and creates a FreeRTOS task toggling it every 500 ms. All radios and other peripherals stay off.',
    includes: ['1× GPIO Output (LED_OUT)', 'BlinkTask (500 ms)'],
  },
  {
    id: 'hello_world',
    name: 'Hello World',
    tagline: 'Serial printf / log loop',
    description:
      'Minimal console bring-up preset with zero extra peripherals or GPIO pins mapped. Creates a FreeRTOS task printing "Hello World!" every second over the chip default console.',
    includes: ['Default Console', 'HelloTask (1 s printf)'],
  },
  {
    id: 'iot_sensor',
    name: 'IoT Sensor Node',
    tagline: 'I2C + ADC + Wi-Fi',
    description:
      'Starter for environmental or telemetry nodes with I2C bus pins, calibrated ADC1 input, Wi-Fi STA (or ESP-Hosted on P4), and sensor/network FreeRTOS tasks.',
    includes: ['I2C0', 'ADC1', 'Wi-Fi / Hosted', 'PM Tickless', 'cjson'],
  },
  {
    id: 'wifi_ble',
    name: 'Wi-Fi + BLE Connectivity',
    tagline: 'Dual wireless stack',
    description:
      'Networking template with Wi-Fi, ESP-NOW, and NimBLE BLE 5 enabled alongside lwIP socket defaults and a dedicated NetTask (adapts to ESP-Hosted on P4).',
    includes: ['Wi-Fi', 'ESP-NOW', 'BLE 5 (NimBLE)', 'lwIP', 'NetTask'],
  },
  {
    id: 'thread_zigbee',
    name: 'Thread / Zigbee',
    tagline: 'IEEE 802.15.4 mesh',
    description:
      'Low-power 802.15.4 mesh template enabling IEEE 802.15.4 radio, BLE commissioning, tickless idle, and ThreadTask.',
    includes: ['IEEE 802.15.4', 'BLE NimBLE', 'PM Tickless', 'ThreadTask'],
    requiresIeee802154: true,
    recommendedFor: ['esp32c6', 'esp32c5'],
  },
  {
    id: 'ethernet',
    name: 'Ethernet Gateway',
    tagline: 'Wired LAN + SPI/EMAC',
    description:
      'Industrial wired gateway preset enabling higher lwIP socket capacity and board EMAC/SPI2 pins (Wi-Fi and BLE left off).',
    includes: ['EMAC / SPI2', 'SPI2 DMA', 'lwIP (16 sockets)', 'NetTask'],
    recommendedFor: ['esp32p4', 'esp32'],
  },
  {
    id: 'board_demo',
    name: 'Board Starter Demo',
    tagline: 'All default board peripherals',
    description:
      'Loads the selected board preset’s full pinout (UART0, I2C0, SPI2, LEDC, ADC1) plus sample tasks, sync objects, DMA, and wireless defaults.',
    includes: ['Default Pins', 'LEDC PWM', 'ADC1', 'DMA', 'Wi-Fi + BLE'],
  },
];

export function isPresetCompatible(preset: ProjectPresetDef, chip: ChipProfile): boolean {
  if (preset.requiresIeee802154 && !chip.wireless.ieee802154) {
    return false;
  }
  return true;
}

export function getProjectPreset(id: string | undefined): ProjectPresetDef | undefined {
  if (!id || id === 'empty') return undefined;
  return PROJECT_PRESETS.find((p) => p.id === id);
}
