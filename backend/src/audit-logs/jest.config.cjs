// GEN-07 offline only. Run from backend using Node --experimental-vm-modules.
module.exports = {
  rootDir: '.',
  testRegex: '.*\\.spec\\.ts$',
  testEnvironment: 'node',
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      { tsconfig: { rootDir: '.', incremental: false } },
    ],
  },
};
