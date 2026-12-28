import type { ChipProfile, ClockConfig } from '../../shared/types.ts';

export interface ClockPllSpec {
  id: string;
  label: string;
  freqText: string;
  subText: string;
  fill: string;
  y: number;
  h: number;
}

export interface ClockPeripheralOutput {
  id: string;
  label: string;
  valueText: string;
  sourceNote: string;
  sourceGroup: 'apb' | 'spll' | 'mspi' | 'apll' | 'mpll' | 'rtc_fast' | 'rtc_slow';
  dividerText?: string;
  fill: string;
  y: number;
}

export interface ChipClockModel {
  chipId: ChipProfile['id'];
  domainTitle: string;
  xtalDividerForRtc: 2 | 4;
  cpuPllLabel: string;
  cpuPllFreqMhz: number;
  effectiveApbMhz: number;
  cpuPllDivText: string;
  apbDivText: string;
  cpuSourceNote: string;
  rcFastKey: 'RC_FAST_8M' | 'RC_FAST_17_5M';
  rcSlowKey: 'RC_SLOW_150K' | 'RC_SLOW_136K';
  rtcFastLabel: string;
  rtcSlowLabel: string;
  bypassRoute: 'corridor' | 'below';
  bypassY: number;
  cpuRowY: number;
  plls: ClockPllSpec[];
  outputs: ClockPeripheralOutput[];
  notes: string[];
  svgWidth: number;
  svgHeight: number;
  lpBandY: number;
  rtcFastY: number;
  rtcSlowY: number;
  hasMpll: boolean;
  hasApll: boolean;
}

function fmtMhz(mhz: number): string {
  return Number.isInteger(mhz) ? `${mhz} MHz` : `${mhz.toFixed(1)} MHz`;
}

/**
 * Compute real ESP-IDF hardware APB_CLK frequency for a given chip & CPU clock.
 * - ESP32-P4: 400 MHz -> 100 MHz (/4, ECO5/exp.); 360 MHz -> 90 MHz (/4); 180 MHz -> 90 MHz (/2).
 * - All others (ESP32, S3, C3, C6, C5): fixed 80 MHz when running from PLL (240/3, 160/2, 80/1).
 */
export function computeRealApbMhz(chipId: ChipProfile['id'], cpuFreqMhz: number): number {
  if (chipId === 'esp32p4') {
    if (cpuFreqMhz >= 400) return 100;
    return 90;
  }
  return Math.min(80, cpuFreqMhz);
}

/**
 * Returns the real ESP-IDF / TRM hardware clock tree topology, domain-grouped Y layout,
 * and computed divider labels for each of the 6 supported ESP32 targets.
 */
export function buildChipClockModel(
  chip: ChipProfile,
  cfg: ClockConfig,
  psramMode: string
): ChipClockModel {
  const rcFastKey = chip.rcFastMhz === 8 ? 'RC_FAST_8M' : 'RC_FAST_17_5M';
  const rcSlowKey = chip.rcSlowKhz === 150 ? 'RC_SLOW_150K' : 'RC_SLOW_136K';
  const isRcFast = cfg.rtcFastSrc.startsWith('RC_FAST');
  const isXtalSlow = cfg.rtcSlowSrc === 'XTAL_32K';
  const isP4 = chip.id === 'esp32p4';
  const isClassic = chip.id === 'esp32';
  const isC3 = chip.id === 'esp32c3';
  const isC5 = chip.id === 'esp32c5';
  const isC6 = chip.id === 'esp32c6';
  const isS3 = chip.id === 'esp32s3';

  // Hardware-accurate RTC_FAST crystal divider: ESP32 Classic uses XTAL/4; S3/C3/C6/C5/P4 use XTAL/2
  const xtalDividerForRtc: 2 | 4 = isClassic ? 4 : 2;
  const rtcFastFreqText = isRcFast
    ? `~${chip.rcFastMhz} MHz`
    : fmtMhz(cfg.xtalMhz / xtalDividerForRtc);
  const rtcSlowFreqText = isXtalSlow ? '32.768 kHz' : `~${chip.rcSlowKhz} kHz`;

  // Primary PLL & real CPU/APB divider math per Espressif TRM
  const cpuPllLabel = isC6 || isC5 ? 'SPLL' : isP4 ? 'CPLL' : 'BBPLL';
  const effectiveApbMhz = computeRealApbMhz(chip.id, cfg.cpuFreqMhz);
  let cpuPllFreqMhz = chip.pllFreqMhz;
  let cpuPllDivText = '/2';
  let cpuSourceNote = `${cpuPllLabel} ${cpuPllFreqMhz} MHz`;
  let apbDivText = '/1';

  if (isP4) {
    if (cfg.cpuFreqMhz >= 400) {
      cpuPllFreqMhz = 400;
      cpuPllDivText = '/1';
      apbDivText = '/4';
      cpuSourceNote = 'CPLL 400 MHz (ECO5/exp.)';
    } else if (cfg.cpuFreqMhz === 360) {
      cpuPllFreqMhz = 360;
      cpuPllDivText = '/1';
      apbDivText = '/4';
      cpuSourceNote = 'CPLL 360 MHz';
    } else {
      cpuPllFreqMhz = 360;
      cpuPllDivText = '/2';
      apbDivText = '/2';
      cpuSourceNote = 'CPLL 360 MHz / 2';
    }
  } else {
    if (cfg.cpuFreqMhz === 240) {
      cpuPllFreqMhz = 480;
      cpuPllDivText = '/2';
      apbDivText = '/3';
    } else if (cfg.cpuFreqMhz === 160) {
      cpuPllFreqMhz = 480;
      cpuPllDivText = '/3';
      apbDivText = '/2';
    } else {
      cpuPllFreqMhz = 480;
      cpuPllDivText = '/6';
      apbDivText = '/1';
    }
    cpuSourceNote = `${cpuPllLabel} 480 MHz`;
  }

  // Real PLL blocks per chip silicon with explicit horizontal corridors for <= 2-bend routing
  const plls: ClockPllSpec[] = [];
  let bypassRoute: ChipClockModel['bypassRoute'] = 'below';
  let bypassY = 198;
  let cpuRowY = 112;

  if (isP4) {
    // Open horizontal corridor at y=148 between CPLL (56..114) and SPLL (180..238)
    // so XTAL Bypass travels straight to CPU MUX with ZERO bends!
    bypassRoute = 'corridor';
    bypassY = 148;
    cpuRowY = 120;
    plls.push(
      {
        id: 'cpll',
        label: 'CPLL_CLK',
        freqText: `${cpuPllFreqMhz} MHz`,
        subText: 'HP Root / CPU',
        fill: '#FFE066',
        y: 56,
        h: 58,
      },
      {
        id: 'spll',
        label: 'SPLL_CLK',
        freqText: '480 MHz',
        subText: '240 / 160 / 80 / 48M',
        fill: '#FFE066',
        y: 176,
        h: 58,
      },
      {
        id: 'mpll',
        label: 'MPLL_CLK',
        freqText: '500 MHz',
        subText: psramMode === 'hex' ? 'HEX PSRAM 200M DDR' : 'Media / EMAC',
        fill: '#FF6B9D',
        y: 326,
        h: 58,
      },
      {
        id: 'apll',
        label: 'APLL_CLK',
        freqText: '16–128 MHz',
        subText: 'Fractional Audio',
        fill: '#FFE066',
        y: 426,
        h: 58,
      }
    );
  } else if (isClassic) {
    // Open horizontal corridor at y=148 between BBPLL (60..118) and APLL (180..238)
    bypassRoute = 'corridor';
    bypassY = 148;
    cpuRowY = 118;
    plls.push(
      {
        id: 'bbpll',
        label: 'BBPLL_CLK',
        freqText: '480 MHz',
        subText: 'or 320 MHz · Wi-Fi/BT',
        fill: '#FFE066',
        y: 60,
        h: 58,
      },
      {
        id: 'apll',
        label: 'APLL_CLK',
        freqText: '16–128 MHz',
        subText: 'Fractional I2S / EMAC',
        fill: '#FFE066',
        y: 180,
        h: 58,
      }
    );
  } else {
    // Single-PLL chips (S3, C3, C6, C5): PLL feeds CPU MUX straight horizontal; XTAL bypass bends cleanly below
    bypassRoute = 'below';
    bypassY = 198;
    cpuRowY = 122;
    plls.push({
      id: isC6 || isC5 ? 'spll' : 'bbpll',
      label: isC6 || isC5 ? 'SPLL_CLK' : 'BBPLL_CLK',
      freqText: '480 MHz',
      subText: isC5
        ? `from ${cfg.xtalMhz}M · Dual-Band`
        : isC6
          ? 'from 40M · Wi-Fi 6 / 15.4'
          : 'F160M / F80M / USB 48M',
      fill: '#FFE066',
      y: 72,
      h: 64,
    });
  }

  // Band 1: APB / HP Bus Peripherals (placed cleanly beside cpuClk/apbClk)
  // Note: On ESP32-P4, SPI_CLK (80 MHz) derives directly from SPLL_F80M, so it sits in the SPLL band below!
  const apbRows: ClockPeripheralOutput[] = isP4
    ? [
        {
          id: 'ledc',
          label: 'LEDC (PWM) CLK',
          valueText: `${effectiveApbMhz} MHz`,
          sourceNote: 'APB / XTAL / RC_FAST',
          sourceGroup: 'apb',
          fill: '#38BDF8',
          y: 62,
        },
        {
          id: 'uart',
          label: 'UART_CLK',
          valueText: `${cfg.xtalMhz} MHz`,
          sourceNote: 'XTAL / APB_CLK',
          sourceGroup: 'apb',
          fill: '#FFFFFF',
          y: 120,
        },
      ]
    : [
        {
          id: 'ledc',
          label: 'LEDC (PWM) CLK',
          valueText: `${effectiveApbMhz} MHz`,
          sourceNote: isClassic ? 'APB / REF_TICK' : 'APB / XTAL / RC_FAST',
          sourceGroup: 'apb',
          fill: '#38BDF8',
          y: 62,
        },
        {
          id: 'uart',
          label: 'UART_CLK',
          valueText: `${effectiveApbMhz} MHz`,
          sourceNote: 'APB_CLK',
          sourceGroup: 'apb',
          fill: '#FFFFFF',
          y: 114,
        },
        {
          id: 'spi',
          label: 'SPI_CLK',
          valueText: `${effectiveApbMhz} MHz`,
          sourceNote: 'APB_CLK',
          sourceGroup: 'apb',
          fill: '#FFFFFF',
          y: 166,
        },
      ];

  // Band 2: High-Speed PLL / Audio / USB / Media / MSPI outputs
  // Strictly ordered SPLL -> MSPI (from SPLL) -> MPLL -> APLL to avoid overlapping signals!
  const midSpecs: Array<Omit<ClockPeripheralOutput, 'y'>> = [];
  const mspiDiv = Math.max(1, Math.round(480 / cfg.flashFreqMhz));
  const mspiRow: Omit<ClockPeripheralOutput, 'y'> = {
    id: 'mspi',
    label: `MSPI Flash (${cfg.flashMode.toUpperCase()})`,
    valueText: `${cfg.flashFreqMhz} MHz`,
    sourceNote: isP4
      ? `SPLL /${mspiDiv} · ${psramMode === 'hex' ? 'Flash (PSRAM on MPLL)' : `SPI Flash (${chip.flashFreqOptionsMhz.join('/')}M)`}`
      : chip.supportsPsram && psramMode !== 'none'
        ? `PLL /${mspiDiv} · Flash + ${psramMode.toUpperCase()} PSRAM`
        : `PLL /${mspiDiv} · Flash (${chip.flashFreqOptionsMhz.join('/')}M)`,
    sourceGroup: 'mspi',
    dividerText: `/${mspiDiv}`,
    fill: '#FF6B9D',
  };

  if (isS3) {
    midSpecs.push(
      {
        id: 'usb',
        label: 'USB-OTG / JTAG',
        valueText: '48 MHz',
        sourceNote: 'BBPLL /10',
        sourceGroup: 'spll',
        dividerText: '/10',
        fill: '#FFFFFF',
      },
      {
        id: 'i2s',
        label: 'I2S_CLK',
        valueText: '160 MHz',
        sourceNote: 'PLL_F160M (/3)',
        sourceGroup: 'spll',
        dividerText: '/3',
        fill: '#FFFFFF',
      },
      {
        id: 'lcd_cam',
        label: 'LCD_CAM_CLK',
        valueText: '160 MHz',
        sourceNote: 'PLL_F160M (/3)',
        sourceGroup: 'spll',
        dividerText: '/3',
        fill: '#FFFFFF',
      },
      mspiRow
    );
  } else if (isClassic) {
    midSpecs.push(
      mspiRow,
      {
        id: 'i2s',
        label: 'I2S_CLK',
        valueText: 'APLL / 160M',
        sourceNote: 'APLL (Audio)',
        sourceGroup: 'apll',
        fill: '#FFFFFF',
      },
      {
        id: 'emac',
        label: 'EMAC RMII_CLK',
        valueText: '50 MHz',
        sourceNote: 'APLL / Ext',
        sourceGroup: 'apll',
        fill: '#FFFFFF',
      }
    );
  } else if (isC3 || isC6 || isC5) {
    midSpecs.push(
      {
        id: 'usb_jtag',
        label: 'USB-Serial-JTAG',
        valueText: '48 MHz',
        sourceNote: `${cpuPllLabel} /10`,
        sourceGroup: 'spll',
        dividerText: '/10',
        fill: '#FFFFFF',
      },
      {
        id: 'i2s',
        label: 'I2S_CLK',
        valueText: '160 MHz',
        sourceNote: 'PLL_F160M (/3)',
        sourceGroup: 'spll',
        dividerText: '/3',
        fill: '#FFFFFF',
      },
      mspiRow
    );
  } else if (isP4) {
    // Strictly ordered: SPLL (SPI dead-straight @ 205, USB @ 255) -> MSPI (@ 305) -> MPLL (Media @ 355, EMAC @ 405) -> APLL (I2S @ 455)
    midSpecs.push(
      {
        id: 'spi',
        label: 'SPI_CLK',
        valueText: '80 MHz',
        sourceNote: 'SPLL_F80M (/6)',
        sourceGroup: 'spll',
        dividerText: '/6',
        fill: '#FFFFFF',
      },
      {
        id: 'usb_hs',
        label: 'USB 2.0 HS / JTAG',
        valueText: '48 MHz',
        sourceNote: 'SPLL /10 + UTMI',
        sourceGroup: 'spll',
        dividerText: '/10',
        fill: '#FFFFFF',
      },
      mspiRow,
      {
        id: 'media',
        label: psramMode === 'hex' ? 'PSRAM / MIPI / H.264' : 'MIPI / H.264 / PPA',
        valueText: psramMode === 'hex' ? '200 MHz' : '200–250 MHz',
        sourceNote: 'MPLL 500M / 2.5 · SPLL',
        sourceGroup: 'mpll',
        fill: '#FF6B9D',
      },
      {
        id: 'emac',
        label: 'EMAC RMII_CLK',
        valueText: '50 MHz',
        sourceNote: 'MPLL 500M /10',
        sourceGroup: 'mpll',
        dividerText: '/10',
        fill: '#FFFFFF',
      },
      {
        id: 'i2s',
        label: 'I2S_CLK',
        valueText: 'APLL / 160M',
        sourceNote: 'APLL (Audio)',
        sourceGroup: 'apll',
        fill: '#FFFFFF',
      }
    );
  }

  const midStartY = isP4 ? 205 : 244;
  const midStep = 50;
  const midRows: ClockPeripheralOutput[] = midSpecs.map((spec, idx) => ({
    ...spec,
    y: midStartY + idx * midStep,
  }));

  const lastMidBottom = midRows.length > 0 ? midRows[midRows.length - 1].y + 20 : 220;
  const lastPllBottom = plls.length > 0 ? plls[plls.length - 1].y + plls[plls.length - 1].h : 168;

  // Band 3: Low-Power / RTC Domain (guaranteed below BOTH midRows AND PLL stack!)
  const lpBandY = Math.max(lastMidBottom, lastPllBottom) + 38;
  const rtcFastY = lpBandY + 58;
  const rtcSlowY = rtcFastY + 102;

  const lpRows: ClockPeripheralOutput[] = [
    {
      id: 'rtc_fast',
      label: chip.hasLpCore ? 'LP_FAST / RTC_FAST' : 'RTC_FAST_CLK',
      valueText: rtcFastFreqText,
      sourceNote: isRcFast ? rcFastKey : `XTAL /${xtalDividerForRtc}`,
      sourceGroup: 'rtc_fast',
      fill: '#FB923C',
      y: rtcFastY,
    },
    {
      id: 'rtc_slow',
      label: chip.hasLpCore ? 'LP_SLOW / RTC_SLOW' : 'RTC_SLOW_CLK',
      valueText: rtcSlowFreqText,
      sourceNote: isXtalSlow ? 'XTAL_32K' : rcSlowKey,
      sourceGroup: 'rtc_slow',
      fill: '#A78BFA',
      y: rtcSlowY,
    },
  ];

  const svgHeight = rtcSlowY + 62;

  const notes: string[] = [];
  if (isClassic) {
    notes.push('ESP32 Classic supports 26 MHz or 40 MHz XTAL; RTC_FAST XTAL divider is fixed at /4 and APB_CLK is 80 MHz.');
  } else if (isC5) {
    notes.push('ESP32-C5 uses a 48 MHz XTAL by default for dual-band 2.4/5 GHz Wi-Fi 6; LP_FAST XTAL/2 gives 24 MHz.');
  } else if (isP4) {
    notes.push(
      'ESP32-P4: CPLL 360 MHz -> APB 90 MHz (/4); 400 MHz -> APB 100 MHz (/4, ECO5/exp.). MSPI Flash runs from SPLL (480 MHz), HEX PSRAM & EMAC from MPLL (500 MHz).'
    );
  } else if (isS3) {
    notes.push('ESP32-S3 has no APLL; I2S and LCD_CAM derive from BBPLL_F160M (480 / 3), USB from BBPLL / 10 (48 MHz).');
  } else if (isC3) {
    notes.push('ESP32-C3 is single-core RV32IMC (max 160 MHz) with USB-Serial-JTAG clocked at 48 MHz from BBPLL / 10.');
  } else if (isC6) {
    notes.push('ESP32-C6 includes an independent LP RV32IMAC core (up to 20 MHz) fed by LP_FAST / LP_SLOW MUX.');
  }

  return {
    chipId: chip.id,
    domainTitle: chip.hasLpCore ? 'HP + LP Clock Domains' : 'HP + RTC Clock Domains',
    xtalDividerForRtc,
    cpuPllLabel,
    cpuPllFreqMhz,
    effectiveApbMhz,
    cpuPllDivText,
    apbDivText,
    cpuSourceNote,
    rcFastKey,
    rcSlowKey,
    rtcFastLabel: chip.hasLpCore ? 'LP_FAST MUX' : 'RTC_FAST MUX',
    rtcSlowLabel: chip.hasLpCore ? 'LP_SLOW MUX' : 'RTC_SLOW MUX',
    bypassRoute,
    bypassY,
    cpuRowY,
    plls,
    outputs: [...apbRows, ...midRows, ...lpRows],
    notes,
    svgWidth: 1580,
    svgHeight,
    lpBandY,
    rtcFastY,
    rtcSlowY,
    hasMpll: isP4,
    hasApll: isClassic || isP4,
  };
}
