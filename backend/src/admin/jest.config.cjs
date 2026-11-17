// ACC-14 offline suite; leave shared test configuration unchanged.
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
