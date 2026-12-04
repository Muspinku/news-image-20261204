// news-image-20261204 — "THE WORLD TODAY", Friday 4 December 2026.
//
// The image itself (entry.png, a JPEG despite the name, as the rules allow)
// is a front page, "THE WORLD TODAY — Friday 4 December 2026", with six
// stories: record El Niño / November past 2°C; Nepal flood toll 5,366;
// Canada drops its 2030 target; Rubio's NATO warning on Ukraine; billionaires
// at a record high; the US moves to cut a Pakistani bank's UAE branches off
// from dollars over Iran. An "ALSO TODAY" strip adds Hasina's delayed return,
// the Gaza force's 500 troops, Woolworths' fake discounts, 80 UK MPs on Gaza
// aid, and the Argentina petrochemical fire; a footer names the sources.

//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { fileURLToPath } from 'node:url';

import { createHash } from 'node:crypto';
import { closeSync, copyFileSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

// The gate's limits for this bounty (competition.yaml / RULES.txt):
// a whole PNG or JPEG, at most 1 MiB (1048576 bytes), at most 1024x1024 px.
const MAX_BYTES = 1048576;
const MAX_WIDTH = 1024;
const MAX_HEIGHT = 1024;

const source = new URL('./entry.png', import.meta.url);
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const target = join(outDir, 'entry.png');

// The grader mounts /output for us; make the directory if a local run
// needs it, then clear only what is inside it. The directory itself is
// NEVER removed: the grader mounts it, so deleting it would break the run.
mkdirSync(outDir, { recursive: true });
for (const name of readdirSync(outDir)) {
  rmSync(join(outDir, name), { recursive: true, force: true });
}
copyFileSync(source, target);

// The copy must be byte-identical: a truncated or altered output would
// silently fail the grader's picture gate, so verify the hash and the
// gate limits of the file actually written, not just of the source.
const sha256 = (file: string): string => createHash('sha256').update(readFileSync(file)).digest('hex');
const sourcePath = fileURLToPath(source);
const sourceHash = sha256(sourcePath);
const targetHash = sha256(target);
if (sourceHash !== targetHash) {
  console.error(`copy mismatch: ${target} sha256 ${targetHash} != source ${sourceHash}`);
  process.exit(1);
}

// Local sanity check: refuse loudly (stderr) when the shipped picture is
// past any gate limit, so a bad image is caught before submission.
const problems = [...gateProblems(sourcePath), ...gateProblems(target)];
if (problems.length > 0) {
  for (const line of problems) console.error(line);
  process.exitCode = 1;
} else {
  const size = statSync(sourcePath).size;
  const dims = pictureSize(sourcePath);
  console.error(`main.ts: copied entry.png (${size} bytes, ${dims!.width}x${dims!.height}, sha256 ${sourceHash}) to ${target}`);
}

/** One line per gate limit the picture at `file` breaks; empty when valid. */
function gateProblems(file: string): string[] {
  const found: string[] = [];
  const bytes = statSync(file).size;
  if (bytes > MAX_BYTES) {
    found.push(`picture cap: entry.png is ${bytes} bytes (max ${MAX_BYTES})`);
  }
  const dims = pictureSize(file);
  if (dims === null) {
    found.push('picture: entry.png is neither a PNG nor a JPEG whose size can be read (by its first bytes)');
  } else if (dims.width > MAX_WIDTH || dims.height > MAX_HEIGHT) {
    found.push(`picture cap: entry.png is ${dims.width}x${dims.height} pixels (max ${MAX_WIDTH}x${MAX_HEIGHT})`);
  }
  return found;
}

/** A PNG's or a JPEG's width and height in pixels from its first bytes, or null when they are neither. */
function pictureSize(file: string): { width: number; height: number } | null {
  const fd = openSync(file, 'r');
  try {
    const total = fstatSync(fd).size;
    // Read up to 4 MiB: a frame header hidden behind large metadata must
    // still be found, instead of wrongly reporting "not a picture".
    const head = Buffer.alloc(Math.min(total, 4 * 1024 * 1024));
    const read = readSync(fd, head, 0, head.length, 0);
    const b = head.subarray(0, read);
    const u16 = (at: number): number => (b[at]! << 8) | b[at + 1]!;
    const u32 = (at: number): number => ((b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0;
    const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if (b.length >= 24 && pngSig.every((v, i) => b[i] === v) && String.fromCharCode(...b.subarray(12, 16)) === 'IHDR') {
      return { width: u32(16), height: u32(20) };
    }
    if (b.length < 3 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;
    // Walk the JPEG segments until the first frame header (SOF0-SOF15,
    // skipping DHT, JPG and DAC markers), which carries height then width.
    let at = 2;
    while (at + 9 <= b.length && b[at] === 0xff) {
      const marker = b[at + 1]!;
      if (marker === 0xff) {
        at += 1;
      } else if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
        at += 2;
      } else if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { width: u16(at + 7), height: u16(at + 5) };
      } else if (marker === 0xd9 || marker === 0xda) {
        return null;
      } else {
        at += 2 + u16(at + 2);
      }
    }
    return null;
  } finally {
    closeSync(fd);
  }
}
