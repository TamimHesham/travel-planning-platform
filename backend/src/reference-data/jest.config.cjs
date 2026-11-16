// GEN-12 offline suite: leave the team's shared Jest/TypeScript config unchanged.
// From backend: node --experimental-vm-modules node_modules/jest/bin/jest.js
// --config src/reference-data/jest.config.cjs --runInBand --no-cache
module.exports = {
  rootDir: '.',
  testRegex: '.*\\.spec\\.ts$',
  testEnvironment: 'node',
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      {
        tsconfig: { rootDir: '.', incremental: false },
      },
    ],
  },
};
