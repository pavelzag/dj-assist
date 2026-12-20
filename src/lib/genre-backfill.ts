// One-off genre backfill for libraries scanned before genre support.
//
// Such tracks have genre = NULL. Rather than waiting for the user's next scan,
// the first library load starts `dj_assist.cli backfill-genres`, which reads
// only the genre tag of each file (no audio decoding) and stores it ("" for
// files without a tag, so they are never read again).

import { execFile } from 'node:child_process';
import { countLocalTracksMissingGenre } from '@/lib/db';
import { resolveWorkingPython } from '@/lib/scan';

let state: 'idle' | 'running' | 'done' = 'idle';

/** True while the tag backfill runs (the online lookup waits for it). */
export function genreBackfillRunning(): boolean {
  return state === 'running';
}

/** Start the backfill if needed; returns true while it is running. */
export function ensureGenreBackfill(): boolean {
  if (state === 'running') return true;
  if (state === 'done') return false;
  let missing = 0;
  try {
    missing = countLocalTracksMissingGenre();
  } catch {
    missing = 0;
  }
  if (missing === 0) {
    state = 'done';
    return false;
  }
  state = 'running';
  void runBackfill(missing);
  return true;
}

async function runBackfill(missing: number): Promise<void> {
  const startedAt = Date.now();
  try {
    const python = await resolveWorkingPython();
    const stdout = await new Promise<string>((resolve, reject) => {
      execFile(
        python,
        ['-m', 'dj_assist.cli', 'backfill-genres'],
        { cwd: process.cwd(), env: process.env, timeout: 15 * 60_000, maxBuffer: 1024 * 1024 },
        (error, out, err) => (error ? reject(new Error(String(err || error.message).slice(-500))) : resolve(out)),
      );
    });
    console.log(`[genre-backfill] done missing=${missing} ms=${Date.now() - startedAt} ${stdout.trim().split('\n').pop() ?? ''}`);
  } catch (error) {
    console.error(`[genre-backfill] failed: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    // Do not retry in this process: a failure would otherwise repeat on every
    // library load. The next scan fills the remaining genres anyway.
    state = 'done';
  }
}
