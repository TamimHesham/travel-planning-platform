const __dirname = resolve(process.cwd(), 'src/reference-data');
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import ts from 'typescript';
import { packageReferenceData } from './package-reference-data';
import { loadReferenceData } from './validate-reference-data';

// Compile only the pure validator/loader, never the application or seed command.
// All emitted files live in a checked, disposable Task 8 temporary directory.
describe('GEN-12 compiled dataset packaging (no database or shared build)', () => {
  let root: string,
    compiled: string,
    target: string,
    count = 0;
  beforeAll(() => {
    root = resolve(mkdtempSync(join(tmpdir(), 'task8-gen12-')));
    compiled = join(root, 'compiled');
    const program = ts.createProgram(
      [resolve(__dirname, 'validate-reference-data.ts')],
      {
        target: ts.ScriptTarget.ES2023,
        module: ts.ModuleKind.NodeNext,
        moduleResolution: ts.ModuleResolutionKind.NodeNext,
        outDir: compiled,
        rootDir: __dirname,
        types: ['node'],
        skipLibCheck: true,
        esModuleInterop: true,
        noEmit: false,
        incremental: false,
        declaration: false,
        sourceMap: false,
      },
    );
    const diagnostics = ts.getPreEmitDiagnostics(program);
    expect(
      diagnostics.map((item) =>
        ts.flattenDiagnosticMessageText(item.messageText, '\n'),
      ),
    ).toEqual([]);
    expect(program.emit().emitSkipped).toBe(false);
  });
  beforeEach(() => {
    target = join(root, `case${++count}`, 'reference-data');
    mkdirSync(target, { recursive: true });
    copyFileSync(
      join(compiled, 'validate-reference-data.js'),
      join(target, 'validate-reference-data.js'),
    );
  });
  afterAll(() => {
    if (root) {
      if (
        dirname(root) !== resolve(tmpdir()) ||
        !basename(root).startsWith('task8-gen12-')
      )
        throw new Error('Unsafe temporary cleanup target');
      rmSync(root, { recursive: true, force: true });
    }
  });
  function execute() {
    return spawnSync(
      process.execPath,
      [
        '-e',
        'const d=require(process.argv[1]).loadReferenceData(); process.stdout.write(JSON.stringify(d));',
        join(target, 'validate-reference-data.js'),
      ],
      { cwd: root, encoding: 'utf8' },
    );
  }
  it('demonstrates missing JSON before packaging and resolves the compiled loader with an exact byte copy', () => {
    expect(execute().status).not.toBe(0);
    const packaged = packageReferenceData(target);
    expect(
      readFileSync(packaged).equals(
        readFileSync(resolve(__dirname, 'data/reference-seed-data.json')),
      ),
    ).toBe(true);
    const result = execute();
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual(loadReferenceData());
    // Child has no source files or workspace cwd; resolution uses the packaged artifact.
    expect(packageReferenceData(target)).toBe(packaged);
  });
  it('refuses to overwrite different packaged data', () => {
    const destination = join(target, 'data/reference-seed-data.json');
    mkdirSync(dirname(destination));
    writeFileSync(destination, '{}');
    expect(() => packageReferenceData(target)).toThrow('Refusing to overwrite');
    expect(readFileSync(destination, 'utf8')).toBe('{}');
  });
  it('validates source content before creating any target data', () => {
    const source = join(root, 'invalid.json');
    writeFileSync(source, JSON.stringify({ airports: [] }));
    expect(() => packageReferenceData(target, source)).toThrow('Airport input');
    expect(execute().status).not.toBe(0);
  });
  it('rejects an uncompiled or incorrectly selected output directory', () => {
    expect(() => packageReferenceData(join(root, 'missing'))).toThrow(
      'Compile the reference validator',
    );
  });
});
