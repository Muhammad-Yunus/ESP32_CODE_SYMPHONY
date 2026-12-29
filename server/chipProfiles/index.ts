import fs from 'fs';
import path from 'path';
import type { ChipProfile, ChipTarget } from '../../shared/types.ts';

// Anchor on process.cwd() (the repo root, where package.json lives) rather than
// import.meta.url/__dirname. In dev (tsx server.ts from the root) that is the
// same folder, but the natify esbuild bundle flattens this file into
// native/server.cjs, which would relocate __dirname to native/ and lose the
// adjacent .json files. Matches server/db/index.ts, which also anchors on cwd.
const __dirname = path.resolve(process.cwd(), 'server', 'chipProfiles');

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
