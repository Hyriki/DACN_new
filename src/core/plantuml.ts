import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// puml → svg through tools/plantuml.jar, shared by the steps that draw a diagram (8-render, 14-deployment).
// Leaves the process; each step wraps the result into its own finding.

const DEFAULT_JAR = fileURLToPath(new URL('../../tools/plantuml.jar', import.meta.url));
const DEFAULT_TIMEOUT_MS = 60_000;

export interface RenderOptions {
  jarPath?: string;
  timeoutMs?: number;
}

export interface PlantUmlResult {
  /** Present only when PlantUML exited with code 0. */
  svg?: string;
  /** Why it failed, in one sentence; absent on success. The calling step turns it into its own finding. */
  error?: string;
}

/** Runs plantuml.jar on one diagram. Never throws: every failure is one `error` sentence. */
export function runPlantUml(puml: string, options: RenderOptions = {}): Promise<PlantUmlResult> {
  const jar = options.jarPath ?? DEFAULT_JAR;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const failed = (message: string): PlantUmlResult => ({ error: message });

  if (!existsSync(jar)) {
    return Promise.resolve(failed(`PlantUML jar not found at ${jar}; see README.md for where to download it.`));
  }

  return new Promise((resolve) => {
    const child = spawn('java', ['-Djava.awt.headless=true', '-jar', jar, '-charset', 'UTF-8', '-tsvg', '-pipe'], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let settled = false;
    const settle = (result: PlantUmlResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      settle(failed(`PlantUML did not finish within ${timeoutMs / 1000} seconds and was stopped.`));
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
    child.on('error', (error) => settle(failed(`Could not start java to run PlantUML: ${error.message}.`)));
    child.on('close', (code) => {
      if (code === 0) {
        settle({ svg: Buffer.concat(stdout).toString('utf8') });
        return;
      }
      const detail = Buffer.concat(stderr)
        .toString('utf8')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .join(' | ');
      settle(failed(`PlantUML failed with exit code ${String(code)}: ${detail || 'no message on stderr'}.`));
    });
    // PlantUML may exit before reading all of stdin; the close handler reports that.
    child.stdin.on('error', () => {});
    child.stdin.end(puml, 'utf8');
  });
}

let graphviz: boolean | undefined;

/** True when Graphviz `dot` runs, so PlantUML can use its default engine (orthogonal lines, ball-and-socket). Checked once. */
export function graphvizAvailable(): boolean {
  graphviz ??= spawnSync('dot', ['-V'], { stdio: 'ignore' }).status === 0;
  return graphviz;
}
