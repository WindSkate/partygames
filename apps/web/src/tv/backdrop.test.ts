import { describe, expect, it } from 'vitest';
import { LIGHT_COUNT, LIGHT_Y, MIN_BAR, aimLights, newspaperPage } from './backdrop.ts';

describe('newspaper backdrop', () => {
  it('draws the same page every time, with nothing as thin as text', () => {
    const page = newspaperPage();
    expect(newspaperPage()).toBe(page);
    const heights = [...page.matchAll(/ height='(-?[\d.]+)' rx/g)].map((match) => Number(match[1]));
    expect(heights.length).toBeGreaterThan(20);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(MIN_BAR);
  });
});

describe('spotlights', () => {
  it('hang apart and shine down into the stage', () => {
    for (let run = 0; run < 200; run++) {
      const lights = aimLights(null);
      expect(lights).toHaveLength(LIGHT_COUNT);
      for (const [index, light] of lights.entries()) {
        expect(light.x).toBeGreaterThan(640 * index);
        expect(light.x).toBeLessThan(640 * (index + 1));
        expect(Math.abs(light.angle)).toBeLessThanOrEqual(40);
      }
    }
  });

  it('move visibly from one phase to the next', () => {
    let lights = aimLights(null);
    let still = 0;
    for (let run = 0; run < 300; run++) {
      const next = aimLights(lights);
      still += next.filter((light, index) => {
        const before = lights[index]!;
        return Math.abs(light.x - before.x) < 160 && Math.abs(light.angle - before.angle) < 12;
      }).length;
      lights = next;
    }
    expect(still).toBeLessThan(5);
  });

  it('all turn to a target', () => {
    const target = { x: 617, y: 420 };
    for (const light of aimLights(null, target)) {
      const reach = light.x - Math.tan((light.angle * Math.PI) / 180) * (target.y - LIGHT_Y);
      expect(reach).toBeCloseTo(target.x, 5);
    }
  });
});
