import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderModel } from '../steps/8-render/step.js';

// pnpm render <case> [gold|reference]
// Renders a hand-written or reference model without running any other step. This is not a run of
// the pipeline, so nothing goes to the run store: the files are written to .cache/render/<case>/.

const ROOT = new URL('../../', import.meta.url);

async function main(): Promise<number> {
  const [caseName, kind = 'gold'] = process.argv.slice(2);
  if (!caseName || !/^[\w-]+$/.test(caseName) || (kind !== 'gold' && kind !== 'reference')) {
    console.error('Usage: pnpm render <case> [gold|reference]');
    return 2;
  }
  const read = (relative: string): any => JSON.parse(readFileSync(new URL(relative, ROOT), 'utf8'));
  const model: unknown = read(`cases/${caseName}/${kind}/model.json`);
  const title: unknown = read(`cases/${caseName}/input.json`)?.title;

  const result = await renderModel(model, { title: typeof title === 'string' ? title : caseName });

  const outDir = new URL(`.cache/render/${caseName}/`, ROOT);
  mkdirSync(outDir, { recursive: true });
  const write = (name: string, content: string) => {
    const path = fileURLToPath(new URL(name, outDir));
    writeFileSync(path, content);
    console.log(path);
  };
  if (result.puml !== undefined) write('diagram.puml', result.puml);
  if (result.svg !== undefined) write('diagram.svg', result.svg);
  write('findings.json', JSON.stringify(result.findings, null, 2) + '\n');

  console.log(
    `${result.ok ? 'ok' : 'FAILED'}: ${result.displayed.componentIds.length} components, ` +
      `${result.displayed.relationshipIds.length} relationships, ${result.findings.length} findings`,
  );
  for (const f of result.findings) console.log(`  [${f.severity}] ${f.ruleId} ${f.path}: ${f.message}`);
  return result.ok ? 0 : 1;
}

process.exitCode = await main();
