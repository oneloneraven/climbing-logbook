import { describe, expect, it } from "vitest";
import { CLIMBS, LOCATIONS, PLACES } from "../../brand/screens/logbook.js";
import { SCREENS } from "../../brand/screens/screens.js";
import { hardestBetaMovements } from "../../server/lib/hardest-beta.js";
import { ENTRY_WALL_ANGLES, validateEntryShape } from "../../shared/entry-schema.js";
import { strengthsFor } from "../../shared/strengths-stats.js";

const unique = values => new Set(values).size === values.length;

describe("screen capture list", () => {
  it("names each screen uniquely, in lower case with hyphens, so each gets its own file", () => {
    const names = SCREENS.map(screen => screen.name);
    expect(names.filter(name => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name))).toEqual([]);
    expect(unique([...names, ...names.map(name => `${name}-dark`)])).toBe(true);
  });
});

describe("screen capture logbook", () => {
  const climbs = CLIMBS.map(climb => ({ ...climb, movements: hardestBetaMovements(climb.hardestBeta) }));

  it("gives every wall angle a level, each different, so the radar has a shape", () => {
    const levels = strengthsFor("boulder", climbs).angles.map(angle => angle.level);
    expect(levels).toHaveLength(ENTRY_WALL_ANGLES.length);
    expect(levels).not.toContain(null);
    expect(unique(levels)).toBe(true);
  });

  it("holds only climbs the app would accept, each at a listed place", () => {
    const places = new Set(PLACES.map(place => place.id));
    const locations = new Set(LOCATIONS.map(location => location.id));
    expect(CLIMBS.map(validateEntryShape).filter(Boolean)).toEqual([]);
    expect(CLIMBS.filter(climb => !places.has(climb.placeId))).toEqual([]);
    expect(PLACES.filter(place => !locations.has(place.locationId))).toEqual([]);
  });

  it.each([
    ["locations", LOCATIONS],
    ["places", PLACES],
    ["climbs", CLIMBS],
  ])("gives %s distinct ids and creation times, in order, so they list the same way every run", (_, rows) => {
    const times = rows.map(row => row.createdAt);
    expect(unique(rows.map(row => row.id))).toBe(true);
    expect(unique(times)).toBe(true);
    expect([...times].sort()).toEqual(times);
  });
});
