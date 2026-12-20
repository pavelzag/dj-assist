// Background online genre lookup for tracks with no usable genre tag.
//
// Runs `dj_assist.cli lookup-genres` (Deezer + MusicBrainz, artist and title
// only) and keeps its progress in memory so the UI can show it in the status
// area. Each looked-up track gets `genre_lookup` set ("" when nothing was
// found), so it is never looked up again; a run stopped by a network failure
// leaves the rest for later and waits before retrying.

import { spawn } from 'node:child_process';
import { listGenreLookupCandidates } from '@/lib/db';
import { genreBackfillRunning } from '@/lib/genre-backfill';
import { resolveWorkingPython } from '@/lib/scan';

export type GenreLookupStatus = {
  state: 'idle' | 'waiting' | 'running' | 'done' | 'error';
  total: number;
  done: number;
  found: number;
  pending: number;
  message: string;
  finishedAt: number | null;
};

const RETRY_AFTER_FAILURE_MS = 10 * 60_000;

let status: GenreLookupStatus = { state: 'idle', total: 0, done: 0, found: 0, pending: 0, message: '', finishedAt: null };
let lastFailureAt = 0;

export function genreLookupStatus(): GenreLookupStatus {
  if (status.state !== 'running') {
    try {
      status = { ...status, pending: listGenreLookupCandidates().length };
    } catch {
      // Keep the previous count when the DB is busy.
    }
  }
  return status;
}

/** Start a lookup for every pending track, unless one is running or just failed. */
export function startGenreLookup(): GenreLookupStatus {
  if (status.state === 'running') return status;
  if (genreBackfillRunning()) {
    status = { ...status, state: 'waiting', message: 'Reading genre tags first' };
    return status;
  }
  if (lastFailureAt && Date.now() - lastFailureAt < RETRY_AFTER_FAILURE_MS) return genreLookupStatus();
  const candidates = listGenreLookupCandidates();
  if (!candidates.length) {
    status = { ...status, state: status.state === 'idle' || status.state === 'waiting' ? 'idle' : status.state, pending: 0 };
    return status;
  }
  status = { state: 'running', total: candidates.length, done: 0, found: 0, pending: candidates.length, message: '', finishedAt: null };
  void runLookup(candidates);
  return status;
}

async function runLookup(candidates: ReturnType<typeof listGenreLookupCandidates>): Promise<void> {
  const startedAt = Date.now();
  try {
    const python = await resolveWorkingPython();
    await new Promise<void>((resolve, reject) => {
      const child = spawn(python, ['-m', 'dj_assist.cli', 'lookup-genres'], {
        cwd: process.cwd(),
        env: process.env,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let buffer = '';
      let stderr = '';
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        buffer += chunk;
        let newline = buffer.indexOf('\n');
        while (newline >= 0) {
          handleEvent(buffer.slice(0, newline));
          buffer = buffer.slice(newline + 1);
          newline = buffer.indexOf('\n');
        }
      });
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (chunk: string) => { stderr = (stderr + chunk).slice(-2000); });
      child.on('error', reject);
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(stderr.trim().split('\n').pop() || `exit ${code}`))));
      child.stdin.end(JSON.stringify(candidates));
    });
    if (status.state === 'running') status = { ...status, state: 'done', finishedAt: Date.now() };
    console.log(`[genre-lookup] done total=${status.total} found=${status.found} ms=${Date.now() - startedAt}`);
  } catch (error) {
    lastFailureAt = Date.now();
    const message = error instanceof Error ? error.message : String(error);
    status = { ...status, state: 'error', message: message.slice(0, 300), finishedAt: Date.now() };
    console.error(`[genre-lookup] failed: ${message}`);
  }
}

function handleEvent(line: string) {
  let event: Record<string, unknown>;
  try {
    event = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return;
  }
  if (event.event === 'progress') {
    status = {
      ...status,
      done: Number(event.done ?? status.done),
      found: Number(event.found ?? status.found),
      pending: Math.max(0, status.total - Number(event.done ?? status.done)),
    };
  } else if (event.event === 'done' && event.stopped) {
    lastFailureAt = Date.now();
    status = { ...status, state: 'error', message: `Stopped: ${String(event.stopped).slice(0, 200)}`, finishedAt: Date.now() };
  }
}
