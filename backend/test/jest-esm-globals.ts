// Jest's ESM runner does not inject the jest object used by older module suites.
import { jest } from '@jest/globals';
Object.assign(globalThis, { jest });
