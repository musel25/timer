import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './seed';

describe('new account appearance', () => {
  it('starts with the porcelain Day theme and cobalt accent', () => {
    expect(DEFAULT_SETTINGS.theme).toBe('day');
    expect(DEFAULT_SETTINGS.accent).toBe('blue');
  });
});
