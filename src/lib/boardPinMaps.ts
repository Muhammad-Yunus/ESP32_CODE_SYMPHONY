import type { ChipTarget } from '../../shared/types.ts';

export interface BoardPinAnchor {
  gpio: number;
  silkscreen: string;
  x: number; // percentage 0..100 inside the exact board image frame
  y: number; // percentage 0..100 inside the exact board image frame
  side: 'left' | 'right' | 'top' | 'bottom';
  calloutY?: number; // optional non-overlapping slot Y in SVG overlay space (0..100)
  calloutX?: number; // optional X for top/bottom pins (0..100)
  innerRow?: boolean; // true for inner-row pins on dual-row headers (2x13 / 2x20)
  exitSide?: 'up' | 'down' | 'left' | 'right'; // optional clearance escape direction for dual-row sibling pairs
}

export interface BoardVisualConfig {
  image: string;
  aspectClass: string;
  svgWidth: number;
  svgHeight: number;
  // Exact box where the board <img> sits inside the SVG canvas (in viewBox coordinates)
  imgRect: { x: number; y: number; w: number; h: number };
  // Rotate bottom header badges vertically and enforce V -> 45° -> V fanout (used on ESP32-P4-EV J1)
  verticalBottomBadges?: boolean;
  pins: BoardPinAnchor[];
}

/**
 * Helper to generate evenly spaced vertical pad coordinates from measured first/last centroids.
 */
function linY(start: number, step: number, idx: number): number {
  return Number((start + idx * step).toFixed(2));
}

/**
 * Audited, orientation-matched hardware pin overlays for all 8 supported dev boards.
 *
 * Orientation matrix (app PCB photo vs official pinout reference):
 * - ESP32-DevKitV1:           USB top / antenna bottom (ref rotated 180°)
 * - ESP32-S3-DevKitC-1:       USB top / antenna bottom (ref rotated 180°)
 * - ESP32-C3-DevKitM-1:       USB top / antenna bottom (ref rotated 180°)
 * - ESP32-C6-DevKitC-1:       USB top / antenna bottom (ref rotated 180°)
 * - ESP32-C5-DevKitC-1:       USB top / antenna bottom (ref rotated 180°)
 * - XIAO ESP32-S3:            USB top / U.FL bottom    (ref 0°, exact match)
 * - ESP32-P4-Function-EV:     USB/RJ45 top / J1 bottom (ref rotated 90° CW)
 * - Waveshare ESP32-P4-NANO:  RF/USB-A/RJ45 top / USB-C bottom (ref rotated 180°)
 *
 * All pad coordinates are measured directly from public/assets/boards/*.jpeg gold pads.
 * Multi-pin connectors (USB ports, RJ45, MIPI-CSI/DSI FPCs) and internal SDIO lines
 * are intentionally NOT mapped as fake single-pin GPIO dots.
 */
export const BOARD_VISUAL_CONFIGS: Record<ChipTarget, BoardVisualConfig> = {
  // ESP32-DevKitV1 (2048x2048, 15 pads/side: xL=26.56%, xR=73.28%, y0=21.96%, step=4.639%)
  // Official ref rotated 180° (Micro-USB top, PCB antenna bottom)
  esp32: {
    image: '/assets/boards/esp32-devkitv1.jpeg',
    aspectClass: 'aspect-square',
    svgWidth: 1240,
    svgHeight: 660,
    imgRect: { x: 370, y: 80, w: 500, h: 500 },
    pins: [
      // GPIO0 BOOT push-button (top-left tactile switch, single GPIO0→GND button)
      { gpio: 0,  silkscreen: 'BOOT', x: 35.10, y: 10.44, side: 'left', calloutY: 6 },
      // Left header (pads 3..15 top→bottom: 1=3V3, 2=GND)
      { gpio: 15, silkscreen: 'D15', x: 26.56, y: linY(21.97, 4.639, 2),  side: 'left', calloutY: 16 },
      { gpio: 2,  silkscreen: 'D2',  x: 26.56, y: linY(21.97, 4.639, 3),  side: 'left', calloutY: 23 },
      { gpio: 4,  silkscreen: 'D4',  x: 26.56, y: linY(21.97, 4.639, 4),  side: 'left', calloutY: 30 },
      { gpio: 16, silkscreen: 'RX2', x: 26.56, y: linY(21.97, 4.639, 5),  side: 'left', calloutY: 37 },
      { gpio: 17, silkscreen: 'TX2', x: 26.56, y: linY(21.97, 4.639, 6),  side: 'left', calloutY: 44 },
      { gpio: 5,  silkscreen: 'D5',  x: 26.56, y: linY(21.97, 4.639, 7),  side: 'left', calloutY: 51 },
      { gpio: 18, silkscreen: 'D18', x: 26.56, y: linY(21.97, 4.639, 8),  side: 'left', calloutY: 58 },
      { gpio: 19, silkscreen: 'D19', x: 26.56, y: linY(21.97, 4.639, 9),  side: 'left', calloutY: 65 },
      { gpio: 21, silkscreen: 'D21', x: 26.56, y: linY(21.97, 4.639, 10), side: 'left', calloutY: 72 },
      { gpio: 3,  silkscreen: 'RX0', x: 26.56, y: linY(21.97, 4.639, 11), side: 'left', calloutY: 79 },
      { gpio: 1,  silkscreen: 'TX0', x: 26.56, y: linY(21.97, 4.639, 12), side: 'left', calloutY: 85.5 },
      { gpio: 22, silkscreen: 'D22', x: 26.56, y: linY(21.97, 4.639, 13), side: 'left', calloutY: 92 },
      { gpio: 23, silkscreen: 'D23', x: 26.56, y: linY(21.97, 4.639, 14), side: 'left', calloutY: 98.5 },

      // Right header (pads 3..14 top→bottom: 1=VIN, 2=GND, 15=EN)
      { gpio: 13, silkscreen: 'D13', x: 73.28, y: linY(21.95, 4.638, 2),  side: 'right', calloutY: 16 },
      { gpio: 12, silkscreen: 'D12', x: 73.28, y: linY(21.95, 4.638, 3),  side: 'right', calloutY: 23.5 },
      { gpio: 14, silkscreen: 'D14', x: 73.28, y: linY(21.95, 4.638, 4),  side: 'right', calloutY: 31 },
      { gpio: 27, silkscreen: 'D27', x: 73.28, y: linY(21.95, 4.638, 5),  side: 'right', calloutY: 38.5 },
      { gpio: 26, silkscreen: 'D26', x: 73.28, y: linY(21.95, 4.638, 6),  side: 'right', calloutY: 46 },
      { gpio: 25, silkscreen: 'D25', x: 73.28, y: linY(21.95, 4.638, 7),  side: 'right', calloutY: 53.5 },
      { gpio: 33, silkscreen: 'D33', x: 73.28, y: linY(21.95, 4.638, 8),  side: 'right', calloutY: 61 },
      { gpio: 32, silkscreen: 'D32', x: 73.28, y: linY(21.95, 4.638, 9),  side: 'right', calloutY: 68.5 },
      { gpio: 35, silkscreen: 'D35', x: 73.28, y: linY(21.95, 4.638, 10), side: 'right', calloutY: 76 },
      { gpio: 34, silkscreen: 'D34', x: 73.28, y: linY(21.95, 4.638, 11), side: 'right', calloutY: 83.5 },
      { gpio: 39, silkscreen: 'VN',  x: 73.28, y: linY(21.95, 4.638, 12), side: 'right', calloutY: 91 },
      { gpio: 36, silkscreen: 'VP',  x: 73.28, y: linY(21.95, 4.638, 13), side: 'right', calloutY: 98.5 },
    ],
  },

  // ESP32-S3-DevKitC-1 (2048x2048, 22 pads/side: xL=34.42%, xR=65.25%, y0=16.47%, step=3.378%)
  // Official Espressif ref rotated 180° (USB top-left, UART top-right, PCB antenna bottom)
  // Left  (USB side):  GND, GND, IO19..IO43, GND
  // Right (UART side): GND, 5V0, IO14..IO4, RST, 3V3, 3V3
  esp32s3: {
    image: '/assets/boards/esp32-s3-devkitc-1.jpeg',
    aspectClass: 'aspect-square',
    svgWidth: 1420,
    svgHeight: 900,
    imgRect: { x: 420, y: 160, w: 580, h: 580 },
    pins: [
      // Left header — pads 3..21 (1=GND, 2=GND, 22=GND)
      { gpio: 19, silkscreen: 'USB_D-', x: 34.42, y: linY(16.47, 3.378, 2),  side: 'left', calloutY: 3 },
      { gpio: 20, silkscreen: 'USB_D+', x: 34.42, y: linY(16.47, 3.378, 3),  side: 'left', calloutY: 8.3 },
      { gpio: 21, silkscreen: 'IO21',   x: 34.42, y: linY(16.47, 3.378, 4),  side: 'left', calloutY: 13.6 },
      { gpio: 47, silkscreen: 'IO47',   x: 34.42, y: linY(16.47, 3.378, 5),  side: 'left', calloutY: 18.9 },
      { gpio: 48, silkscreen: 'RGB',    x: 34.42, y: linY(16.47, 3.378, 6),  side: 'left', calloutY: 24.2 },
      { gpio: 45, silkscreen: 'IO45',   x: 34.42, y: linY(16.47, 3.378, 7),  side: 'left', calloutY: 29.5 },
      { gpio: 0,  silkscreen: 'BOOT',   x: 34.42, y: linY(16.47, 3.378, 8),  side: 'left', calloutY: 34.8 },
      { gpio: 35, silkscreen: 'IO35',   x: 34.42, y: linY(16.47, 3.378, 9),  side: 'left', calloutY: 40.1 },
      { gpio: 36, silkscreen: 'IO36',   x: 34.42, y: linY(16.47, 3.378, 10), side: 'left', calloutY: 45.4 },
      { gpio: 37, silkscreen: 'IO37',   x: 34.42, y: linY(16.47, 3.378, 11), side: 'left', calloutY: 50.7 },
      { gpio: 38, silkscreen: 'IO38',   x: 34.42, y: linY(16.47, 3.378, 12), side: 'left', calloutY: 56.0 },
      { gpio: 39, silkscreen: 'MTCK',   x: 34.42, y: linY(16.47, 3.378, 13), side: 'left', calloutY: 61.3 },
      { gpio: 40, silkscreen: 'MTDO',   x: 34.42, y: linY(16.47, 3.378, 14), side: 'left', calloutY: 66.6 },
      { gpio: 41, silkscreen: 'MTDI',   x: 34.42, y: linY(16.47, 3.378, 15), side: 'left', calloutY: 71.9 },
      { gpio: 42, silkscreen: 'MTMS',   x: 34.42, y: linY(16.47, 3.378, 16), side: 'left', calloutY: 77.2 },
      { gpio: 2,  silkscreen: 'IO2',    x: 34.42, y: linY(16.47, 3.378, 17), side: 'left', calloutY: 82.5 },
      { gpio: 1,  silkscreen: 'IO1',    x: 34.42, y: linY(16.47, 3.378, 18), side: 'left', calloutY: 87.8 },
      { gpio: 44, silkscreen: 'RX',     x: 34.42, y: linY(16.47, 3.378, 19), side: 'left', calloutY: 93.1 },
      { gpio: 43, silkscreen: 'TX',     x: 34.42, y: linY(16.47, 3.378, 20), side: 'left', calloutY: 98.4 },

      // Right header — pads 3..19 (1=GND, 2=5V0, 20=RST, 21=3V3, 22=3V3)
      { gpio: 14, silkscreen: 'IO14',   x: 65.25, y: linY(16.47, 3.378, 2),  side: 'right', calloutY: 5 },
      { gpio: 13, silkscreen: 'IO13',   x: 65.25, y: linY(16.47, 3.378, 3),  side: 'right', calloutY: 10.6 },
      { gpio: 12, silkscreen: 'IO12',   x: 65.25, y: linY(16.47, 3.378, 4),  side: 'right', calloutY: 16.2 },
      { gpio: 11, silkscreen: 'IO11',   x: 65.25, y: linY(16.47, 3.378, 5),  side: 'right', calloutY: 21.8 },
      { gpio: 10, silkscreen: 'IO10',   x: 65.25, y: linY(16.47, 3.378, 6),  side: 'right', calloutY: 27.4 },
      { gpio: 9,  silkscreen: 'IO9',    x: 65.25, y: linY(16.47, 3.378, 7),  side: 'right', calloutY: 33.0 },
      { gpio: 46, silkscreen: 'IO46',   x: 65.25, y: linY(16.47, 3.378, 8),  side: 'right', calloutY: 38.6 },
      { gpio: 3,  silkscreen: 'IO3',    x: 65.25, y: linY(16.47, 3.378, 9),  side: 'right', calloutY: 44.2 },
      { gpio: 8,  silkscreen: 'IO8',    x: 65.25, y: linY(16.47, 3.378, 10), side: 'right', calloutY: 49.8 },
      { gpio: 18, silkscreen: 'IO18',   x: 65.25, y: linY(16.47, 3.378, 11), side: 'right', calloutY: 55.4 },
      { gpio: 17, silkscreen: 'IO17',   x: 65.25, y: linY(16.47, 3.378, 12), side: 'right', calloutY: 61.0 },
      { gpio: 16, silkscreen: 'IO16',   x: 65.25, y: linY(16.47, 3.378, 13), side: 'right', calloutY: 66.6 },
      { gpio: 15, silkscreen: 'IO15',   x: 65.25, y: linY(16.47, 3.378, 14), side: 'right', calloutY: 72.2 },
      { gpio: 7,  silkscreen: 'IO7',    x: 65.25, y: linY(16.47, 3.378, 15), side: 'right', calloutY: 77.8 },
      { gpio: 6,  silkscreen: 'IO6',    x: 65.25, y: linY(16.47, 3.378, 16), side: 'right', calloutY: 83.4 },
      { gpio: 5,  silkscreen: 'IO5',    x: 65.25, y: linY(16.47, 3.378, 17), side: 'right', calloutY: 89.0 },
      { gpio: 4,  silkscreen: 'IO4',    x: 65.25, y: linY(16.47, 3.378, 18), side: 'right', calloutY: 94.6 },
    ],
  },

  // ESP32-C3-DevKitM-1 (2048x2048, 15 pads/side: xL=26.88%, xR=72.99%, y0=9.76%, step=5.088%)
  // Official Espressif ref rotated 180° (Micro-USB top, PCB antenna bottom)
  esp32c3: {
    image: '/assets/boards/esp32-c3-devkitm-1.jpeg',
    aspectClass: 'aspect-square',
    svgWidth: 1220,
    svgHeight: 560,
    imgRect: { x: 360, y: 30, w: 500, h: 500 },
    pins: [
      // Left header: GND(0), 19(1), 18(2), GND(3), 4(4), 5(5), 6(6), 7(7), GND(8), 8(9), 9(10), GND(11), 20/RX(12), 21/TX(13), GND(14)
      { gpio: 19, silkscreen: 'USB_D+', x: 26.88, y: linY(9.76, 5.088, 1),  side: 'left', calloutY: 10 },
      { gpio: 18, silkscreen: 'USB_D-', x: 26.88, y: linY(9.76, 5.088, 2),  side: 'left', calloutY: 19 },
      { gpio: 4,  silkscreen: 'IO4',    x: 26.88, y: linY(9.76, 5.088, 4),  side: 'left', calloutY: 29 },
      { gpio: 5,  silkscreen: 'IO5',    x: 26.88, y: linY(9.76, 5.088, 5),  side: 'left', calloutY: 38 },
      { gpio: 6,  silkscreen: 'IO6',    x: 26.88, y: linY(9.76, 5.088, 6),  side: 'left', calloutY: 47 },
      { gpio: 7,  silkscreen: 'IO7',    x: 26.88, y: linY(9.76, 5.088, 7),  side: 'left', calloutY: 56 },
      { gpio: 8,  silkscreen: 'RGB',    x: 26.88, y: linY(9.76, 5.088, 9),  side: 'left', calloutY: 65 },
      { gpio: 9,  silkscreen: 'BOOT',   x: 26.88, y: linY(9.76, 5.088, 10), side: 'left', calloutY: 74 },
      { gpio: 20, silkscreen: 'RX',     x: 26.88, y: linY(9.76, 5.088, 12), side: 'left', calloutY: 83 },
      { gpio: 21, silkscreen: 'TX',     x: 26.88, y: linY(9.76, 5.088, 13), side: 'left', calloutY: 92 },

      // Right header: GND(0), 5V(1), 5V(2), GND(3), 10(4), 1(5), 0(6), GND(7), RST(8), GND(9), 3(10), 2(11), 3V3(12), 3V3(13), GND(14)
      { gpio: 10, silkscreen: 'IO10',   x: 72.99, y: linY(9.76, 5.088, 4),  side: 'right', calloutY: 28 },
      { gpio: 1,  silkscreen: 'IO1',    x: 72.99, y: linY(9.76, 5.088, 5),  side: 'right', calloutY: 39 },
      { gpio: 0,  silkscreen: 'IO0',    x: 72.99, y: linY(9.76, 5.088, 6),  side: 'right', calloutY: 50 },
      { gpio: 3,  silkscreen: 'IO3',    x: 72.99, y: linY(9.76, 5.088, 10), side: 'right', calloutY: 62 },
      { gpio: 2,  silkscreen: 'IO2',    x: 72.99, y: linY(9.76, 5.088, 11), side: 'right', calloutY: 74 },
    ],
  },

  // ESP32-C6-DevKitC-1 (2048x2048, 16 pads/side: xL=31.50%, xR=68.32%, y0=24.79%, step=3.862%)
  // Official Espressif ref rotated 180° (USB top-left, UART top-right, PCB antenna bottom)
  esp32c6: {
    image: '/assets/boards/esp32-c6-devkitc-1.jpeg',
    aspectClass: 'aspect-square',
    svgWidth: 1260,
    svgHeight: 640,
    imgRect: { x: 380, y: 70, w: 500, h: 500 },
    pins: [
      // Left header: NC(0), GND(1), 12(2), 13(3), GND(4), 9(5), 18(6), 19(7), 20(8), 21(9), 22(10), 23(11), 15(12), 17/RX(13), 16/TX(14), GND(15)
      { gpio: 12, silkscreen: 'USB_D-', x: 31.50, y: linY(24.79, 3.862, 2),  side: 'left', calloutY: 12 },
      { gpio: 13, silkscreen: 'USB_D+', x: 31.50, y: linY(24.79, 3.862, 3),  side: 'left', calloutY: 19.5 },
      { gpio: 9,  silkscreen: 'BOOT',   x: 31.50, y: linY(24.79, 3.862, 5),  side: 'left', calloutY: 27 },
      { gpio: 18, silkscreen: 'IO18',   x: 31.50, y: linY(24.79, 3.862, 6),  side: 'left', calloutY: 34.5 },
      { gpio: 19, silkscreen: 'IO19',   x: 31.50, y: linY(24.79, 3.862, 7),  side: 'left', calloutY: 42 },
      { gpio: 20, silkscreen: 'IO20',   x: 31.50, y: linY(24.79, 3.862, 8),  side: 'left', calloutY: 49.5 },
      { gpio: 21, silkscreen: 'IO21',   x: 31.50, y: linY(24.79, 3.862, 9),  side: 'left', calloutY: 57 },
      { gpio: 22, silkscreen: 'IO22',   x: 31.50, y: linY(24.79, 3.862, 10), side: 'left', calloutY: 64.5 },
      { gpio: 23, silkscreen: 'IO23',   x: 31.50, y: linY(24.79, 3.862, 11), side: 'left', calloutY: 72 },
      { gpio: 15, silkscreen: 'IO15',   x: 31.50, y: linY(24.79, 3.862, 12), side: 'left', calloutY: 79.5 },
      { gpio: 17, silkscreen: 'RX',     x: 31.50, y: linY(24.79, 3.862, 13), side: 'left', calloutY: 87 },
      { gpio: 16, silkscreen: 'TX',     x: 31.50, y: linY(24.79, 3.862, 14), side: 'left', calloutY: 94.5 },

      // Right header: NC(0), GND(1), 5V0(2), 3(3), 2(4), 11(5), 10(6), 8(7), 1(8), 0(9), 7(10), 6(11), 5(12), 4(13), RST(14), 3V3(15)
      { gpio: 3,  silkscreen: 'IO3',    x: 68.32, y: linY(24.79, 3.862, 3),  side: 'right', calloutY: 16 },
      { gpio: 2,  silkscreen: 'IO2',    x: 68.32, y: linY(24.79, 3.862, 4),  side: 'right', calloutY: 23.5 },
      { gpio: 11, silkscreen: 'IO11',   x: 68.32, y: linY(24.79, 3.862, 5),  side: 'right', calloutY: 31 },
      { gpio: 10, silkscreen: 'IO10',   x: 68.32, y: linY(24.79, 3.862, 6),  side: 'right', calloutY: 38.5 },
      { gpio: 8,  silkscreen: 'RGB',    x: 68.32, y: linY(24.79, 3.862, 7),  side: 'right', calloutY: 46 },
      { gpio: 1,  silkscreen: 'IO1',    x: 68.32, y: linY(24.79, 3.862, 8),  side: 'right', calloutY: 53.5 },
      { gpio: 0,  silkscreen: 'IO0',    x: 68.32, y: linY(24.79, 3.862, 9),  side: 'right', calloutY: 61 },
      { gpio: 7,  silkscreen: 'IO7',    x: 68.32, y: linY(24.79, 3.862, 10), side: 'right', calloutY: 68.5 },
      { gpio: 6,  silkscreen: 'IO6',    x: 68.32, y: linY(24.79, 3.862, 11), side: 'right', calloutY: 76 },
      { gpio: 5,  silkscreen: 'IO5',    x: 68.32, y: linY(24.79, 3.862, 12), side: 'right', calloutY: 83.5 },
      { gpio: 4,  silkscreen: 'IO4',    x: 68.32, y: linY(24.79, 3.862, 13), side: 'right', calloutY: 91 },
    ],
  },

  // ESP32-C5-DevKitC-1 (2048x2048, 16 pads/side: xL=32.59%, xR=67.25%, y0=26.79%, step=3.743%)
  // Official Espressif ref rotated 180° (UART top-left, USB top-right, PCB antenna bottom)
  // Left:  NC, GND, 13, 14, GND, 28, NC, 5, 4, 27, 15, 23, 24, 12(RX), 11(TX), GND
  // Right: NC, GND, 5V0, 25, 26, 10, 9, 8, 7, 6, 1, 0, 3, 2, RST, 3V3
  esp32c5: {
    image: '/assets/boards/esp32-c5-devkitc-1.jpeg',
    aspectClass: 'aspect-square',
    svgWidth: 1260,
    svgHeight: 640,
    imgRect: { x: 380, y: 70, w: 500, h: 500 },
    pins: [
      // Left header
      { gpio: 13, silkscreen: 'USB_D-', x: 32.59, y: linY(26.79, 3.743, 2),  side: 'left', calloutY: 14 },
      { gpio: 14, silkscreen: 'USB_D+', x: 32.59, y: linY(26.79, 3.743, 3),  side: 'left', calloutY: 22 },
      { gpio: 28, silkscreen: 'IO28',   x: 32.59, y: linY(26.79, 3.743, 5),  side: 'left', calloutY: 30 },
      { gpio: 5,  silkscreen: 'IO5',    x: 32.59, y: linY(26.79, 3.743, 7),  side: 'left', calloutY: 38 },
      { gpio: 4,  silkscreen: 'IO4',    x: 32.59, y: linY(26.79, 3.743, 8),  side: 'left', calloutY: 46 },
      { gpio: 27, silkscreen: 'BOOT',   x: 32.59, y: linY(26.79, 3.743, 9),  side: 'left', calloutY: 54 },
      { gpio: 15, silkscreen: 'IO15',   x: 32.59, y: linY(26.79, 3.743, 10), side: 'left', calloutY: 62 },
      { gpio: 23, silkscreen: 'IO23',   x: 32.59, y: linY(26.79, 3.743, 11), side: 'left', calloutY: 70 },
      { gpio: 24, silkscreen: 'IO24',   x: 32.59, y: linY(26.79, 3.743, 12), side: 'left', calloutY: 78 },
      { gpio: 12, silkscreen: 'RX',     x: 32.59, y: linY(26.79, 3.743, 13), side: 'left', calloutY: 86 },
      { gpio: 11, silkscreen: 'TX',     x: 32.59, y: linY(26.79, 3.743, 14), side: 'left', calloutY: 94 },

      // Right header
      { gpio: 25, silkscreen: 'IO25',   x: 67.25, y: linY(26.79, 3.743, 3),  side: 'right', calloutY: 16 },
      { gpio: 26, silkscreen: 'IO26',   x: 67.25, y: linY(26.79, 3.743, 4),  side: 'right', calloutY: 23.5 },
      { gpio: 10, silkscreen: 'IO10',   x: 67.25, y: linY(26.79, 3.743, 5),  side: 'right', calloutY: 31 },
      { gpio: 9,  silkscreen: 'IO9',    x: 67.25, y: linY(26.79, 3.743, 6),  side: 'right', calloutY: 38.5 },
      { gpio: 8,  silkscreen: 'IO8',    x: 67.25, y: linY(26.79, 3.743, 7),  side: 'right', calloutY: 46 },
      { gpio: 7,  silkscreen: 'IO7',    x: 67.25, y: linY(26.79, 3.743, 8),  side: 'right', calloutY: 53.5 },
      { gpio: 6,  silkscreen: 'IO6',    x: 67.25, y: linY(26.79, 3.743, 9),  side: 'right', calloutY: 61 },
      { gpio: 1,  silkscreen: 'IO1',    x: 67.25, y: linY(26.79, 3.743, 10), side: 'right', calloutY: 68.5 },
      { gpio: 0,  silkscreen: 'IO0',    x: 67.25, y: linY(26.79, 3.743, 11), side: 'right', calloutY: 76 },
      { gpio: 3,  silkscreen: 'IO3',    x: 67.25, y: linY(26.79, 3.743, 12), side: 'right', calloutY: 83.5 },
      { gpio: 2,  silkscreen: 'IO2',    x: 67.25, y: linY(26.79, 3.743, 13), side: 'right', calloutY: 91 },
    ],
  },

  // ESP32-P4-Function-EV-Board (2304x1728, 4:3 landscape)
  // Official Espressif ESP32-P4X-Function-EV-Board ref rotated 90° CW:
  // RJ45/USB-C/USB-A at TOP, MIPI CSI/DSI on RIGHT, ESP32-C6 on LEFT, J1 2x20 header at BOTTOM.
  // Inner row y=89.82%, Outer row y=92.72%; 20 cols left→right (col 0 = GPIO45, col 19 = 5V/3V3).
  // Only the 26 REAL exposed P4 GPIO pads on J1 are mapped (no fake single-pin port dots).
  esp32p4: {
    image: '/assets/boards/esp32-p4-function-ev-board.jpeg',
    aspectClass: 'aspect-[4/3]',
    svgWidth: 1680,
    svgHeight: 1120,
    imgRect: { x: 428, y: 20, w: 680, h: 510 },
    verticalBottomBadges: true,
    pins: [
      { gpio: 45, silkscreen: 'IO45', x: 37.45, y: 92.72, side: 'bottom', calloutX: 18.75 },
      { gpio: 47, silkscreen: 'IO47', x: 39.83, y: 89.82, side: 'bottom', calloutX: 21.25, innerRow: true, exitSide: 'left' },
      { gpio: 27, silkscreen: 'IO27', x: 39.83, y: 92.72, side: 'bottom', calloutX: 23.75 },
      { gpio: 53, silkscreen: 'IO53', x: 42.26, y: 89.82, side: 'bottom', calloutX: 26.25, innerRow: true, exitSide: 'left' },
      { gpio: 46, silkscreen: 'IO46', x: 42.26, y: 92.72, side: 'bottom', calloutX: 28.75 },
      { gpio: 48, silkscreen: 'IO48', x: 44.69, y: 89.82, side: 'bottom', calloutX: 31.25, innerRow: true, exitSide: 'left' },
      { gpio: 26, silkscreen: 'IO26', x: 47.12, y: 89.82, side: 'bottom', calloutX: 33.75, innerRow: true, exitSide: 'left' },
      { gpio: 54, silkscreen: 'IO54', x: 47.12, y: 92.72, side: 'bottom', calloutX: 36.25 },
      { gpio: 33, silkscreen: 'IO33', x: 49.55, y: 89.82, side: 'bottom', calloutX: 38.75, innerRow: true, exitSide: 'left' },
      { gpio: 32, silkscreen: 'IO32', x: 54.41, y: 92.72, side: 'bottom', calloutX: 41.25 },
      { gpio: 0,  silkscreen: 'IO0',  x: 56.84, y: 89.82, side: 'bottom', calloutX: 43.75, innerRow: true, exitSide: 'left' },
      { gpio: 36, silkscreen: 'IO36', x: 56.84, y: 92.72, side: 'bottom', calloutX: 46.25 },
      { gpio: 2,  silkscreen: 'IO2',  x: 59.27, y: 89.82, side: 'bottom', calloutX: 48.75, innerRow: true, exitSide: 'left' },
      { gpio: 1,  silkscreen: 'IO1',  x: 59.27, y: 92.72, side: 'bottom', calloutX: 51.25 },
      { gpio: 3,  silkscreen: 'IO3',  x: 61.69, y: 89.82, side: 'bottom', calloutX: 53.75, innerRow: true, exitSide: 'left' },
      { gpio: 4,  silkscreen: 'IO4',  x: 64.16, y: 92.72, side: 'bottom', calloutX: 56.25 },
      { gpio: 6,  silkscreen: 'IO6',  x: 66.56, y: 89.82, side: 'bottom', calloutX: 58.75, innerRow: true, exitSide: 'left' },
      { gpio: 5,  silkscreen: 'IO5',  x: 66.56, y: 92.72, side: 'bottom', calloutX: 61.25 },
      { gpio: 20, silkscreen: 'IO20', x: 69.03, y: 89.82, side: 'bottom', calloutX: 63.75, innerRow: true, exitSide: 'left' },
      { gpio: 21, silkscreen: 'IO21', x: 71.43, y: 89.82, side: 'bottom', calloutX: 66.25, innerRow: true, exitSide: 'left' },
      { gpio: 22, silkscreen: 'IO22', x: 71.43, y: 92.72, side: 'bottom', calloutX: 68.75 },
      { gpio: 38, silkscreen: 'RX0',  x: 73.93, y: 92.72, side: 'bottom', calloutX: 71.25 },
      { gpio: 23, silkscreen: 'IO23', x: 76.54, y: 89.82, side: 'bottom', calloutX: 73.75, innerRow: true, exitSide: 'left' },
      { gpio: 37, silkscreen: 'TX0',  x: 76.54, y: 92.72, side: 'bottom', calloutX: 76.25 },
      { gpio: 8,  silkscreen: 'SCL',  x: 78.95, y: 89.82, side: 'bottom', calloutX: 78.75, innerRow: true, exitSide: 'right' },
      { gpio: 7,  silkscreen: 'SDA',  x: 81.39, y: 89.82, side: 'bottom', calloutX: 81.25, innerRow: true, exitSide: 'right' },
    ],
  },
};

/**
 * Board-preset-specific 2D visual overrides (when a chip family has multiple
 * distinct physical PCBs, such as XIAO ESP32-S3 or Waveshare ESP32-P4-NANO).
 */
export const BOARD_PRESET_VISUAL_CONFIGS: Record<string, BoardVisualConfig> = {
  // Seeed Studio XIAO ESP32-S3 (1024x1024, 7 castellated pads/side: xL=24.82%, xR=74.87%, y0=28.94%, step=8.085%)
  // Official ref orientation matches exactly (USB-C top, U.FL bottom, 0°)
  'XIAO ESP32-S3': {
    image: '/assets/boards/xiao-esp32-s3.jpeg',
    aspectClass: 'aspect-square',
    svgWidth: 1180,
    svgHeight: 540,
    imgRect: { x: 340, y: 20, w: 500, h: 500 },
    pins: [
      // Left header — D0..D6 top→bottom
      { gpio: 1,  silkscreen: 'D0',  x: 24.82, y: linY(28.94, 8.085, 0), side: 'left', calloutY: 22 },
      { gpio: 2,  silkscreen: 'D1',  x: 24.82, y: linY(28.94, 8.085, 1), side: 'left', calloutY: 32 },
      { gpio: 3,  silkscreen: 'D2',  x: 24.82, y: linY(28.94, 8.085, 2), side: 'left', calloutY: 42 },
      { gpio: 4,  silkscreen: 'D3',  x: 24.82, y: linY(28.94, 8.085, 3), side: 'left', calloutY: 52 },
      { gpio: 5,  silkscreen: 'D4',  x: 24.82, y: linY(28.94, 8.085, 4), side: 'left', calloutY: 62 },
      { gpio: 6,  silkscreen: 'D5',  x: 24.82, y: linY(28.94, 8.085, 5), side: 'left', calloutY: 72 },
      { gpio: 43, silkscreen: 'D6',  x: 24.82, y: linY(28.94, 8.085, 6), side: 'left', calloutY: 82 },

      // Right header — top 3 pads are VBUS/GND/3V3; bottom 4 are D10..D7
      { gpio: 9,  silkscreen: 'D10', x: 74.87, y: linY(28.94, 8.085, 3), side: 'right', calloutY: 49 },
      { gpio: 8,  silkscreen: 'D9',  x: 74.87, y: linY(28.94, 8.085, 4), side: 'right', calloutY: 60 },
      { gpio: 7,  silkscreen: 'D8',  x: 74.87, y: linY(28.94, 8.085, 5), side: 'right', calloutY: 71 },
      { gpio: 44, silkscreen: 'D7',  x: 74.87, y: linY(28.94, 8.085, 6), side: 'right', calloutY: 82 },
    ],
  },

  // Waveshare ESP32-P4-NANO (2048x2048, dual 2x13 headers: 28 exposed P4 GPIOs)
  // Official Waveshare ESP32-P4-NANO-WIFI6 ref rotated 180°:
  // RF/USB-A/RJ45 at TOP, USB-C/RESET/BOOT at BOTTOM, MIC+2x13 LEFT, Speaker+2x13 RIGHT.
  // Left  2x13: outer x=7.94%,  inner x=11.81% (11 P4 GPIOs, GPIO0 is near bottom row 10!)
  // Right 2x13: inner x=88.20%, outer x=92.10% (17 P4 GPIOs, GPIO36 top row 0, TX0/RX0 near bottom!)
  // Only the 28 REAL exposed header pins are mapped (no fake single-pin connector dots).
  'Waveshare ESP32-P4-NANO': {
    image: '/assets/boards/waveshare-esp32-p4-nano.jpeg',
    aspectClass: 'aspect-square',
    svgWidth: 1780,
    svgHeight: 920,
    imgRect: { x: 600, y: 170, w: 580, h: 580 },
    pins: [
      // Left 2x13 header (top near MIC → bottom near RESET/BOOT)
      // Row 0: GND/GND | Row 1: C5_BOOT/USBD_N | Row 2: C5_U0TXD/USBD_P
      { gpio: 45, silkscreen: 'IO45', x: 11.81, y: 43.90, side: 'left', calloutY: 20, innerRow: true },
      { gpio: 46, silkscreen: 'IO46', x: 11.81, y: 47.64, side: 'left', calloutY: 27, innerRow: true },
      { gpio: 47, silkscreen: 'IO47', x: 11.81, y: 51.57, side: 'left', calloutY: 34, innerRow: true, exitSide: 'up' },
      { gpio: 48, silkscreen: 'IO48', x: 7.94,  y: 51.57, side: 'left', calloutY: 41 },
      { gpio: 54, silkscreen: 'IO54', x: 11.81, y: 55.37, side: 'left', calloutY: 48, innerRow: true, exitSide: 'up' },
      { gpio: 53, silkscreen: 'IO53', x: 7.94,  y: 55.37, side: 'left', calloutY: 55 },
      { gpio: 6,  silkscreen: 'IO6',  x: 7.94,  y: 59.10, side: 'left', calloutY: 62 },
      { gpio: 2,  silkscreen: 'IO2',  x: 11.81, y: 59.10, side: 'left', calloutY: 69, innerRow: true, exitSide: 'down' },
      { gpio: 3,  silkscreen: 'IO3',  x: 11.81, y: 63.02, side: 'left', calloutY: 76, innerRow: true },
      { gpio: 1,  silkscreen: 'IO1',  x: 7.94,  y: 66.74, side: 'left', calloutY: 83 },
      { gpio: 0,  silkscreen: 'IO0',  x: 7.94,  y: 70.60, side: 'left', calloutY: 90 },

      // Right 2x13 header (top near Speaker → bottom near USB-C)
      // Row 0: IO36/GND | Row 1: IO33/IO32 | Row 2: IO27/IO26 | Row 3: GND/IO25 | Row 4: IO24/3V3
      // Row 5: IO22/IO21 | Row 6: GND/IO20 | Row 7: IO4/IO5 | Row 8: IO38/GND | Row 9: IO37/IO23
      // Row 10: GND/IO8 | Row 11: 5V/IO7 | Row 12: 5V/3V3
      { gpio: 36, silkscreen: 'IO36', x: 88.20, y: 32.56, side: 'right', calloutY: 7.0,  innerRow: true },
      { gpio: 33, silkscreen: 'IO33', x: 88.20, y: 36.52, side: 'right', calloutY: 12.5, innerRow: true, exitSide: 'up' },
      { gpio: 32, silkscreen: 'IO32', x: 92.10, y: 36.52, side: 'right', calloutY: 18.0 },
      { gpio: 27, silkscreen: 'IO27', x: 88.20, y: 40.22, side: 'right', calloutY: 23.5, innerRow: true, exitSide: 'up' },
      { gpio: 26, silkscreen: 'IO26', x: 92.10, y: 40.22, side: 'right', calloutY: 29.0 },
      { gpio: 25, silkscreen: 'IO25', x: 92.10, y: 44.13, side: 'right', calloutY: 34.5 },
      { gpio: 24, silkscreen: 'IO24', x: 88.20, y: 47.83, side: 'right', calloutY: 40.0, innerRow: true },
      { gpio: 22, silkscreen: 'IO22', x: 88.20, y: 51.73, side: 'right', calloutY: 45.5, innerRow: true, exitSide: 'up' },
      { gpio: 21, silkscreen: 'IO21', x: 92.10, y: 51.73, side: 'right', calloutY: 51.0 },
      { gpio: 20, silkscreen: 'IO20', x: 92.10, y: 55.45, side: 'right', calloutY: 56.5 },
      { gpio: 4,  silkscreen: 'IO4',  x: 88.20, y: 59.33, side: 'right', calloutY: 62.0, innerRow: true, exitSide: 'up' },
      { gpio: 5,  silkscreen: 'IO5',  x: 92.10, y: 59.33, side: 'right', calloutY: 67.5 },
      { gpio: 38, silkscreen: 'RX0',  x: 88.20, y: 63.03, side: 'right', calloutY: 73.0, innerRow: true },
      { gpio: 37, silkscreen: 'TX0',  x: 88.20, y: 66.98, side: 'right', calloutY: 78.5, innerRow: true, exitSide: 'up' },
      { gpio: 23, silkscreen: 'IO23', x: 92.10, y: 66.98, side: 'right', calloutY: 84.0 },
      { gpio: 8,  silkscreen: 'SCL',  x: 92.10, y: 70.64, side: 'right', calloutY: 89.5 },
      { gpio: 7,  silkscreen: 'SDA',  x: 92.10, y: 74.61, side: 'right', calloutY: 95.0 },
    ],
  },
};

export function getBoardVisualConfig(chipTarget: ChipTarget, boardPreset?: string): BoardVisualConfig {
  if (boardPreset && BOARD_PRESET_VISUAL_CONFIGS[boardPreset]) {
    return BOARD_PRESET_VISUAL_CONFIGS[boardPreset];
  }
  return BOARD_VISUAL_CONFIGS[chipTarget] || BOARD_VISUAL_CONFIGS.esp32s3;
}
