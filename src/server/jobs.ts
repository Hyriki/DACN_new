import { spawn, type ChildProcess } from 'node:child_process';
import { createWriteStream, mkdirSync } from 'node:fs';
import { join } from 'node:path';

// Runs one pipeline phase as a child process: `run-case <case> --phase <phase> --run <id>`.
// One job at a time: the provider account allows one request at a time (CLAUDE.md), and a
// process per phase keeps the per-process LLM call budget (LLM_MAX_CALLS) per run.
// stdout and stderr are appended to runs/<case>/<run>/console.log.

export type JobPhase = 'clarify' | 'build';

export interface JobSpec {
  caseName: string;
  runId: string;
  phase: JobPhase;
  /** Answers file passed to the build phase. */
  answersFile?: string;
  useCache: boolean;
}

export interface ActiveJob extends JobSpec {
  startedAt: string;
}

export interface JobRunner {
  active(): ActiveJob | null;
  /** Throws BusyError when a job is already running. */
  start(spec: JobSpec): ActiveJob;
  /** Kills the active job; false when there is none. */
  stop(): boolean;
}

export class BusyError extends Error {
  constructor(readonly job: ActiveJob) {
    super(`A job is already running: ${job.caseName}/${job.runId} (${job.phase}).`);
  }
}

export function createJobRunner(root: string): JobRunner {
  let current: { job: ActiveJob; child: ChildProcess } | null = null;

  return {
    active: () => current?.job ?? null,
    start(spec) {
      if (current) throw new BusyError(current.job);
      const runDir = join(root, 'runs', spec.caseName, spec.runId);
      mkdirSync(runDir, { recursive: true });
      const log = createWriteStream(join(runDir, 'console.log'), { flags: 'a' });
      const args = [
        '--import', 'tsx', 'src/pipeline/run-case.ts', spec.caseName,
        '--phase', spec.phase, '--run', spec.runId,
        ...(spec.answersFile ? ['--answers', spec.answersFile] : []),
        ...(spec.useCache ? ['--cache'] : []),
      ];
      log.write(`\n$ run-case ${args.slice(3).join(' ')}  (${new Date().toISOString()})\n`);
      const child = spawn(process.execPath, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
      child.stdout?.pipe(log, { end: false });
      child.stderr?.pipe(log, { end: false });
      const job: ActiveJob = { ...spec, startedAt: new Date().toISOString() };
      current = { job, child };
      child.on('close', (code, signal) => {
        log.end(`\n[exit ${code ?? signal}]\n`);
        if (current?.child === child) current = null;
      });
      return job;
    },
    stop() {
      if (!current) return false;
      current.child.kill('SIGTERM');
      return true;
    },
  };
}
