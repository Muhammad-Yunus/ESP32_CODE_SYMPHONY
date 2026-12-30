import type { ChipTarget } from '../../shared/types.ts';

export interface BoardPinAnchor {
  gpio: number;
  silkscreen: string;
  x: number; // percentage 0..100 inside the exact board image frame
  y: number; // percentage 0..100 inside the exact board image frame
  side: 'left' | 'right' | 'top' | 'bottom';
  calloutY?: number; // optional non-overlapping slot Y in SVG overlay space (0..100)
  calloutX?: number; // optional X for top/bottom pins (0..100)
}

export interface BoardVisualConfig {
  image: string;
  aspectClass: string;
  svgWidth: number;
  svgHeight: number;
  // Exact box where the board <img> sits inside the SVG canvas (in viewBox coordinates)
  imgRect: { x: number; y: number; w: number; h: number };
  // Rotate bottom header badges vertically and enforce V -> 45° -> V fanout (used on ESP32-P4)
  verticalBottomBadges?: boolean;
  pins: BoardPinAnchor[];
}

/**
 * Exact normalized pad coordinates measured directly from the 6 board assets
 * in public/assets/boards/ via pixel centroid extraction on the gold header pads.
 */
export const BOARD_VISUAL_CONFIGS: Record<ChipTarget, BoardVisualConfig> = {
  // ESP32-DevKitV1 (2048x2048, 15 pads per side: xL=26.49%, xR=73.37%)
  esp32: {
    image: '/assets/boards/esp32-devkitv1.jpeg',
    aspectClass: 'aspect-square',
    svgWidth: 1240,
    svgHeight: 660,
    imgRect: { x: 370, y: 80, w: 500, h: 500 },
    pins: [
      // Left header — strictly top-to-bottom matching silkscreen
      { gpio: 15, silkscreen: 'D15', x: 26.49, y: 31.35, side: 'left', calloutY: 22 },
      { gpio: 2,  silkscreen: 'D2',  x: 26.48, y: 35.84, side: 'left', calloutY: 29 },
      { gpio: 4,  silkscreen: 'D4',  x: 26.49, y: 40.53, side: 'left', calloutY: 36 },
      { gpio: 16, silkscreen: 'RX2', x: 26.48, y: 45.21, side: 'left', calloutY: 43 },
      { gpio: 17, silkscreen: 'TX2', x: 26.49, y: 49.90, side: 'left', calloutY: 50 },
      { gpio: 5,  silkscreen: 'D5',  x: 26.47, y: 54.39, side: 'left', calloutY: 57 },
      { gpio: 18, silkscreen: 'D18', x: 26.48, y: 59.08, side: 'left', calloutY: 64 },
      { gpio: 19, silkscreen: 'D19', x: 26.48, y: 63.77, side: 'left', calloutY: 71 },
      { gpio: 21, silkscreen: 'D21', x: 26.50, y: 68.36, side: 'left', calloutY: 77 },
      { gpio: 3,  silkscreen: 'RX0', x: 26.49, y: 72.95, side: 'left', calloutY: 83 },
      { gpio: 1,  silkscreen: 'TX0', x: 26.48, y: 77.64, side: 'left', calloutY: 89 },
      { gpio: 22, silkscreen: 'D22', x: 26.50, y: 82.32, side: 'left', calloutY: 94.5 },
      { gpio: 23, silkscreen: 'D23', x: 26.51, y: 86.82, side: 'left', calloutY: 99 },

      // Right header — strictly top-to-bottom matching silkscreen
      { gpio: 13, silkscreen: 'D13', x: 73.36, y: 31.35, side: 'right', calloutY: 22 },
      { gpio: 12, silkscreen: 'D12', x: 73.37, y: 35.84, side: 'right', calloutY: 29 },
      { gpio: 14, silkscreen: 'D14', x: 73.38, y: 40.53, side: 'right', calloutY: 36 },
      { gpio: 27, silkscreen: 'D27', x: 73.37, y: 45.21, side: 'right', calloutY: 43 },
      { gpio: 26, silkscreen: 'D26', x: 73.37, y: 49.90, side: 'right', calloutY: 50 },
      { gpio: 25, silkscreen: 'D25', x: 73.37, y: 54.39, side: 'right', calloutY: 57 },
      { gpio: 33, silkscreen: 'D33', x: 73.37, y: 59.08, side: 'right', calloutY: 64 },
      { gpio: 32, silkscreen: 'D32', x: 73.36, y: 63.77, side: 'right', calloutY: 71 },
      { gpio: 35, silkscreen: 'D35', x: 73.39, y: 68.36, side: 'right', calloutY: 78 },
      { gpio: 34, silkscreen: 'D34', x: 73.36, y: 72.95, side: 'right', calloutY: 85 },
      { gpio: 39, silkscreen: 'VN',  x: 73.38, y: 77.64, side: 'right', calloutY: 91.5 },
      { gpio: 36, silkscreen: 'VP',  x: 73.36, y: 82.32, side: 'right', calloutY: 97.5 },
      // GPIO0 is BOOT push-button on DevKitV1
      { gpio: 0,  silkscreen: 'BOOT', x: 35.10, y: 10.20, side: 'left', calloutY: 11 },
    ],
  },

  // ESP32-S3-DevKitC-1 (2048x2048, 22 pads per side: xL=34.39%, xR=65.31%)
  esp32s3: {
    image: '/assets/boards/esp32-s3-devkitc-1.jpeg',
    aspectClass: 'aspect-square',
    svgWidth: 1400,
    svgHeight: 790,
    imgRect: { x: 430, y: 125, w: 540, h: 540 },
    pins: [
      // Left header — strictly top-to-bottom matching silkscreen
      { gpio: 14, silkscreen: 'IO14', x: 34.39, y: 19.84, side: 'left', calloutY: 4 },
      { gpio: 13, silkscreen: 'IO13', x: 34.41, y: 23.14, side: 'left', calloutY: 9.8 },
      { gpio: 12, silkscreen: 'IO12', x: 34.42, y: 26.56, side: 'left', calloutY: 15.6 },
      { gpio: 11, silkscreen: 'IO11', x: 34.41, y: 29.99, side: 'left', calloutY: 21.4 },
      { gpio: 10, silkscreen: 'IO10', x: 34.38, y: 33.30, side: 'left', calloutY: 27.2 },
      { gpio: 9,  silkscreen: 'IO9',  x: 34.38, y: 36.72, side: 'left', calloutY: 33.0 },
      { gpio: 46, silkscreen: 'IO46', x: 34.34, y: 40.04, side: 'left', calloutY: 38.8 },
      { gpio: 3,  silkscreen: 'IO3',  x: 34.38, y: 43.46, side: 'left', calloutY: 44.6 },
      { gpio: 20, silkscreen: 'IO20', x: 34.38, y: 46.78, side: 'left', calloutY: 50.4 },
      { gpio: 19, silkscreen: 'IO19', x: 34.38, y: 50.22, side: 'left', calloutY: 56.2 },
      { gpio: 8,  silkscreen: 'IO8',  x: 34.37, y: 53.62, side: 'left', calloutY: 62.0 },
      { gpio: 18, silkscreen: 'IO18', x: 34.37, y: 56.94, side: 'left', calloutY: 67.8 },
      { gpio: 17, silkscreen: 'IO17', x: 34.40, y: 60.24, side: 'left', calloutY: 73.6 },
      { gpio: 7,  silkscreen: 'IO7',  x: 34.41, y: 70.51, side: 'left', calloutY: 79.4 },
      { gpio: 6,  silkscreen: 'IO6',  x: 34.43, y: 73.83, side: 'left', calloutY: 85.2 },
      { gpio: 5,  silkscreen: 'IO5',  x: 34.40, y: 77.26, side: 'left', calloutY: 91.0 },
      { gpio: 4,  silkscreen: 'IO4',  x: 34.35, y: 80.56, side: 'left', calloutY: 96.8 },

      // Right header — strictly top-to-bottom matching silkscreen
      { gpio: 44, silkscreen: 'RX',   x: 65.32, y: 19.82, side: 'right', calloutY: 17 },
      { gpio: 21, silkscreen: 'IO21', x: 65.32, y: 33.30, side: 'right', calloutY: 27 },
      { gpio: 48, silkscreen: 'IO48', x: 65.32, y: 36.72, side: 'right', calloutY: 34 },
      { gpio: 45, silkscreen: 'IO45', x: 65.33, y: 43.46, side: 'right', calloutY: 41.5 },
      { gpio: 0,  silkscreen: 'IO0',  x: 65.28, y: 46.78, side: 'right', calloutY: 48.5 },
      { gpio: 35, silkscreen: 'IO35', x: 65.29, y: 50.20, side: 'right', calloutY: 55.5 },
      { gpio: 36, silkscreen: 'IO36', x: 65.32, y: 53.52, side: 'right', calloutY: 62.5 },
      { gpio: 37, silkscreen: 'IO37', x: 65.31, y: 56.93, side: 'right', calloutY: 69.5 },
      { gpio: 2,  silkscreen: 'IO2',  x: 65.26, y: 77.25, side: 'right', calloutY: 79 },
      { gpio: 1,  silkscreen: 'IO1',  x: 65.32, y: 80.57, side: 'right', calloutY: 86 },
      { gpio: 43, silkscreen: 'TX',   x: 65.23, y: 83.98, side: 'right', calloutY: 93 },
    ],
  },

  // ESP32-C3-DevKitM-1 (2048x2048, 15 pads per side: xL=26.90%, xR=72.95%)
  esp32c3: {
    image: '/assets/boards/esp32-c3-devkitm-1.jpeg',
    aspectClass: 'aspect-square',
    svgWidth: 1220,
    svgHeight: 540,
    imgRect: { x: 360, y: 20, w: 500, h: 500 },
    pins: [
      // Left header — exact silkscreen top-to-bottom
      { gpio: 19, silkscreen: '19', x: 26.89, y: 14.65, side: 'left', calloutY: 10 },
      { gpio: 18, silkscreen: '18', x: 26.89, y: 19.73, side: 'left', calloutY: 19 },
      { gpio: 4,  silkscreen: '4',  x: 26.92, y: 30.08, side: 'left', calloutY: 29 },
      { gpio: 5,  silkscreen: '5',  x: 26.94, y: 35.06, side: 'left', calloutY: 38 },
      { gpio: 6,  silkscreen: '6',  x: 26.93, y: 40.23, side: 'left', calloutY: 47 },
      { gpio: 7,  silkscreen: '7',  x: 26.87, y: 45.41, side: 'left', calloutY: 56 },
      { gpio: 8,  silkscreen: '8',  x: 26.89, y: 55.47, side: 'left', calloutY: 65 },
      { gpio: 9,  silkscreen: '9',  x: 26.85, y: 60.55, side: 'left', calloutY: 74 },
      { gpio: 20, silkscreen: 'RX', x: 26.90, y: 70.70, side: 'left', calloutY: 83 },
      { gpio: 21, silkscreen: 'TX', x: 26.89, y: 75.78, side: 'left', calloutY: 92 },

      // Right header — exact silkscreen top-to-bottom
      { gpio: 10, silkscreen: '10', x: 72.96, y: 29.98, side: 'right', calloutY: 28 },
      { gpio: 1,  silkscreen: '1',  x: 72.96, y: 35.16, side: 'right', calloutY: 39 },
      { gpio: 0,  silkscreen: '0',  x: 72.90, y: 40.23, side: 'right', calloutY: 50 },
      { gpio: 3,  silkscreen: '3',  x: 72.92, y: 60.55, side: 'right', calloutY: 62 },
      { gpio: 2,  silkscreen: '2',  x: 72.90, y: 65.62, side: 'right', calloutY: 74 },
    ],
  },

  // ESP32-C6-DevKitC-1 (2048x2048, 16 pads per side: xL=31.48%, xR=68.34%)
  esp32c6: {
    image: '/assets/boards/esp32-c6-devkitc-1.jpeg',
    aspectClass: 'aspect-square',
    svgWidth: 1220,
    svgHeight: 540,
    imgRect: { x: 360, y: 20, w: 500, h: 500 },
    pins: [
      // Left header — exact silkscreen top-to-bottom
      { gpio: 12, silkscreen: '12', x: 31.51, y: 32.52, side: 'left', calloutY: 22 },
      { gpio: 13, silkscreen: '13', x: 31.47, y: 36.33, side: 'left', calloutY: 32 },
      { gpio: 9,  silkscreen: '9',  x: 31.48, y: 44.14, side: 'left', calloutY: 42 },
      { gpio: 18, silkscreen: '18', x: 31.45, y: 47.95, side: 'left', calloutY: 51 },
      { gpio: 19, silkscreen: '19', x: 31.48, y: 51.76, side: 'left', calloutY: 60 },
      { gpio: 15, silkscreen: '15', x: 31.47, y: 71.09, side: 'left', calloutY: 71 },
      { gpio: 17, silkscreen: 'RX', x: 31.46, y: 75.00, side: 'left', calloutY: 80 },
      { gpio: 16, silkscreen: 'TX', x: 31.47, y: 78.81, side: 'left', calloutY: 89 },

      // Right header — exact silkscreen top-to-bottom
      { gpio: 3, silkscreen: '3', x: 68.31, y: 36.33, side: 'right', calloutY: 24 },
      { gpio: 2, silkscreen: '2', x: 68.34, y: 40.23, side: 'right', calloutY: 33 },
      { gpio: 0, silkscreen: '0', x: 68.33, y: 51.76, side: 'right', calloutY: 43 },
      { gpio: 1, silkscreen: '1', x: 68.35, y: 55.66, side: 'right', calloutY: 52 },
      { gpio: 8, silkscreen: '8', x: 68.34, y: 59.57, side: 'right', calloutY: 61 },
      { gpio: 7, silkscreen: '7', x: 68.33, y: 63.38, side: 'right', calloutY: 70 },
      { gpio: 6, silkscreen: '6', x: 68.34, y: 67.29, side: 'right', calloutY: 79 },
      { gpio: 5, silkscreen: '5', x: 68.35, y: 71.09, side: 'right', calloutY: 87 },
      { gpio: 4, silkscreen: '4', x: 68.36, y: 75.00, side: 'right', calloutY: 95 },
    ],
  },

  // ESP32-C5-DevKitC-1 (2048x2048, 16 pads per side: xL=32.55%, xR=67.29%)
  esp32c5: {
    image: '/assets/boards/esp32-c5-devkitc-1.jpeg',
    aspectClass: 'aspect-square',
    svgWidth: 1220,
    svgHeight: 540,
    imgRect: { x: 360, y: 20, w: 500, h: 500 },
    pins: [
      // Left header — exact silkscreen top-to-bottom
      { gpio: 13, silkscreen: '13', x: 32.75, y: 34.08, side: 'left', calloutY: 26 },
      { gpio: 14, silkscreen: '14', x: 32.55, y: 41.60, side: 'left', calloutY: 36 },
      { gpio: 6,  silkscreen: '6',  x: 32.66, y: 45.41, side: 'left', calloutY: 46 },
      { gpio: 28, silkscreen: '28', x: 32.55, y: 49.12, side: 'left', calloutY: 56 },
      { gpio: 23, silkscreen: '23', x: 32.71, y: 67.87, side: 'left', calloutY: 66 },
      { gpio: 24, silkscreen: '24', x: 32.57, y: 71.58, side: 'left', calloutY: 75 },
      { gpio: 12, silkscreen: 'RX', x: 32.49, y: 75.29, side: 'left', calloutY: 84 },
      { gpio: 11, silkscreen: 'TX', x: 32.48, y: 79.10, side: 'left', calloutY: 93 },

      // Right header — exact silkscreen top-to-bottom
      { gpio: 2,  silkscreen: '2',  x: 67.29, y: 41.60, side: 'right', calloutY: 26 },
      { gpio: 7,  silkscreen: '7',  x: 67.23, y: 45.33, side: 'right', calloutY: 36 },
      { gpio: 27, silkscreen: '27', x: 67.24, y: 49.12, side: 'right', calloutY: 46 },
      { gpio: 3,  silkscreen: '3',  x: 67.34, y: 52.83, side: 'right', calloutY: 56 },
      { gpio: 0,  silkscreen: '0',  x: 67.26, y: 56.64, side: 'right', calloutY: 66 },
      { gpio: 5,  silkscreen: '5',  x: 67.28, y: 60.35, side: 'right', calloutY: 76 },
      { gpio: 4,  silkscreen: '4',  x: 67.29, y: 64.16, side: 'right', calloutY: 86 },
      { gpio: 1,  silkscreen: '1',  x: 67.33, y: 67.87, side: 'right', calloutY: 95 },
    ],
  },

  // ESP32-P4-Function-EV-Board (2304x1728, 4:3 landscape)
  // Bottom J9 header uses rotated vertical badges + uniform V -> 45° -> V fanout traces
  esp32p4: {
    image: '/assets/boards/esp32-p4-function-ev-board.jpeg',
    aspectClass: 'aspect-[4/3]',
    svgWidth: 1360,
    svgHeight: 1000,
    imgRect: { x: 380, y: 140, w: 600, h: 450 },
    verticalBottomBadges: true,
    pins: [
      // Top-edge hardware interfaces
      { gpio: 52, silkscreen: 'RMII/ETH', x: 21.30, y: 18.00, side: 'top', calloutX: 29 },
      { gpio: 24, silkscreen: 'USB_D-',   x: 39.20, y: 12.00, side: 'top', calloutX: 44.5 },
      { gpio: 25, silkscreen: 'USB_D+',   x: 53.30, y: 12.00, side: 'top', calloutX: 60 },

      // Right-edge camera / display / boot
      { gpio: 49, silkscreen: 'MIPI_CSI', x: 84.50, y: 46.00, side: 'right', calloutY: 34 },
      { gpio: 35, silkscreen: 'BOOT',     x: 48.00, y: 55.50, side: 'right', calloutY: 40 },
      { gpio: 51, silkscreen: 'MIPI_DSI', x: 84.50, y: 72.00, side: 'right', calloutY: 46 },

      // Left-edge ESP32-C6-MINI-1 companion & PRG_C6 (kept above bottom J9 fanout)
      { gpio: 18, silkscreen: 'SDIO_CLK', x: 18.50, y: 79.00, side: 'left', calloutY: 44 },
      { gpio: 19, silkscreen: 'SDIO_CMD', x: 18.50, y: 84.50, side: 'left', calloutY: 50 },
      { gpio: 36, silkscreen: 'JTAG_SEL', x: 26.80, y: 86.50, side: 'left', calloutY: 56 },

      // Bottom J9 40-pin header (strictly left-to-right matching exact uniform pad grid)
      { gpio: 20, silkscreen: 'IO20', x: 47.16, y: 89.81, side: 'bottom', calloutX: 39.85 },
      { gpio: 7,  silkscreen: 'IO7',  x: 52.03, y: 89.81, side: 'bottom', calloutX: 43.68 },
      { gpio: 8,  silkscreen: 'IO8',  x: 54.46, y: 89.81, side: 'bottom', calloutX: 47.50 },
      { gpio: 1,  silkscreen: 'IO1',  x: 56.89, y: 89.81, side: 'bottom', calloutX: 51.32 },
      { gpio: 0,  silkscreen: 'IO0',  x: 59.32, y: 89.78, side: 'bottom', calloutX: 55.15 },
      { gpio: 16, silkscreen: 'IO16', x: 61.75, y: 92.72, side: 'bottom', calloutX: 58.97 },
      { gpio: 17, silkscreen: 'IO17', x: 64.18, y: 89.78, side: 'bottom', calloutX: 62.79 },
      { gpio: 37, silkscreen: 'TX0',  x: 73.90, y: 92.75, side: 'bottom', calloutX: 66.62 },
      { gpio: 38, silkscreen: 'RX0',  x: 76.33, y: 92.75, side: 'bottom', calloutX: 70.44 },
    ],
  },
};

/**
 * Board-preset-specific 2D visual overrides (when a chip family has multiple
 * distinct physical PCBs, such as XIAO ESP32-S3 vs ESP32-S3-DevKitC-1).
 */
export const BOARD_PRESET_VISUAL_CONFIGS: Record<string, BoardVisualConfig> = {
  // Seeed Studio XIAO ESP32-S3 (1024x1024, 7 castellated pads per side: xL=25.69%, xR=74.08%)
  'XIAO ESP32-S3': {
    image: '/assets/boards/xiao-esp32-s3.jpeg',
    aspectClass: 'aspect-square',
    svgWidth: 1180,
    svgHeight: 540,
    imgRect: { x: 340, y: 20, w: 500, h: 500 },
    pins: [
      // Left header — strictly top-to-bottom matching real XIAO ESP32-S3 pinout
      { gpio: 1,  silkscreen: 'D0',  x: 25.69, y: 28.93, side: 'left', calloutY: 22 },
      { gpio: 2,  silkscreen: 'D1',  x: 25.68, y: 37.04, side: 'left', calloutY: 32 },
      { gpio: 3,  silkscreen: 'D2',  x: 25.67, y: 45.12, side: 'left', calloutY: 42 },
      { gpio: 4,  silkscreen: 'D3',  x: 25.70, y: 53.18, side: 'left', calloutY: 52 },
      { gpio: 5,  silkscreen: 'D4',  x: 25.71, y: 61.27, side: 'left', calloutY: 62 },
      { gpio: 6,  silkscreen: 'D5',  x: 25.68, y: 69.32, side: 'left', calloutY: 72 },
      { gpio: 43, silkscreen: 'D6',  x: 25.70, y: 77.37, side: 'left', calloutY: 82 },

      // Right header — top 3 pads are power (5V, GND, 3V3); bottom 4 are GPIOs D10..D7
      { gpio: 9,  silkscreen: 'D10', x: 74.09, y: 53.29, side: 'right', calloutY: 49 },
      { gpio: 8,  silkscreen: 'D9',  x: 74.09, y: 61.31, side: 'right', calloutY: 60 },
      { gpio: 7,  silkscreen: 'D8',  x: 74.09, y: 69.37, side: 'right', calloutY: 71 },
      { gpio: 44, silkscreen: 'D7',  x: 74.08, y: 77.48, side: 'right', calloutY: 82 },
    ],
  },

  // Waveshare ESP32-P4-NANO (2048x2048, dual 2x13 headers: xL_out=7.80%, xR_out=91.84%)
  'Waveshare ESP32-P4-NANO': {
    image: '/assets/boards/waveshare-esp32-p4-nano.jpeg',
    aspectClass: 'aspect-square',
    svgWidth: 1540,
    svgHeight: 780,
    imgRect: { x: 520, y: 160, w: 500, h: 500 },
    pins: [
      // Top-edge onboard hardware interfaces (USB-A OTG & RJ45 Ethernet)
      { gpio: 24, silkscreen: 'USB_D-',   x: 47.00, y: 13.00, side: 'top', calloutX: 40.5 },
      { gpio: 25, silkscreen: 'USB_D+',   x: 53.00, y: 13.00, side: 'top', calloutX: 54.0 },
      { gpio: 52, silkscreen: 'RMII/ETH', x: 73.00, y: 17.00, side: 'top', calloutX: 67.5 },

      // Left edge: ESP32-C6-MINI-1 companion + outer 2x13 header (measured centroids spread evenly)
      { gpio: 18, silkscreen: 'SDIO_CLK', x: 18.00, y: 24.00, side: 'left', calloutY: 22 },
      { gpio: 19, silkscreen: 'SDIO_CMD', x: 18.00, y: 29.00, side: 'left', calloutY: 30 },
      { gpio: 0,  silkscreen: 'IO0',      x: 7.83,  y: 32.13, side: 'left', calloutY: 38 },
      { gpio: 1,  silkscreen: 'IO1',      x: 7.83,  y: 39.81, side: 'left', calloutY: 46 },
      { gpio: 7,  silkscreen: 'IO7',      x: 7.80,  y: 47.43, side: 'left', calloutY: 54 },
      { gpio: 8,  silkscreen: 'IO8',      x: 7.81,  y: 55.05, side: 'left', calloutY: 62 },
      { gpio: 16, silkscreen: 'IO16',     x: 7.80,  y: 62.69, side: 'left', calloutY: 70 },
      { gpio: 17, silkscreen: 'IO17',     x: 7.82,  y: 70.30, side: 'left', calloutY: 78 },
      { gpio: 20, silkscreen: 'IO20',     x: 7.78,  y: 78.00, side: 'left', calloutY: 86 },

      // Right edge: outer 2x13 header (measured centroids)
      { gpio: 37, silkscreen: 'TX0',      x: 91.86, y: 32.34, side: 'right', calloutY: 30 },
      { gpio: 38, silkscreen: 'RX0',      x: 91.85, y: 36.19, side: 'right', calloutY: 42 },
      { gpio: 49, silkscreen: 'MIPI_CSI', x: 91.84, y: 59.06, side: 'right', calloutY: 56 },
      { gpio: 51, silkscreen: 'MIPI_DSI', x: 91.84, y: 66.67, side: 'right', calloutY: 68 },
      { gpio: 36, silkscreen: 'JTAG_SEL', x: 91.84, y: 74.28, side: 'right', calloutY: 80 },

      // Bottom edge: BOOT push-button (aligned straight down to eliminate skew)
      { gpio: 35, silkscreen: 'BOOT',     x: 30.80, y: 85.80, side: 'bottom', calloutX: 43.8 },
    ],
  },
};

export function getBoardVisualConfig(chipTarget: ChipTarget, boardPreset?: string): BoardVisualConfig {
  if (boardPreset && BOARD_PRESET_VISUAL_CONFIGS[boardPreset]) {
    return BOARD_PRESET_VISUAL_CONFIGS[boardPreset];
  }
  return BOARD_VISUAL_CONFIGS[chipTarget] || BOARD_VISUAL_CONFIGS.esp32s3;
}

