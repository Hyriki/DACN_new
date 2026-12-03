import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LlmReviewArtifact } from '../pipeline/llm-review.js';
import { runOf } from '../store/run-store.js';
import { testServer } from './test-kit.js';

// Stage 4.4/4.5 routes: the guarded model review and the Quantum handoff through the shared folder.

const gold = (name: string) => JSON.parse(readFileSync(new URL(`../../cases/clinic/gold/${name}.json`, import.meta.url), 'utf8'));
const input = JSON.parse(readFileSync(new URL('../../cases/clinic/input.json', import.meta.url), 'utf8'));

let server: ReturnType<typeof testServer>;
let cookie: string;
let shared: string;
const call = (path: string, init?: Parameters<typeof server.call>[1]) => server.call(path, init, cookie);
const RUN = '/api/cases/clinic/runs/r1';

const artifact = (overrides: Partial<LlmReviewArtifact> = {}) => ({
  schemaVersion: '1.1.0', status: 'PROPOSED', caseId: 'clinic', runId: 'r1', revision: 0, callId: 'loop-1', createdAt: '2026-12-01T00:00:00.000Z',
  provenance: 'LLM_PROPOSAL', model: 'qwen3:4b', recommendation: 'revision_recommended', summary: 's', findings: [],
  sourceAudit: { unknownSourceIds: [], duplicateSourceIds: [], unknownRecordIds: [], droppedReferences: [], entailment: 'NOT_MEASURED' },
  call: null, providerFindings: [], humanDecision: null,
  loop: { maxIterations: 3, iterations: [], selectedIteration: 1, stopReason: 'converged', gate: 'PASSED', remainingIssues: [] },
  inputGuard: { flags: [], approxTokens: 100, budgetTokens: 9000, compaction: 'none' }, prechecks: [],
  ...overrides,
}) as LlmReviewArtifact;

async function start(options: Parameters<typeof testServer>[1] = {}) {
  server = testServer(['clinic'], { reviewGapMs: 0, ...options });
  cookie = await server.signUp('demo@example.org');
  const userId = (await (await call('/api/auth/me')).json() as any).user.id;
  await server.store.ensureRun('clinic', 'r1', userId);
  const run = runOf(server.store, 'clinic', 'r1');
  await run.writeSummary({ phase: 'build', status: 'done', useCache: false, rows: [] });
  await run.writeJson('0-input/output.json', input);
  await run.writeJson('2-workflows/output.json', gold('2-workflows').analysis);
  await run.writeJson('3-components/output.json', gold('3-components').output);
  await run.writeJson('4-mapping/output.json', gold('4-mapping').output);
  await run.writeJson('5-interactions/rev-0/output.json', gold('5-interactions').output);
  await run.writeJson('6-characteristics/rev-0/output.json', gold('6-characteristics').output);
  await run.writeJson('model.json', { revision: 0, stopped: 'no_issues', openIssueIds: [], ...gold('model') });
  await run.writeText('diagram.svg', '<svg/>');
  return run;
}

beforeEach(() => {
  shared = mkdtempSync(join(tmpdir(), 'quantum-shared-'));
  process.env.QUANTUM_HANDOFF_DIR = shared;
});
afterEach(() => {
  delete process.env.QUANTUM_HANDOFF_DIR;
  rmSync(server.root, { recursive: true, force: true });
  rmSync(shared, { recursive: true, force: true });
});

describe('model review guard', () => {
  it('refuses malformed bodies with 400 and names the field', async () => {
    await start({ runLlmReview: async () => artifact() });
    for (const body of [{}, { revision: -1 }, { revision: 'x' }, { revision: 0, maxIterations: 9 }, { revision: 0, extra: true }]) {
      const res = await call(`${RUN}/llm-review`, { body });
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    const res = await call(`${RUN}/llm-review`, { body: { revision: 0, maxIterations: 9 } });
    expect(await res.json()).toMatchObject({ field: 'maxIterations' });
  });

  it('passes maxIterations through and stores the loop result', async () => {
    let asked: unknown;
    const run = await start({ runLlmReview: async (input) => { asked = input.maxIterations; return artifact(); } });
    const res = await call(`${RUN}/llm-review`, { body: { revision: 0, maxIterations: 2 } });
    expect(res.status).toBe(200);
    expect(asked).toBe(2);
    expect(await run.json('10-llm-review/rev-0/output.json')).toMatchObject({ loop: { stopReason: 'converged' } });
  });

  it('answers 502 when the model gave no usable review, and still stores the attempt', async () => {
    const run = await start({ runLlmReview: async () => artifact({
      status: 'UNAVAILABLE', provenance: 'NONE', recommendation: null, summary: null,
      providerFindings: [{ ruleId: 'LLM-TRUNCATED', severity: 'blocking', path: '/', message: 'Output was cut at the token limit' }],
      loop: { maxIterations: 3, iterations: [], selectedIteration: null, stopReason: 'unavailable', gate: 'NOT_RUN', remainingIssues: [] },
    } as Partial<LlmReviewArtifact>) });
    const res = await call(`${RUN}/llm-review`, { body: { revision: 0 } });
    expect(res.status).toBe(502);
    const body = await res.json() as any;
    expect(body).toMatchObject({ status: 'UNAVAILABLE', artifact: { status: 'UNAVAILABLE' } });
    expect(body.error).toContain('cut at the token limit');
    expect(await run.json('10-llm-review/rev-0/output.json')).toMatchObject({ status: 'UNAVAILABLE' });
  });

  it('releases the review lock after a 422 or a 503, and refuses a second run while another is busy', async () => {
    const { LlmReviewBlocked, LlmReviewUnavailable } = await import('../pipeline/llm-review.js');
    let mode: 'block' | 'fail' | 'ok' = 'block';
    await start({ runLlmReview: async () => {
      if (mode === 'block') throw new LlmReviewBlocked('too large', { flags: [], approxTokens: 1, budgetTokens: 1, compaction: 'none' });
      if (mode === 'fail') throw new LlmReviewUnavailable('offline');
      return artifact();
    } });
    expect((await call(`${RUN}/llm-review`, { body: { revision: 0 } })).status).toBe(422);
    mode = 'fail';
    expect((await call(`${RUN}/llm-review`, { body: { revision: 0 } })).status).toBe(503);
    mode = 'ok';
    expect((await call(`${RUN}/llm-review`, { body: { revision: 0 } })).status).toBe(200);
  });

  it('allows one review at a time and spaces out starts per user', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    await start({ reviewGapMs: 60_000, runLlmReview: async () => { await gate; return artifact(); } });
    const first = call(`${RUN}/llm-review`, { body: { revision: 0 } });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect((await call(`${RUN}/llm-review`, { body: { revision: 0 } })).status).toBe(409);
    release();
    expect((await first).status).toBe(200);
    expect((await call(`${RUN}/llm-review`, { body: { revision: 0 } })).status).toBe(429);
  });

  it('answers 422 with the guard report when the input guard blocks the review', async () => {
    const { LlmReviewBlocked } = await import('../pipeline/llm-review.js');
    await start({ runLlmReview: async () => { throw new LlmReviewBlocked('too large', { flags: [{ code: 'INPUT-TOO-LARGE', severity: 'block', message: 'too large', recordIds: [] }], approxTokens: 99999, budgetTokens: 9000, compaction: 'workflows+scenarios+criteria' }); } });
    const res = await call(`${RUN}/llm-review`, { body: { revision: 0 } });
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ status: 'BLOCKED_BY_INPUT_GUARD', inputGuard: { approxTokens: 99999 } });
  });

  it('caps Human Review comments and Solution Architect answers', async () => {
    await start();
    expect((await call(`${RUN}/reviews`, { body: { revision: 0, decision: 'accept', comment: 'x'.repeat(4001) } })).status).toBe(400);
    expect((await call(`${RUN}/answers`, { body: { answers: [{ issueId: 'I1', answer: 'x'.repeat(4001) }] } })).status).toBe(400);
  });

  it('refuses a body above the size limit with 413', async () => {
    await start();
    const res = await call('/api/check-input', { body: { input: 'x'.repeat(2 * 1024 * 1024 + 10) } });
    expect(res.status).toBe(413);
  });

  it('refuses a declared Content-Length above the limit without reading the body', async () => {
    await start();
    const res = await server.app.request('/api/check-input', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': String(2 * 1024 * 1024 + 1), Cookie: cookie }, body: '{}',
    });
    expect(res.status).toBe(413);
  });

  /** A chunked body (no Content-Length), as an anonymous client could send it. */
  const chunked = (chunks: number, chunkBytes: number) => {
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent >= chunks) return controller.close();
        sent += 1;
        controller.enqueue(new Uint8Array(chunkBytes).fill(0x20));
      },
    });
    return { stream, sent: () => sent };
  };

  it('stops reading a chunked body as soon as it passes the limit, before sign-in is checked', async () => {
    await start();
    const body = chunked(1000, 64 * 1024); // 64 MB offered
    const res = await server.app.request(new Request('http://localhost/api/check-input', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body.stream, duplex: 'half',
    } as RequestInit));
    expect(res.status).toBe(413);
    expect(body.sent()).toBeLessThan(40); // ~2 MB read, not 64 MB
  });

  it('passes a small chunked body on to the route', async () => {
    await start();
    const text = JSON.stringify({ revision: 0, maxIterations: 9 });
    const stream = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new TextEncoder().encode(text)); controller.close(); } });
    const res = await server.app.request(new Request(`http://localhost${RUN}/llm-review`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: stream, duplex: 'half',
    } as RequestInit));
    expect(res.status).toBe(400); // the route read the body and refused maxIterations
    expect(await res.json()).toMatchObject({ field: 'maxIterations' });
  });
});

describe('quantum handoff routes', () => {
  it('sends only an accepted revision, then shows Quantum’s receipt on the run', async () => {
    await start();
    expect((await call(`${RUN}/quantum-handoff`, { body: { revision: 0 } })).status).toBe(409);
    expect((await call(`${RUN}/reviews`, { body: { revision: 0, decision: 'accept', comment: 'ok' } })).status).toBe(201);
    expect((await call(`${RUN}/quantum-handoff`, { body: { revision: 0, extra: 1 } })).status).toBe(400);

    const sent = await call(`${RUN}/quantum-handoff`, { body: { revision: 0 } });
    expect(sent.status).toBe(201);
    const { handoff } = await sent.json() as any;
    expect(handoff.file.startsWith(join(shared, 'inbox'))).toBe(true);
    expect(existsSync(handoff.file)).toBe(true);

    const status = await (await call(`${RUN}/quantum-status`)).json() as any;
    expect(status).toMatchObject({ handoff: { handoffId: handoff.handoffId }, receipt: null });
    const detail = await (await call(RUN)).json() as any;
    expect(detail.quantum.handoff.handoffId).toBe(handoff.handoffId);
  });
});

describe('style routes (stage 4.6)', () => {
  it('computes on the accepted revision only, takes card answers and records a decision', async () => {
    const run = await start();
    const characteristics = gold('6-characteristics').output;
    characteristics.characteristics = characteristics.characteristics.map((c: { quality: string }) => (c.quality === 'performance' ? { ...c, architectural: true } : c));
    await run.writeJson('6-characteristics/rev-0/output.json', characteristics);
    const groups = [['C1'], ['C2', 'C3']];

    expect((await call(`${RUN}/style`, { body: { groups } })).status).toBe(409);
    expect((await call(`${RUN}/reviews`, { body: { revision: 0, decision: 'accept', comment: 'ok' } })).status).toBe(201);
    for (const body of [{ groups: [] }, { groups: [[]] }, { groups: 'C1' }, { extra: 1 }]) {
      expect((await call(`${RUN}/style`, { body })).status, JSON.stringify(body)).toBe(400);
    }
    // No Quantum Studio receipt yet and no groups given.
    const noReceipt = await call(`${RUN}/style`, { body: {} });
    expect(noReceipt.status).toBe(409);
    expect(await noReceipt.json()).toMatchObject({ error: expect.stringContaining('Quantum Studio') });

    const computed = await call(`${RUN}/style`, { body: { groups } });
    expect(computed.status).toBe(201);
    const status = await computed.json() as any;
    expect(status).toMatchObject({ revision: 0, accepted: true, profile: { groupsFrom: 'given', groups }, recommendation: { state: 'RECOMMENDED' } });
    expect((await (await call(`${RUN}/style`)).json() as any).recommendation.state).toBe('RECOMMENDED');

    const card = status.recommendation.cards[0];
    const answer = { l1: card.l1, quantumId: card.quantumId, l2: card.proposed, answer: 'fits_naturally', reasons: [{ code: 'AGREE' }], confidence: 'very_sure', scope: 'project' };
    const answered = await call(`${RUN}/style/answers`, { body: { answers: [answer] } });
    expect(answered.status).toBe(200);
    expect((await answered.json() as any).answers).toHaveLength(1);

    const refused = await call(`${RUN}/style/decision`, { body: { decision: 'HUMAN_APPROVED', l1: null } });
    expect(refused.status).toBe(422);
    const approved = await call(`${RUN}/style/decision`, { body: { decision: 'HUMAN_APPROVED', l1: status.recommendation.bundles[0].l1, comment: 'ok' } });
    expect(approved.status).toBe(201);
    expect((await approved.json() as any).status.decisions).toHaveLength(1);
  });
});
