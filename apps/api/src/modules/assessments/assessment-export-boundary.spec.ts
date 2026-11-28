import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// PR 543 prepares the export of a test to SCORM and xAPI but does not make it: no packer, no public route, no outgoing call.
const source = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const files = (directory: string): string[] => readdirSync(directory).flatMap((entry) => {
  const path = resolve(directory, entry);
  return statSync(path).isDirectory() ? files(path) : [path];
}).filter((path) => path.endsWith('.ts') && !path.endsWith('.spec.ts'));
const read = (path: string) => readFileSync(path, 'utf8');

describe('export of a test stays prepared, not switched on (PR 543)', () => {
  it('has no route whose path names SCORM, xAPI, an LRS, LTI or an export package', () => {
    const forbidden = /@(?:Controller|Get|Post|Put|Patch|Delete)\(\s*['"`][^'"`]*(?:scorm|xapi|\blrs\b|\blti\b|cmi5|tincan|package)[^'"`]*['"`]/i;
    const offenders = files(source).filter((path) => path.endsWith('.controller.ts') && forbidden.test(read(path)));
    expect(offenders).toEqual([]);
  });

  it('adds no outgoing call in the description and the event model', () => {
    const outgoing = /\bfetch\s*\(|\baxios\b|node:https?|from\s+['"]https?['"]|\bXMLHttpRequest\b|\bWebSocket\b|node:net|node:dgram|HttpService|@nestjs\/axios/;
    for (const file of ['modules/assessments/assessment-description.ts', 'common/assessment-result-events.ts']) {
      expect(read(resolve(source, file))).not.toMatch(outgoing);
    }
  });

  it('keeps the export disabled and keeps SCORM and xAPI out of the schema and the service surface', () => {
    const description = read(resolve(source, 'modules/assessments/assessment-description.ts'));
    expect(description).toContain('enabled: z.literal(false)');
    expect(description).toContain('.max(0)');
    const controllers = files(source).filter((path) => path.endsWith('.controller.ts')).map(read).join('\n');
    expect(controllers).not.toMatch(/getDescription|describeAssessment|attemptToEvents/);
  });
});
