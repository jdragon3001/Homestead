import { describe, it, expect } from 'vitest';
import { DATA, validateAll } from '../src/core/data';

describe('data files (criterion 7: all tuning from /data JSON, schema-validated)', () => {
  it('all data files pass schema validation', () => {
    expect(() => validateAll()).not.toThrow();
  });
  it('M1 catalog shape', () => {
    expect(Object.keys(DATA.mechs)).toEqual(['workhorse']);
    expect(Object.keys(DATA.enemies).sort()).toEqual(['skitter', 'spitter']);
    expect(Object.keys(DATA.crops).sort()).toEqual(['dome_wheat', 'quickroot', 'sugarleaf']);
    expect(DATA.world.breachNodes).toHaveLength(6);
  });
});
