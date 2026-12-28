import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { ChipProfile, ChipTarget } from '../../shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TARGETS: ChipTarget[] = ['esp32', 'esp32s3', 'esp32c3', 'esp32c6', 'esp32c5', 'esp32p4'];

const cache = new Map<ChipTarget, ChipProfile>();

function loadAllProfiles(): Map<ChipTarget, ChipProfile> {
  if (cache.size === TARGETS.length) return cache;
  for (const target of TARGETS) {
    const filePath = path.join(__dirname, `${target}.json`);
    const raw = fs.readFileSync(filePath, 'utf-8');
    cache.set(target, JSON.parse(raw) as ChipProfile);
  }
  return cache;
}

export function getAllChipProfiles(): ChipProfile[] {
  const map = loadAllProfiles();
  return TARGETS.map((t) => map.get(t)!);
}

export function getChipProfile(target: string): ChipProfile {
  const map = loadAllProfiles();
  const profile = map.get(target as ChipTarget);
  if (!profile) {
    throw new Error(`Unsupported chip target: ${target}`);
  }
  return profile;
}

export function isValidChipTarget(target: string): target is ChipTarget {
  return TARGETS.includes(target as ChipTarget);
}
