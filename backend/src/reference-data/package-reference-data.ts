import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { validateReferenceData } from './validate-reference-data';

// Explicit Task 8 release step. Does not alter Nest/package configuration or
// overwrite a different packaged dataset. The JSON remains the single source.
export function packageReferenceData(
  targetDirectory: string,
  sourcePath = resolve(
    typeof __dirname === 'undefined'
      ? resolve(process.cwd(), 'src/reference-data')
      : __dirname,
    'data/reference-seed-data.json',
  ),
) {
  const source = readFileSync(sourcePath);
  validateReferenceData(JSON.parse(source.toString('utf8')));
  const target = resolve(targetDirectory);
  if (!existsSync(resolve(target, 'validate-reference-data.js')))
    throw new Error(
      'Compile the reference validator into the target directory before packaging',
    );
  const destination = resolve(target, 'data/reference-seed-data.json');
  if (existsSync(destination)) {
    if (!readFileSync(destination).equals(source))
      throw new Error(
        'Refusing to overwrite a different packaged reference dataset',
      );
    return destination;
  }
  mkdirSync(resolve(target, 'data'), { recursive: true });
  writeFileSync(destination, source, { flag: 'wx' });
  return destination;
}

if (typeof require !== 'undefined' && require.main === module) {
  const [targetDirectory] = process.argv.slice(2);
  if (!targetDirectory || process.argv.length !== 3) {
    console.error(
      'Usage: package-reference-data <compiled-reference-data-directory>',
    );
    process.exitCode = 1;
  } else {
    try {
      console.log(packageReferenceData(targetDirectory));
    } catch {
      console.error(
        'GEN-12 asset packaging failed; verify source, validation and compiled destination.',
      );
      process.exitCode = 1;
    }
  }
}
