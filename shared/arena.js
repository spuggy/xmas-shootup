// The one hand-built arena. Everything solid is an axis-aligned box, which
// keeps collision and ray casting simple and fast on both client and server.
//
// Coordinates: x/z are the ground plane, y is up. The play area is 44 x 44 m.

export const ARENA_HALF = 22;
const WALL_HEIGHT = 6;

function box(kind, x1, y1, z1, x2, y2, z2) {
  return {
    kind,
    min: [Math.min(x1, x2), Math.min(y1, y2), Math.min(z1, z2)],
    max: [Math.max(x1, x2), Math.max(y1, y2), Math.max(z1, z2)],
  };
}

function buildBoxes() {
  const H = ARENA_HALF;
  const b = [];

  // Floor and outer walls
  b.push(box('floor', -H, -1, -H, H, 0, H));
  b.push(box('wall', -H - 1, 0, -H - 1, H + 1, WALL_HEIGHT, -H));
  b.push(box('wall', -H - 1, 0, H, H + 1, WALL_HEIGHT, H + 1));
  b.push(box('wall', -H - 1, 0, -H, -H, WALL_HEIGHT, H));
  b.push(box('wall', H, 0, -H, H + 1, WALL_HEIGHT, H));

  // Central raised platform (3 m) with stairs on the north and south sides
  b.push(box('platform', -4, 0, -4, 4, 3, 4));
  for (const s of [1, -1]) {
    for (let i = 0; i < 5; i++) {
      const h = 2.5 - i * 0.5;
      b.push(box('stairs', -1.5, 0, s * (4 + i), 1.5, h, s * (5 + i)));
    }
  }
  // Small cover blocks on the platform corners
  for (const sx of [1, -1]) {
    for (const sz of [1, -1]) {
      b.push(box('cover', sx * 4, 3, sz * 4, sx * 3, 4.2, sz * 3));
    }
  }

  // Christmas tree in the middle of the platform. Only its trunk-and-lower-
  // branches core is solid, so it works as cover without filling the platform.
  b.push(box('tree', -0.9, 3, -0.9, 0.9, 9, 0.9));

  // Snowmen near the east and west walls (solid, about head height)
  for (const [x, z] of [[19, 13], [-19, -13], [-19, 13], [19, -13]]) {
    b.push(box('snowman', x - 0.5, 0, z - 0.5, x + 0.5, 1.9, z + 0.5));
  }

  // Pillars east/west of the platform
  for (const sx of [1, -1]) {
    b.push(box('pillar', sx * 8.75, 0, -0.75, sx * 7.25, WALL_HEIGHT, 0.75));
  }

  // L-shaped cover walls in each quadrant
  for (const sx of [1, -1]) {
    for (const sz of [1, -1]) {
      b.push(box('cover', sx * 10, 0, sz * 12, sx * 15, 2.2, sz * 12.8));
      b.push(box('cover', sx * 10, 0, sz * 8, sx * 10.8, 2.2, sz * 12.8));
    }
  }

  // Long low walls near the east and west edges
  for (const sx of [1, -1]) {
    b.push(box('cover', sx * 13, 0, -4, sx * 13.8, 1.6, 4));
  }

  // Crates: 1 m crates can be jumped onto, 2 m ones can't
  const crates = [
    [5, 15, 1], [6.2, 15, 1], [5.6, 16.2, 2],
    [-5, -15, 1], [-6.2, -15, 1], [-5.6, -16.2, 2],
    [-16, 6, 1], [16, -6, 1],
    [-12, 18, 2], [12, -18, 2],
    [18, 10, 1], [-18, -10, 1],
  ];
  for (const [x, z, h] of crates) {
    b.push(box('crate', x - 0.5, 0, z - 0.5, x + 0.5, h, z + 0.5));
  }

  return b;
}

export const BOXES = buildBoxes();

// Spread out around the edges, so players don't spawn next to each other.
export const SPAWN_POINTS = [
  [19, 19], [-19, 19], [19, -19], [-19, -19],
  [0, 19], [0, -19], [19, 0], [-19, 0],
].map(([x, z]) => ({ x, y: 0, z, yaw: Math.atan2(x, z) })); // face the centre
