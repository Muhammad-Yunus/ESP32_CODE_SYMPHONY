import fs from 'fs';
import path from 'path';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  applyChipTargetSwitch,
  buildDefaultPartitions,
  db,
  seedDefaultProject,
  uid,
} from '../db/index.ts';
import * as schema from '../db/schema.ts';
import { getAllChipProfiles, getChipProfile, isValidChipTarget } from '../chipProfiles/index.ts';
import { computeEstimatesAndWarnings } from '../services/resourceEstimator.ts';
import {
  auditProjectAlignment,
  generateArtifacts,
  loadExistingProjectFiles,
  writeArtifactsToWorkspace,
} from '../services/codegen.ts';
import { buildZipArchive } from '../services/zipBuilder.ts';
import { writeSkillArtifactsToWorkspace } from '../services/skillsGenerator.ts';
import { importPartitionsCsv, importSdkconfigText } from '../services/kconfigSync.ts';
import {
  detectIdfEnvironment,
  resolveSafeWorkspacePath,
} from '../services/idfRunner.ts';
import { logger } from '../services/logger.ts';
import type {
  ChipTarget,
  DmaDirection,
  DriveStrength,
  KconfigCategory,
  PartitionType,
  PinIoMode,
  ProjectFullState,
  PullMode,
  RtosSyncType,
  SleepMode,
  WsServerMessage,
} from '../../shared/types.ts';

function loadFullProjectState(projectId: string): ProjectFullState | null {
  const project = db.select().from(schema.projects).where(eq(schema.projects.id, projectId)).get();
  if (!project) return null;

  const pins = db.select().from(schema.pinAssignments).where(eq(schema.pinAssignments.projectId, projectId)).all();
  const rtosTasks = db.select().from(schema.rtosTasks).where(eq(schema.rtosTasks.projectId, projectId)).all();
  const rtosSyncObjects = db.select().from(schema.rtosSyncObjects).where(eq(schema.rtosSyncObjects.projectId, projectId)).all();
  const partitions = db
    .select()
    .from(schema.partitions)
    .where(eq(schema.partitions.projectId, projectId))
    .orderBy(asc(schema.partitions.orderIndex))
    .all();
  const clockConfig = db.select().from(schema.clockConfigs).where(eq(schema.clockConfigs.projectId, projectId)).get();
  const dmaChannels = db
    .select()
    .from(schema.dmaChannels)
    .where(eq(schema.dmaChannels.projectId, projectId))
    .orderBy(asc(schema.dmaChannels.channelIdx))
    .all();
  const ledcTimers = db
    .select()
    .from(schema.ledcTimers)
    .where(eq(schema.ledcTimers.projectId, projectId))
    .orderBy(asc(schema.ledcTimers.timerIdx))
    .all();
  const ledcChannels = db
    .select()
    .from(schema.ledcChannels)
    .where(eq(schema.ledcChannels.projectId, projectId))
    .orderBy(asc(schema.ledcChannels.channelIdx))
    .all();
  const adcConfigs = db.select().from(schema.adcConfigs).where(eq(schema.adcConfigs.projectId, projectId)).all();
  const sleepConfig = db.select().from(schema.sleepConfigs).where(eq(schema.sleepConfigs.projectId, projectId)).get();
  const kconfigOverrides = db.select().from(schema.kconfigOverrides).where(eq(schema.kconfigOverrides.projectId, projectId)).all();
  const managedComponents = db.select().from(schema.managedComponents).where(eq(schema.managedComponents.projectId, projectId)).all();
  const buildLogs = db
    .select()
    .from(schema.buildLogs)
    .where(eq(schema.buildLogs.projectId, projectId))
    .orderBy(desc(schema.buildLogs.createdAt))
    .limit(20)
    .all();

  const normalizedProject = {
    ...project,
    chipTarget: project.chipTarget as ChipTarget,
  };
  const profile = getChipProfile(normalizedProject.chipTarget);

  const normalizedPins = pins.map((p) => ({
    ...p,
    ioMode: p.ioMode as PinIoMode,
    pullMode: p.pullMode as PullMode,
    driveStrength: p.driveStrength as DriveStrength,
  }));
  const normalizedTasks = rtosTasks.map((t) => ({
    ...t,
    coreAffinity: (t.coreAffinity === 1 ? 1 : t.coreAffinity === -1 ? -1 : 0) as -1 | 0 | 1,
  }));
  const normalizedSync = rtosSyncObjects.map((s) => ({
    ...s,
    type: s.type as RtosSyncType,
  }));
  const normalizedParts = partitions.map((p) => ({
    ...p,
    type: p.type as PartitionType,
  }));
  const normalizedDma = dmaChannels.map((d) => ({
    ...d,
    direction: d.direction as DmaDirection,
  }));
  const normalizedAdc = adcConfigs.map((a) => ({
    ...a,
    unit: (a.unit === 'ADC2' ? 'ADC2' : 'ADC1') as 'ADC1' | 'ADC2',
  }));
  const normalizedSleep = sleepConfig
    ? { ...sleepConfig, mode: sleepConfig.mode as SleepMode }
    : {
        id: 'default',
        projectId,
        mode: 'deep' as SleepMode,
        wakeupSourcesJson: '["timer"]',
        batteryMah: 2500,
        activeCurrentMa: 120,
        sleepCurrentUa: 10,
        activeMs: 250,
        sleepMs: 59750,
      };
  const normalizedKconfig = kconfigOverrides.map((k) => ({
    ...k,
    category: k.category as KconfigCategory,
  }));
  const normalizedClock = clockConfig || {
    id: 'default',
    projectId,
    xtalMhz: profile.defaultXtalMhz,
    cpuFreqMhz: profile.id === 'esp32p4' ? 360 : profile.maxCpuFreqMhz,
    apbFreqMhz: profile.apbFreqMhz,
    rtcFastSrc: profile.rcFastMhz === 8 ? 'RC_FAST_8M' : 'RC_FAST_17_5M',
    rtcSlowSrc: profile.rcSlowKhz === 150 ? 'RC_SLOW_150K' : 'RC_SLOW_136K',
    flashFreqMhz: 80,
    flashMode: 'dio',
  };
  const normalizedLogs = buildLogs.map((l) => ({
    ...l,
    status: l.status as 'running' | 'success' | 'error' | 'unavailable',
  }));

  const { estimates, warnings } = computeEstimatesAndWarnings({
    project: normalizedProject,
    pins: normalizedPins,
    rtosTasks: normalizedTasks,
    rtosSyncObjects: normalizedSync,
    partitions: normalizedParts,
    clockConfig: normalizedClock,
    dmaChannels: normalizedDma,
    ledcTimers,
    adcConfigs: normalizedAdc,
    sleepConfig: normalizedSleep,
    kconfigOverrides: normalizedKconfig,
  });

  return {
    project: normalizedProject,
    pins: normalizedPins,
    rtosTasks: normalizedTasks,
    rtosSyncObjects: normalizedSync,
    partitions: normalizedParts,
    clockConfig: normalizedClock,
    dmaChannels: normalizedDma,
    ledcTimers,
    ledcChannels,
    adcConfigs: normalizedAdc,
    sleepConfig: normalizedSleep,
    kconfigOverrides: normalizedKconfig,
    managedComponents,
    buildLogs: normalizedLogs,
    estimates,
    warnings,
  };
}

function touchProject(projectId: string) {
  db.update(schema.projects)
    .set({ updatedAt: new Date().toISOString() })
    .where(eq(schema.projects.id, projectId))
    .run();
}

function requireProject(projectId: string, res: Response) {
  const proj = db.select().from(schema.projects).where(eq(schema.projects.id, projectId)).get();
  if (!proj) {
    res.status(404).json({ error: `Project "${projectId}" not found` });
    return null;
  }
  return proj;
}

export function createApiRouter(broadcast: (msg: WsServerMessage) => void): Router {
  const router = Router();

  // Structured HTTP request/response logger
  router.use((req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();
    res.on('finish', () => {
      const durationMs = Date.now() - start;
      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
      logger[level]('http', `${req.method} ${req.originalUrl}`, { status: res.statusCode, durationMs });
    });
    next();
  });

  const emitUpdated = (projectId: string) => {
    broadcast({
      type: 'state_updated',
      projectId,
      timestamp: new Date().toISOString(),
    });
  };

  // Runtime server logs (diagnostics)
  router.get('/logs', (req: Request, res: Response) => {
    const limit = Number(req.query.limit) || 100;
    res.json({ logs: logger.getRecent(limit) });
  });

  // Environment & Chip Profiles
  router.get('/env', (req: Request, res: Response) => {
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
    const proj = projectId
      ? db.select().from(schema.projects).where(eq(schema.projects.id, projectId)).get()
      : undefined;
    res.json(detectIdfEnvironment(proj?.idfPath));
  });

  router.get('/chips', (_req: Request, res: Response) => {
    res.json(getAllChipProfiles());
  });

  // Projects list & CRUD
  router.get('/projects', (_req: Request, res: Response) => {
    const rows = db.select().from(schema.projects).orderBy(desc(schema.projects.updatedAt)).all();
    res.json(rows);
  });

  router.post('/projects', (req: Request, res: Response) => {
    const schemaBody = z.object({
      name: z.string().min(1).max(64),
      chipTarget: z.string().refine(isValidChipTarget),
      boardPreset: z.string().optional(),
      flashSizeMb: z.number().int().min(2).max(64).optional(),
      psramMode: z.enum(['none', 'quad', 'octal', 'hex']).optional(),
      presetId: z
        .enum([
          'empty',
          'blink_led',
          'hello_world',
          'iot_sensor',
          'wifi_ble',
          'thread_zigbee',
          'ethernet',
          'board_demo',
        ])
        .optional()
        .default('empty'),
    });
    const parsed = schemaBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const profile = getChipProfile(parsed.data.chipTarget);
    if (
      parsed.data.flashSizeMb !== undefined &&
      !profile.flashSizeOptionsMb.includes(parsed.data.flashSizeMb)
    ) {
      res.status(400).json({
        error: `Flash size ${parsed.data.flashSizeMb}MB is invalid for ${profile.shortName}. Valid: ${profile.flashSizeOptionsMb.join(', ')}MB.`,
      });
      return;
    }
    if (
      parsed.data.psramMode !== undefined &&
      (!profile.psramModes.includes(parsed.data.psramMode) ||
        (!profile.supportsPsram && parsed.data.psramMode !== 'none'))
    ) {
      res.status(400).json({
        error: `PSRAM mode "${parsed.data.psramMode}" is unsupported on ${profile.shortName}. Valid: ${profile.psramModes.join(', ')}.`,
      });
      return;
    }
    const id = seedDefaultProject(
      parsed.data.chipTarget,
      parsed.data.name,
      parsed.data.boardPreset,
      undefined,
      parsed.data.presetId,
      {
        flashSizeMb: parsed.data.flashSizeMb,
        psramMode: parsed.data.psramMode,
      }
    );
    res.status(201).json(loadFullProjectState(id));
  });

  router.get('/projects/:id', (req: Request, res: Response) => {
    const state = loadFullProjectState(String(req.params.id));
    if (!state) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    res.json(state);
  });

  router.patch('/projects/:id', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const existing = requireProject(id, res);
    if (!existing) return;

    const bodySchema = z.object({
      name: z.string().min(1).max(64).optional(),
      chipTarget: z.string().refine(isValidChipTarget).optional(),
      boardPreset: z.string().min(1).max(64).optional(),
      workspacePath: z.string().min(1).max(260).optional(),
      idfPath: z.string().max(260).optional(),
      flashSizeMb: z.number().int().min(2).max(64).optional(),
      psramMode: z.enum(['none', 'quad', 'octal', 'hex']).optional(),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    if (parsed.data.chipTarget && parsed.data.chipTarget !== existing.chipTarget) {
      applyChipTargetSwitch(id, parsed.data.chipTarget, parsed.data.boardPreset);
    } else {
      const profile = getChipProfile(existing.chipTarget);
      if (
        parsed.data.flashSizeMb !== undefined &&
        !profile.flashSizeOptionsMb.includes(parsed.data.flashSizeMb)
      ) {
        res.status(400).json({
          error: `Flash size ${parsed.data.flashSizeMb}MB is invalid for ${profile.shortName}. Valid: ${profile.flashSizeOptionsMb.join(', ')}MB.`,
        });
        return;
      }
      if (
        parsed.data.psramMode !== undefined &&
        (!profile.psramModes.includes(parsed.data.psramMode) ||
          (!profile.supportsPsram && parsed.data.psramMode !== 'none'))
      ) {
        res.status(400).json({
          error: `PSRAM mode "${parsed.data.psramMode}" is unsupported on ${profile.shortName}. Valid: ${profile.psramModes.join(', ')}.`,
        });
        return;
      }
      const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
      if (parsed.data.name) updates.name = parsed.data.name.replace(/[^a-zA-Z0-9_-]/g, '_');
      if (parsed.data.boardPreset) updates.boardPreset = parsed.data.boardPreset;
      if (parsed.data.idfPath !== undefined) updates.idfPath = parsed.data.idfPath.trim();
      if (parsed.data.flashSizeMb) updates.flashSizeMb = parsed.data.flashSizeMb;
      if (parsed.data.psramMode) updates.psramMode = parsed.data.psramMode;
      if (parsed.data.workspacePath) {
        try {
          updates.workspacePath = resolveSafeWorkspacePath(parsed.data.workspacePath);
        } catch (err) {
          res.status(400).json({ error: (err as Error).message });
          return;
        }
      }
      db.update(schema.projects).set(updates).where(eq(schema.projects.id, id)).run();

      // Apply per-board default Kconfig overrides (e.g., ESP32-P4 silicon revision) when switching board presets
      if (parsed.data.boardPreset && parsed.data.boardPreset !== existing.boardPreset) {
        const nextBoard = profile.boards.find(
          (b) => b.id === parsed.data.boardPreset || b.name === parsed.data.boardPreset
        );
        if (nextBoard?.defaultKconfigOverrides) {
          for (const [key, value] of Object.entries(nextBoard.defaultKconfigOverrides)) {
            const existingKc = db
              .select()
              .from(schema.kconfigOverrides)
              .where(and(eq(schema.kconfigOverrides.projectId, id), eq(schema.kconfigOverrides.key, key)))
              .get();
            if (existingKc) {
              db.update(schema.kconfigOverrides)
                .set({ value, category: 'system' })
                .where(eq(schema.kconfigOverrides.id, existingKc.id))
                .run();
            } else {
              db.insert(schema.kconfigOverrides)
                .values({ id: uid(), projectId: id, key, value, category: 'system' })
                .run();
            }
          }
          if (
            existing.chipTarget === 'esp32p4' &&
            nextBoard.defaultKconfigOverrides.CONFIG_ESP32P4_SELECTS_REV_LESS_V3 === 'y'
          ) {
            const currentClock = db
              .select()
              .from(schema.clockConfigs)
              .where(eq(schema.clockConfigs.projectId, id))
              .get();
            if (currentClock && currentClock.cpuFreqMhz >= 400) {
              db.update(schema.clockConfigs)
                .set({ cpuFreqMhz: 360, apbFreqMhz: 90 })
                .where(eq(schema.clockConfigs.projectId, id))
                .run();
            }
          }
        }
      }

      // Re-fit partition table if user reduced Flash size below current layout end
      if (parsed.data.flashSizeMb && parsed.data.flashSizeMb < existing.flashSizeMb) {
        const currentParts = db
          .select()
          .from(schema.partitions)
          .where(eq(schema.partitions.projectId, id))
          .all();
        const maxEndBytes = currentParts.reduce(
          (maxEnd, p) => Math.max(maxEnd, parseInt(p.offsetHex, 16) + p.sizeBytes),
          0
        );
        if (maxEndBytes > parsed.data.flashSizeMb * 1024 * 1024) {
          db.delete(schema.partitions).where(eq(schema.partitions.projectId, id)).run();
          for (const part of buildDefaultPartitions(id, parsed.data.flashSizeMb)) {
            db.insert(schema.partitions).values(part).run();
          }
        }
      }
    }

    emitUpdated(id);
    res.json(loadFullProjectState(id));
  });

  router.delete('/projects/:id', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const existing = requireProject(id, res);
    if (!existing) return;
    db.delete(schema.projects).where(eq(schema.projects.id, id)).run();
    logger.info('db', 'Deleted project', { projectId: id, name: existing.name });
    res.json({ ok: true, deletedId: id });
  });

  // Pins CRUD
  router.put('/projects/:id/pins', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    const proj = requireProject(projectId, res);
    if (!proj) return;

    const bodySchema = z.object({
      gpioNum: z.number().int().min(0).max(60),
      peripheral: z.string().min(1).max(32),
      signal: z.string().min(1).max(40),
      userLabel: z.string().max(32).optional().default('').transform((s) => s.trim()),
      ioMode: z.enum(['input', 'output', 'input_output', 'open_drain', 'analog', 'disabled']),
      pullMode: z.enum(['none', 'pullup', 'pulldown', 'pullup_pulldown']),
      driveStrength: z.number().int().min(0).max(3),
      isRtcWakeup: z.boolean(),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    const existing = db
      .select()
      .from(schema.pinAssignments)
      .where(and(eq(schema.pinAssignments.projectId, projectId), eq(schema.pinAssignments.gpioNum, parsed.data.gpioNum)))
      .get();

    if (existing) {
      db.update(schema.pinAssignments).set(parsed.data).where(eq(schema.pinAssignments.id, existing.id)).run();
    } else {
      db.insert(schema.pinAssignments).values({ id: uid(), projectId, ...parsed.data }).run();
    }

    // Keep ADC config table 1:1 synchronized with Pinout analog/ADC assignments
    const profile = getChipProfile(proj.chipTarget);
    const pinCap = profile.pins.find((cp) => cp.gpio === parsed.data.gpioNum);
    const isAdcAssignment =
      Boolean(pinCap?.adc) &&
      (parsed.data.ioMode === 'analog' ||
        parsed.data.peripheral === 'ADC1' ||
        parsed.data.peripheral === 'ADC2' ||
        /^ADC[12]_CH\d+/.test(parsed.data.signal));
    const existingAdc = db
      .select()
      .from(schema.adcConfigs)
      .where(and(eq(schema.adcConfigs.projectId, projectId), eq(schema.adcConfigs.gpioNum, parsed.data.gpioNum)))
      .get();
    if (isAdcAssignment && pinCap?.adc) {
      if (!existingAdc) {
        db.insert(schema.adcConfigs)
          .values({
            id: uid(),
            projectId,
            unit: pinCap.adc.unit,
            channel: pinCap.adc.channel,
            gpioNum: parsed.data.gpioNum,
            attenuation: '12dB',
            bitWidth: 12,
            enableCali: true,
          })
          .run();
        logger.info('config', 'Auto-created ADC config from Pinout assignment', {
          projectId,
          gpioNum: parsed.data.gpioNum,
          unit: pinCap.adc.unit,
          channel: pinCap.adc.channel,
        });
      }
    } else if (existingAdc) {
      db.delete(schema.adcConfigs).where(eq(schema.adcConfigs.id, existingAdc.id)).run();
      logger.info('config', 'Removed stale ADC config after Pinout changed to non-analog', {
        projectId,
        gpioNum: parsed.data.gpioNum,
      });
    }

    touchProject(projectId);
    logger.info('config', 'Updated pin assignment', {
      projectId,
      gpioNum: parsed.data.gpioNum,
      peripheral: parsed.data.peripheral,
      signal: parsed.data.signal,
      userLabel: parsed.data.userLabel,
      ioMode: parsed.data.ioMode,
    });
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  router.delete('/projects/:id/pins/:gpio', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    if (!requireProject(projectId, res)) return;
    const gpioNum = Number(req.params.gpio);
    if (!Number.isInteger(gpioNum)) {
      res.status(400).json({ error: 'Invalid GPIO number' });
      return;
    }
    db.delete(schema.pinAssignments)
      .where(and(eq(schema.pinAssignments.projectId, projectId), eq(schema.pinAssignments.gpioNum, gpioNum)))
      .run();
    db.delete(schema.adcConfigs)
      .where(and(eq(schema.adcConfigs.projectId, projectId), eq(schema.adcConfigs.gpioNum, gpioNum)))
      .run();
    touchProject(projectId);
    logger.info('config', 'Deleted pin assignment', { projectId, gpioNum });
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  // FreeRTOS Tasks
  router.post('/projects/:id/tasks', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    const proj = requireProject(projectId, res);
    if (!proj) return;
    const profile = getChipProfile(proj.chipTarget);
    const bodySchema = z.object({
      name: z.string().min(1).max(32),
      coreAffinity: z.number().int().min(-1).max(1),
      stackSize: z.number().int().min(1024).max(65536),
      priority: z.number().int().min(0).max(24),
      entryFn: z.string().min(1).max(48).optional(),
      isStaticAlloc: z.boolean().optional(),
      enabled: z.boolean().optional(),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const safeName = parsed.data.name.replace(/[^a-zA-Z0-9_]/g, '_');
    const core = profile.cores === 1 ? 0 : parsed.data.coreAffinity;
    db.insert(schema.rtosTasks)
      .values({
        id: uid(),
        projectId,
        name: safeName,
        coreAffinity: core,
        stackSize: parsed.data.stackSize,
        priority: parsed.data.priority,
        entryFn: (parsed.data.entryFn || `${safeName.toLowerCase()}_entry`).replace(/[^a-zA-Z0-9_]/g, '_'),
        isStaticAlloc: parsed.data.isStaticAlloc ?? false,
        enabled: parsed.data.enabled ?? true,
      })
      .run();
    touchProject(projectId);
    logger.info('config', 'Created RTOS task', { projectId, name: safeName, coreAffinity: core, stackSize: parsed.data.stackSize, priority: parsed.data.priority });
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  router.patch('/projects/:id/tasks/:taskId', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    const taskId = String(req.params.taskId);
    const proj = requireProject(projectId, res);
    if (!proj) return;
    const profile = getChipProfile(proj.chipTarget);
    const bodySchema = z.object({
      name: z.string().min(1).max(32).optional(),
      coreAffinity: z.number().int().min(-1).max(1).optional(),
      stackSize: z.number().int().min(1024).max(65536).optional(),
      priority: z.number().int().min(0).max(24).optional(),
      isStaticAlloc: z.boolean().optional(),
      enabled: z.boolean().optional(),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const updates: Record<string, unknown> = { ...parsed.data };
    if (profile.cores === 1 && updates.coreAffinity !== undefined) {
      updates.coreAffinity = 0;
    }
    db.update(schema.rtosTasks)
      .set(updates)
      .where(and(eq(schema.rtosTasks.id, taskId), eq(schema.rtosTasks.projectId, projectId)))
      .run();
    touchProject(projectId);
    logger.info('config', 'Updated RTOS task', { projectId, taskId, updates });
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  router.delete('/projects/:id/tasks/:taskId', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    if (!requireProject(projectId, res)) return;
    db.delete(schema.rtosTasks)
      .where(and(eq(schema.rtosTasks.id, String(req.params.taskId)), eq(schema.rtosTasks.projectId, projectId)))
      .run();
    touchProject(projectId);
    logger.info('config', 'Deleted RTOS task', { projectId, taskId: String(req.params.taskId) });
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  // Sync Objects
  router.post('/projects/:id/sync-objects', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    if (!requireProject(projectId, res)) return;
    const bodySchema = z.object({
      name: z.string().min(1).max(32),
      type: z.enum(['queue', 'mutex', 'semaphore', 'event_group']),
      length: z.number().int().min(1).max(1024),
      itemSize: z.number().int().min(0).max(4096),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    db.insert(schema.rtosSyncObjects)
      .values({
        id: uid(),
        projectId,
        name: parsed.data.name.replace(/[^a-zA-Z0-9_]/g, '_'),
        type: parsed.data.type,
        length: parsed.data.length,
        itemSize: parsed.data.itemSize,
      })
      .run();
    touchProject(projectId);
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  router.delete('/projects/:id/sync-objects/:syncId', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    if (!requireProject(projectId, res)) return;
    db.delete(schema.rtosSyncObjects)
      .where(and(eq(schema.rtosSyncObjects.id, String(req.params.syncId)), eq(schema.rtosSyncObjects.projectId, projectId)))
      .run();
    touchProject(projectId);
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  // Partitions
  router.post('/projects/:id/partitions', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    if (!requireProject(projectId, res)) return;
    const bodySchema = z.object({
      name: z.string().min(1).max(16),
      type: z.enum(['app', 'data']),
      subtype: z.string().min(1).max(16),
      sizeBytes: z.number().int().min(4096),
      flags: z.string().max(32).optional(),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const existing = db
      .select()
      .from(schema.partitions)
      .where(eq(schema.partitions.projectId, projectId))
      .orderBy(asc(schema.partitions.orderIndex))
      .all();

    let nextOffset = 0x11000;
    if (existing.length > 0) {
      const lastEnd = Math.max(
        ...existing.map((p) => (parseInt(p.offsetHex, 16) || 0x11000) + p.sizeBytes)
      );
      const align = parsed.data.type === 'app' ? 0x10000 : 0x1000;
      nextOffset = Math.ceil(lastEnd / align) * align;
    }
    const offsetHex = `0x${nextOffset.toString(16).toUpperCase().padStart(6, '0')}`;
    db.insert(schema.partitions)
      .values({
        id: uid(),
        projectId,
        name: parsed.data.name.replace(/[^a-zA-Z0-9_]/g, '_'),
        type: parsed.data.type,
        subtype: parsed.data.subtype,
        offsetHex,
        sizeBytes: parsed.data.sizeBytes,
        flags: parsed.data.flags || '',
        orderIndex: existing.length,
      })
      .run();
    touchProject(projectId);
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  router.patch('/projects/:id/partitions/:partId', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    const partId = String(req.params.partId);
    if (!requireProject(projectId, res)) return;
    const bodySchema = z.object({
      name: z.string().min(1).max(16).optional(),
      sizeBytes: z.number().int().min(4096).optional(),
      offsetHex: z.string().regex(/^0x[0-9a-fA-F]+$/).optional(),
      flags: z.string().max(32).optional(),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    db.update(schema.partitions)
      .set(parsed.data)
      .where(and(eq(schema.partitions.id, partId), eq(schema.partitions.projectId, projectId)))
      .run();
    touchProject(projectId);
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  router.delete('/projects/:id/partitions/:partId', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    if (!requireProject(projectId, res)) return;
    db.delete(schema.partitions)
      .where(and(eq(schema.partitions.id, String(req.params.partId)), eq(schema.partitions.projectId, projectId)))
      .run();
    touchProject(projectId);
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  router.post('/projects/:id/partitions/reset', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    const proj = requireProject(projectId, res);
    if (!proj) return;
    db.delete(schema.partitions).where(eq(schema.partitions.projectId, projectId)).run();
    for (const part of buildDefaultPartitions(projectId, proj.flashSizeMb)) {
      db.insert(schema.partitions).values(part).run();
    }
    touchProject(projectId);
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  // Clock config
  router.put('/projects/:id/clock', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    const proj = requireProject(projectId, res);
    if (!proj) return;
    const bodySchema = z.object({
      xtalMhz: z.number().int().min(20).max(60),
      cpuFreqMhz: z.number().int().min(40).max(400),
      apbFreqMhz: z.number().int().min(20).max(160),
      rtcFastSrc: z.string().min(1).max(32),
      rtcSlowSrc: z.string().min(1).max(32),
      flashFreqMhz: z.number().int().min(20).max(120),
      flashMode: z.enum(['dio', 'qio', 'dout', 'qout']),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const nextClock = { ...parsed.data };
    if (proj.chipTarget === 'esp32p4' && nextClock.cpuFreqMhz >= 400) {
      const revLessV3 = db
        .select()
        .from(schema.kconfigOverrides)
        .where(
          and(
            eq(schema.kconfigOverrides.projectId, projectId),
            eq(schema.kconfigOverrides.key, 'CONFIG_ESP32P4_SELECTS_REV_LESS_V3')
          )
        )
        .get();
      if (revLessV3?.value === 'y') {
        nextClock.cpuFreqMhz = 360;
        nextClock.apbFreqMhz = 90;
        logger.warn('config', 'Clamped ESP32-P4 CPU frequency 400MHz -> 360MHz (APB 90MHz) for REV_LESS_V3', {
          projectId,
        });
      }
    }
    db.update(schema.clockConfigs).set(nextClock).where(eq(schema.clockConfigs.projectId, projectId)).run();
    touchProject(projectId);
    logger.info('config', 'Updated clock config', { projectId, ...nextClock });
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  // DMA channels
  router.post('/projects/:id/dma', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    if (!requireProject(projectId, res)) return;
    const bodySchema = z.object({
      channelIdx: z.number().int().min(0).max(15),
      peripheral: z.string().min(1).max(32),
      direction: z.enum(['tx', 'rx', 'both']),
      priority: z.number().int().min(0).max(5),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    db.insert(schema.dmaChannels).values({ id: uid(), projectId, ...parsed.data }).run();
    touchProject(projectId);
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  router.delete('/projects/:id/dma/:dmaId', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    if (!requireProject(projectId, res)) return;
    db.delete(schema.dmaChannels)
      .where(and(eq(schema.dmaChannels.id, String(req.params.dmaId)), eq(schema.dmaChannels.projectId, projectId)))
      .run();
    touchProject(projectId);
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  // LEDC timers & channels
  router.post('/projects/:id/ledc/timers', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    const proj = requireProject(projectId, res);
    if (!proj) return;
    const profile = getChipProfile(proj.chipTarget);
    const bodySchema = z.object({
      timerIdx: z.number().int().min(0).max(3),
      speedMode: z.enum(['LOW_SPEED', 'HIGH_SPEED']),
      dutyResolution: z.number().int().min(1).max(20),
      freqHz: z.number().int().min(1).max(40000000),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const speedMode = profile.features.ledcHighSpeed ? parsed.data.speedMode : 'LOW_SPEED';
    db.insert(schema.ledcTimers).values({ id: uid(), projectId, ...parsed.data, speedMode }).run();
    touchProject(projectId);
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  router.patch('/projects/:id/ledc/timers/:timerId', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    const timerId = String(req.params.timerId);
    const proj = requireProject(projectId, res);
    if (!proj) return;
    const profile = getChipProfile(proj.chipTarget);
    const bodySchema = z.object({
      speedMode: z.enum(['LOW_SPEED', 'HIGH_SPEED']).optional(),
      dutyResolution: z.number().int().min(1).max(20).optional(),
      freqHz: z.number().int().min(1).max(40000000).optional(),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const updates = { ...parsed.data };
    if (!profile.features.ledcHighSpeed && updates.speedMode === 'HIGH_SPEED') {
      updates.speedMode = 'LOW_SPEED';
    }
    db.update(schema.ledcTimers)
      .set(updates)
      .where(and(eq(schema.ledcTimers.id, timerId), eq(schema.ledcTimers.projectId, projectId)))
      .run();
    touchProject(projectId);
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  router.delete('/projects/:id/ledc/timers/:timerId', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    if (!requireProject(projectId, res)) return;
    db.delete(schema.ledcTimers)
      .where(and(eq(schema.ledcTimers.id, String(req.params.timerId)), eq(schema.ledcTimers.projectId, projectId)))
      .run();
    touchProject(projectId);
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  router.post('/projects/:id/ledc/channels', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    if (!requireProject(projectId, res)) return;
    const bodySchema = z.object({
      channelIdx: z.number().int().min(0).max(15),
      timerIdx: z.number().int().min(0).max(3),
      gpioNum: z.number().int().min(0).max(60),
      defaultDuty: z.number().int().min(0).max(1048576),
      hpoint: z.number().int().min(0).max(1048576).default(0),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    db.insert(schema.ledcChannels).values({ id: uid(), projectId, ...parsed.data }).run();
    touchProject(projectId);
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  router.delete('/projects/:id/ledc/channels/:chId', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    if (!requireProject(projectId, res)) return;
    db.delete(schema.ledcChannels)
      .where(and(eq(schema.ledcChannels.id, String(req.params.chId)), eq(schema.ledcChannels.projectId, projectId)))
      .run();
    touchProject(projectId);
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  // ADC configs
  router.post('/projects/:id/adc', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    if (!requireProject(projectId, res)) return;
    const bodySchema = z.object({
      unit: z.enum(['ADC1', 'ADC2']),
      channel: z.number().int().min(0).max(9),
      gpioNum: z.number().int().min(0).max(60),
      attenuation: z.enum(['0dB', '2.5dB', '6dB', '11dB', '12dB']),
      bitWidth: z.number().int().min(9).max(13),
      enableCali: z.boolean(),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    db.insert(schema.adcConfigs).values({ id: uid(), projectId, ...parsed.data }).run();
    touchProject(projectId);
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  router.patch('/projects/:id/adc/:adcId', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    const adcId = String(req.params.adcId);
    if (!requireProject(projectId, res)) return;
    const bodySchema = z.object({
      attenuation: z.enum(['0dB', '2.5dB', '6dB', '11dB', '12dB']).optional(),
      bitWidth: z.number().int().min(9).max(13).optional(),
      enableCali: z.boolean().optional(),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    db.update(schema.adcConfigs)
      .set(parsed.data)
      .where(and(eq(schema.adcConfigs.id, adcId), eq(schema.adcConfigs.projectId, projectId)))
      .run();
    touchProject(projectId);
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  router.delete('/projects/:id/adc/:adcId', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    if (!requireProject(projectId, res)) return;
    db.delete(schema.adcConfigs)
      .where(and(eq(schema.adcConfigs.id, String(req.params.adcId)), eq(schema.adcConfigs.projectId, projectId)))
      .run();
    touchProject(projectId);
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  // Sleep config
  router.put('/projects/:id/sleep', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    if (!requireProject(projectId, res)) return;
    const bodySchema = z.object({
      mode: z.enum(['light', 'deep']),
      wakeupSourcesJson: z.string(),
      batteryMah: z.number().int().min(50).max(50000),
      activeCurrentMa: z.number().min(0.1).max(2000),
      sleepCurrentUa: z.number().min(0.5).max(50000),
      activeMs: z.number().int().min(1).max(86400000),
      sleepMs: z.number().int().min(0).max(86400000),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    try {
      const arr = JSON.parse(parsed.data.wakeupSourcesJson);
      if (!Array.isArray(arr)) throw new Error('wakeupSourcesJson must be a JSON array');
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
      return;
    }
    db.update(schema.sleepConfigs).set(parsed.data).where(eq(schema.sleepConfigs.projectId, projectId)).run();
    touchProject(projectId);
    logger.info('config', 'Updated sleep config', { projectId, mode: parsed.data.mode, wakeupSourcesJson: parsed.data.wakeupSourcesJson });
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  // Kconfig overrides
  router.put('/projects/:id/kconfig', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    const proj = requireProject(projectId, res);
    if (!proj) return;
    const bodySchema = z.object({
      key: z.string().regex(/^CONFIG_[A-Z0-9_]+$/),
      value: z.string().max(120),
      category: z.enum(['wireless', 'lwip', 'power', 'system', 'component']),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const existing = db
      .select()
      .from(schema.kconfigOverrides)
      .where(and(eq(schema.kconfigOverrides.projectId, projectId), eq(schema.kconfigOverrides.key, parsed.data.key)))
      .get();

    if (existing) {
      db.update(schema.kconfigOverrides)
        .set({ value: parsed.data.value, category: parsed.data.category })
        .where(eq(schema.kconfigOverrides.id, existing.id))
        .run();
    } else {
      db.insert(schema.kconfigOverrides).values({ id: uid(), projectId, ...parsed.data }).run();
    }
    if (
      proj.chipTarget === 'esp32p4' &&
      parsed.data.key === 'CONFIG_ESP32P4_SELECTS_REV_LESS_V3' &&
      parsed.data.value === 'y'
    ) {
      const currentClock = db
        .select()
        .from(schema.clockConfigs)
        .where(eq(schema.clockConfigs.projectId, projectId))
        .get();
      if (currentClock && currentClock.cpuFreqMhz >= 400) {
        db.update(schema.clockConfigs)
          .set({ cpuFreqMhz: 360, apbFreqMhz: 90 })
          .where(eq(schema.clockConfigs.projectId, projectId))
          .run();
        logger.warn('config', 'Clamped ESP32-P4 CPU frequency 400MHz -> 360MHz (APB 90MHz) for REV_LESS_V3', {
          projectId,
          prevCpuFreqMhz: currentClock.cpuFreqMhz,
        });
      }
    }
    touchProject(projectId);
    logger.info('config', 'Updated Kconfig override', {
      projectId,
      key: parsed.data.key,
      value: parsed.data.value,
      prevValue: existing?.value ?? null,
      category: parsed.data.category,
    });
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  // Managed Components
  router.post('/projects/:id/components', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    if (!requireProject(projectId, res)) return;
    const bodySchema = z.object({
      registryName: z.string().regex(/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i, 'Use owner/component format'),
      versionConstraint: z.string().min(1).max(32),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const existing = db
      .select()
      .from(schema.managedComponents)
      .where(and(eq(schema.managedComponents.projectId, projectId), eq(schema.managedComponents.registryName, parsed.data.registryName)))
      .get();
    if (!existing) {
      db.insert(schema.managedComponents).values({ id: uid(), projectId, ...parsed.data }).run();
      touchProject(projectId);
      emitUpdated(projectId);
    }
    res.json(loadFullProjectState(projectId));
  });

  router.delete('/projects/:id/components/:compId', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    if (!requireProject(projectId, res)) return;
    db.delete(schema.managedComponents)
      .where(and(eq(schema.managedComponents.id, String(req.params.compId)), eq(schema.managedComponents.projectId, projectId)))
      .run();
    touchProject(projectId);
    emitUpdated(projectId);
    res.json(loadFullProjectState(projectId));
  });

  // Preview Generated Code Artifacts
  router.get('/projects/:id/artifacts', (req: Request, res: Response) => {
    const state = loadFullProjectState(String(req.params.id));
    if (!state) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const preserve = req.query.preserve !== 'false';
    let existingFiles: Record<string, string> = {};
    let workspaceWarning: string | undefined;
    try {
      const safeDir = resolveSafeWorkspacePath(state.project.workspacePath);
      if (preserve) {
        existingFiles = loadExistingProjectFiles(safeDir);
      }
    } catch (err) {
      workspaceWarning = `Could not inspect existing workspace files: ${(err as Error).message}`;
      logger.warn('artifacts', workspaceWarning, { projectId: state.project.id });
    }
    const artifacts = generateArtifacts(state, existingFiles, preserve);
    res.json({
      artifacts,
      workspacePath: state.project.workspacePath,
      ...(workspaceWarning ? { workspaceWarning } : {}),
    });
  });

  // End-to-end 1:1 Config <-> Codegen Alignment Audit
  router.get('/projects/:id/audit', (req: Request, res: Response) => {
    const state = loadFullProjectState(String(req.params.id));
    if (!state) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    let safeDir: string | undefined;
    try {
      safeDir = resolveSafeWorkspacePath(state.project.workspacePath);
    } catch (err) {
      logger.warn('audit', 'Could not resolve workspacePath during audit', {
        projectId: state.project.id,
        error: (err as Error).message,
      });
    }
    const report = auditProjectAlignment(state, safeDir);
    res.json({
      ...report,
      hardwareWarnings: state.warnings,
      estimates: state.estimates,
    });
  });

  // Sync / Generate ESP-IDF Artifacts to External Workspace
  router.post('/projects/:id/sync', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    const startTime = Date.now();
    const state = loadFullProjectState(projectId);
    if (!state) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const preserveUserCode = req.body?.preserveUserCode !== false;
    const skillsSchema = z
      .object({
        enabled: z.boolean(),
        targets: z.array(z.enum(['opensource', 'claude', 'antigravity'])).default([]),
      })
      .optional();
    const parsedSkills = skillsSchema.safeParse(req.body?.skills);
    const skillTargets =
      parsedSkills.success && parsedSkills.data?.enabled
        ? parsedSkills.data.targets
        : [];
    try {
      const safeDir = resolveSafeWorkspacePath(state.project.workspacePath);
      fs.mkdirSync(safeDir, { recursive: true });
      const result = writeArtifactsToWorkspace(safeDir, state, preserveUserCode);
      let installedSkills: string[] = [];
      let backedUpSkills: string[] = [];
      if (skillTargets.length > 0) {
        const skillRes = writeSkillArtifactsToWorkspace(safeDir, state, skillTargets, result.backupDir);
        installedSkills = skillRes.installedSkills;
        backedUpSkills = skillRes.backedUpSkills;
      }
      const durationMs = Date.now() - startTime;
      const summaryParts = [
        `Synced ${result.writtenFiles.length} ESP-IDF files (${result.changedFiles.length} updated, ${result.unchangedFiles.length} unchanged) to ${safeDir}`,
        `${result.preservedBlocksCount} USER CODE block(s) preserved`,
      ];
      if (installedSkills.length > 0) {
        summaryParts.push(`installed skills: ${installedSkills.join(', ')}`);
      }
      if (result.removedFiles.length > 0) summaryParts.push(`${result.removedFiles.length} obsolete removed`);
      if (result.backedUpFiles.length + backedUpSkills.length > 0) {
        summaryParts.push(`${result.backedUpFiles.length + backedUpSkills.length} backed up`);
      }
      if (result.skippedFiles.length > 0) summaryParts.push(`${result.skippedFiles.length} skipped`);
      if (result.kconfigAdjustments.length > 0) {
        summaryParts.push(`${result.kconfigAdjustments.length} Kconfig adjustment(s)`);
      }
      const summaryMsg = summaryParts.join(' · ');

      db.insert(schema.buildLogs)
        .values({
          id: uid(),
          projectId,
          command: 'generate-code',
          status: result.warnings.length > 0 ? 'warning' : 'success',
          durationMs,
          errorCount: result.skippedFiles.length,
          outputSnippet: summaryMsg,
          createdAt: new Date().toISOString(),
        })
        .run();

      broadcast({
        type: 'log',
        command: 'generate-code',
        stream: 'system',
        text: `[GENERATE OK] ${summaryMsg}`,
        timestamp: new Date().toISOString(),
      });
      for (const w of result.warnings) {
        broadcast({
          type: 'log',
          command: 'generate-code',
          stream: 'stderr',
          text: `[GENERATE WARNING] ${w}`,
          timestamp: new Date().toISOString(),
        });
      }

      res.json({
        ok: true,
        workspacePath: safeDir,
        writtenFiles: result.writtenFiles,
        changedFiles: result.changedFiles,
        unchangedFiles: result.unchangedFiles,
        removedFiles: result.removedFiles,
        backedUpFiles: [...result.backedUpFiles, ...backedUpSkills],
        skippedFiles: result.skippedFiles,
        orphanedUserBlocks: result.orphanedUserBlocks,
        preservedBlocksCount: result.preservedBlocksCount,
        kconfigAdjustments: result.kconfigAdjustments,
        installedSkills,
        staleSdkconfig: result.staleSdkconfig,
        ...(result.backupDir ? { backupDir: result.backupDir } : {}),
        warnings: result.warnings,
      });
    } catch (err) {
      const msg = (err as Error).message;
      logger.error('sync', 'Workspace generation failed', { projectId, error: msg });
      db.insert(schema.buildLogs)
        .values({
          id: uid(),
          projectId,
          command: 'generate-code',
          status: 'error',
          durationMs: Date.now() - startTime,
          errorCount: 1,
          outputSnippet: msg,
          createdAt: new Date().toISOString(),
        })
        .run();
      broadcast({
        type: 'log',
        command: 'generate-code',
        stream: 'stderr',
        text: `[GENERATE ERROR] ${msg}`,
        timestamp: new Date().toISOString(),
      });
      res.status(400).json({ error: msg });
    }
  });

  // Download Generated ESP-IDF Project as a real .zip Archive (for VS Code + ESP-IDF)
  router.get('/projects/:id/download', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    const state = loadFullProjectState(projectId);
    if (!state) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const preserve = req.query.preserve !== 'false';
    let existingFiles: Record<string, string> = {};
    try {
      const safeDir = resolveSafeWorkspacePath(state.project.workspacePath);
      if (preserve) {
        existingFiles = loadExistingProjectFiles(safeDir);
      }
    } catch (err) {
      logger.warn('download', 'Could not inspect workspace files during zip export', {
        projectId,
        error: (err as Error).message,
      });
    }

    const artifacts = generateArtifacts(state, existingFiles, preserve);
    const safeName = state.project.name.replace(/[^a-zA-Z0-9_-]/g, '_') || 'esp32_project';
    const zipBuffer = buildZipArchive(
      artifacts.map((art) => ({
        path: `${safeName}/${art.path}`,
        content: art.content,
      }))
    );

    db.insert(schema.buildLogs)
      .values({
        id: uid(),
        projectId,
        command: 'export-zip',
        status: 'success',
        durationMs: 0,
        errorCount: 0,
        outputSnippet: `Exported ${artifacts.length} files as ${safeName}.zip (${zipBuffer.length} bytes)`,
        createdAt: new Date().toISOString(),
      })
      .run();

    logger.info('download', 'Exported ESP-IDF project ZIP', {
      projectId,
      fileName: `${safeName}.zip`,
      bytes: zipBuffer.length,
      fileCount: artifacts.length,
    });

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}.zip"`);
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.send(zipBuffer);
  });

  // Reverse-Sync Importer (sdkconfig or partitions.csv — pasted or directly from workspacePath)
  router.post('/projects/:id/import', (req: Request, res: Response) => {
    const projectId = String(req.params.id);
    const proj = requireProject(projectId, res);
    if (!proj) return;

    const bodySchema = z.object({
      kind: z.enum(['sdkconfig', 'partitions']),
      content: z.string().max(200000).optional(),
      fromWorkspace: z.boolean().optional(),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    let rawContent = parsed.data.content || '';
    if (parsed.data.fromWorkspace) {
      try {
        const safeDir = resolveSafeWorkspacePath(proj.workspacePath);
        const candidates =
          parsed.data.kind === 'sdkconfig'
            ? [path.join(safeDir, 'sdkconfig'), path.join(safeDir, 'sdkconfig.defaults')]
            : [path.join(safeDir, 'partitions.csv')];
        const found = candidates.find((c) => fs.existsSync(c));
        if (!found) {
          res.status(404).json({
            error: `No ${parsed.data.kind === 'sdkconfig' ? 'sdkconfig / sdkconfig.defaults' : 'partitions.csv'} found in ${safeDir}`,
          });
          return;
        }
        rawContent = fs.readFileSync(found, 'utf-8');
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
        return;
      }
    }

    if (!rawContent.trim()) {
      res.status(400).json({ error: 'Provide file content or set fromWorkspace=true.' });
      return;
    }

    if (parsed.data.kind === 'sdkconfig') {
      const summary = importSdkconfigText(projectId, rawContent);
      touchProject(projectId);
      broadcast({
        type: 'log',
        command: 'import',
        stream: 'system',
        text: `[IMPORT] Reverse-synced ${summary.importedKeys} Kconfig entries (${summary.skippedLines} skipped, ${summary.warnings.length} warning(s))`,
        timestamp: new Date().toISOString(),
      });
      res.json({ ok: true, summary, state: loadFullProjectState(projectId) });
    } else {
      const summary = importPartitionsCsv(projectId, rawContent);
      touchProject(projectId);
      broadcast({
        type: 'log',
        command: 'import',
        stream: 'system',
        text: `[IMPORT] Reverse-synced ${summary.importedCount} partitions (${summary.skippedLines} skipped, ${summary.warnings.length} warning(s))`,
        timestamp: new Date().toISOString(),
      });
      res.json({ ok: true, summary, state: loadFullProjectState(projectId) });
    }
  });

  // Structured Express JSON error handler
  router.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    logger.error('api', 'Unhandled API error', { error: err.message, stack: err.stack });
    res.status(500).json({ error: 'Internal server error' });
  });

  return router;
}
