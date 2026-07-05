import { describe, it, expect } from 'vitest';
import { DATA, validateAll } from '../src/core/data';

describe('data files (criterion 7: all tuning from /data JSON, schema-validated)', () => {
  it('all data files pass schema validation', () => {
    expect(() => validateAll()).not.toThrow();
  });
  it('full-roster catalog shape (§4/§6/§7.2)', () => {
    expect(Object.keys(DATA.mechs).sort()).toEqual(['jackknife', 'longstride', 'widow', 'workhorse']);
    expect(Object.keys(DATA.enemies)).toContain('skitter');
    expect(Object.keys(DATA.enemies)).toContain('spitter');
    expect(Object.keys(DATA.crops)).toContain('dome_wheat');
    expect(DATA.world.breachNodes).toHaveLength(6);
    // §4 table spot checks
    expect(DATA.mechs.widow.legs).toBe(4);
    expect(DATA.mechs.jackknife.exotic).toBe(true);
    expect(DATA.mechs.longstride.walkSpeed).toBe(8.5);
  });
});
