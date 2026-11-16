import { main } from './seed-reference-data';

// GEN-12: Loading any database/framework initialization dependency must fail
// these tests, even if a developer accidentally connects during preview.
jest.mock('@nestjs/core', () => {
  throw new Error('Preview must not load Nest core');
});
jest.mock('@nestjs/config', () => {
  throw new Error('Preview must not load environment configuration');
});
jest.mock('@nestjs/mongoose', () => {
  throw new Error('Preview must not load Mongoose');
});

describe('GEN-12 CLI preview (offline)', () => {
  it('validates and reports three datasets without database initialization', async () => {
    const argv = process.argv;
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      process.argv = ['node', 'seed-reference-data.ts'];
      await expect(main()).resolves.toBeUndefined();
      expect(log).toHaveBeenCalledWith('countries: 8 records');
      expect(log).toHaveBeenCalledWith('cities: 8 records');
      expect(log).toHaveBeenCalledWith('attractions: 8 records');
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining('No database connection or changes'),
      );
    } finally {
      process.argv = argv;
      log.mockRestore();
    }
  });
});
