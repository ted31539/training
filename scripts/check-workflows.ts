/** CI 供應鏈檢查（見 05-architecture.md〈B3〉〈CI 與供應鏈〉）。 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkWorkflow } from './lib/workflow-rules.ts';

const dir = join(import.meta.dirname, '../.github/workflows');
const problems = readdirSync(dir)
  .filter((name) => /\.ya?ml$/.test(name))
  .flatMap((name) => checkWorkflow(readFileSync(join(dir, name), 'utf8')).map((p) => `${name}: ${p}`));

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
