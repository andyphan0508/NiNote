import { expect, it } from 'vitest';
import { detectEol } from './source';

it('detectEol', () => {
  expect(detectEol('a\nb')).toBe('\n');
  expect(detectEol('a\r\nb\r\n')).toBe('\r\n');
  expect(detectEol('a\r\nb\nc')).toBe('\n');
  expect(detectEol('')).toBe('\n');
});
