export const TILE_SIZE = 2.6;

export enum TileType {
  Void = 0,
  Floor = 1,
  Wall = 2,
  Pillar = 3,
}

export interface DungeonRoom {
  id: number;
  x: number; // tile coordinates
  y: number;
  w: number;
  h: number;
  cx: number; // center tile
  cy: number;
  kind: 'start' | 'crypt' | 'nave' | 'vault' | 'boss';
}

export interface DungeonProp {
  id: string;
  kind: 'brazier' | 'chest' | 'urn' | 'stairs' | 'torch';
  wx: number; // world x
  wz: number; // world z
  opened?: boolean;
  looted?: boolean;
  broken?: boolean;
  used?: boolean;
  roomId: number;
}

export interface MonsterSpawnPoint {
  wx: number;
  wz: number;
  monsterId: string;
  isElite: boolean;
  eliteAffix?: 'Necrotic Aura' | 'Vampiric' | 'Hasted' | 'Arcane Shielded';
  roomId: number;
}

export interface DungeonFloor {
  floorNumber: number;
  width: number;
  height: number;
  tiles: Uint8Array;
  explored: Uint8Array;
  rooms: DungeonRoom[];
  props: DungeonProp[];
  spawns: MonsterSpawnPoint[];
  startWorld: { x: number; z: number };
  stairsWorld: { x: number; z: number };
}

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function tileToWorld(tx: number, ty: number): { x: number; z: number } {
  return {
    x: tx * TILE_SIZE,
    z: ty * TILE_SIZE,
  };
}

export function worldToTile(wx: number, wz: number): { tx: number; ty: number } {
  return {
    tx: Math.round(wx / TILE_SIZE),
    ty: Math.round(wz / TILE_SIZE),
  };
}

export function generateTrainingFloor(): DungeonFloor {
  const width = 32;
  const height = 34;
  const tiles = new Uint8Array(width * height);
  const explored = new Uint8Array(width * height);
  const rooms: DungeonRoom[] = [];
  const props: DungeonProp[] = [];
  const spawns: MonsterSpawnPoint[] = [];

  const carveRect = (x: number, y: number, w: number, h: number) => {
    for (let ry = y; ry < y + h; ry++) {
      for (let rx = x; rx < x + w; rx++) {
        if (rx >= 1 && rx < width - 1 && ry >= 1 && ry < height - 1) {
          tiles[ry * width + rx] = TileType.Floor;
        }
      }
    }
  };

  // Zone 1: South Sanctuary Entry (Movement & Exploration)
  carveRect(12, 23, 8, 7);
  rooms.push({ id: 0, x: 12, y: 23, w: 8, h: 7, cx: 16, cy: 26, kind: 'start' });

  // Corridor from Entry -> Central Proving Yard
  carveRect(14, 19, 4, 5);

  // Zone 2: Central Proving Yard (Training Dummies + West Armory Alcove + East Rest Shrine)
  carveRect(10, 11, 12, 9);
  rooms.push({ id: 1, x: 10, y: 11, w: 12, h: 9, cx: 16, cy: 15, kind: 'nave' });

  // West Armory Alcove (Supply Chest & Equipping)
  carveRect(4, 13, 6, 5);
  rooms.push({ id: 2, x: 4, y: 13, w: 6, h: 5, cx: 7, cy: 15, kind: 'vault' });

  // East Sanctuary Brazier Alcove (Short Rest)
  carveRect(22, 13, 6, 5);
  rooms.push({ id: 3, x: 22, y: 13, w: 6, h: 5, cx: 25, cy: 15, kind: 'crypt' });

  // Corridor from Proving Yard -> North Ossuary Gate
  carveRect(14, 8, 4, 4);

  // Zone 3: North Ossuary Gate (Live Combat Trial + Descent Portal to Floor 1)
  carveRect(11, 2, 10, 7);
  rooms.push({ id: 4, x: 11, y: 2, w: 10, h: 7, cx: 16, cy: 5, kind: 'boss' });

  // Wrap all Floor tiles with Gothic Walls
  const getTile = (x: number, y: number): TileType => {
    if (x < 0 || x >= width || y < 0 || y >= height) return TileType.Void;
    return tiles[y * width + x] as TileType;
  };
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      if (getTile(x, y) !== TileType.Void) continue;
      let adj = false;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (getTile(x + dx, y + dy) === TileType.Floor) adj = true;
        }
      }
      if (adj) tiles[y * width + x] = TileType.Wall;
    }
  }

  // Cathedral Pillars framing the Proving Yard
  const pillarCoords = [
    [11, 12],
    [20, 12],
    [11, 18],
    [20, 18],
    [12, 3],
    [19, 3],
  ];
  for (const [px, py] of pillarCoords) {
    tiles[py * width + px] = TileType.Pillar;
  }

  const startWorld = tileToWorld(16, 27);
  const stairsWorld = tileToWorld(16, 3);
  let pid = 0;

  // Warm torches lining the courtyard path
  const torches = [
    [13, 28],
    [18, 28],
    [13, 23],
    [18, 23],
    [5, 14],
    [26, 14],
    [13, 8],
    [18, 8],
    [13, 3],
    [18, 3],
  ];
  for (const [tx, ty] of torches) {
    const wp = tileToWorld(tx, ty);
    props.push({ id: `tprop_${pid++}`, kind: 'torch', wx: wp.x, wz: wp.z, roomId: 0 });
  }

  // Breakable Urns near the entry path (teach smashing props for gold/potions!)
  const urnCoords = [
    [13, 25],
    [18, 25],
    [13, 21],
    [18, 21],
  ];
  for (const [ux, uy] of urnCoords) {
    const wp = tileToWorld(ux, uy);
    props.push({ id: `tprop_${pid++}`, kind: 'urn', wx: wp.x, wz: wp.z, roomId: 0 });
  }

  // West Armory Training Supply Chest
  const chestPos = tileToWorld(6, 15);
  props.push({ id: `tprop_${pid++}`, kind: 'chest', wx: chestPos.x, wz: chestPos.z, roomId: 2 });

  // East Sanctuary Short-Rest Brazier
  const brazierPos = tileToWorld(25, 15);
  props.push({ id: `tprop_${pid++}`, kind: 'brazier', wx: brazierPos.x, wz: brazierPos.z, roomId: 3 });

  // North Descent Portal to Floor 1
  props.push({ id: `tprop_${pid++}`, kind: 'stairs', wx: stairsWorld.x, wz: stairsWorld.z, roomId: 4 });

  // Training Dummies in the Central Proving Yard (3 Straw + 1 Armored)
  const dummyCoords: [number, number, string][] = [
    [14, 15, 'training_dummy'],
    [16, 14, 'training_dummy'],
    [18, 15, 'training_dummy'],
    [16, 12, 'armored_dummy'],
  ];
  for (const [dx, dy, mid] of dummyCoords) {
    const wp = tileToWorld(dx, dy);
    spawns.push({ wx: wp.x, wz: wp.z, monsterId: mid, isElite: false, roomId: 1 });
  }

  // Live Combat Trial: 2 Gate Skeletons in North Room
  const sk1 = tileToWorld(14, 5);
  const sk2 = tileToWorld(18, 5);
  spawns.push({ wx: sk1.x, wz: sk1.z, monsterId: 'skeleton', isElite: false, roomId: 4 });
  spawns.push({ wx: sk2.x, wz: sk2.z, monsterId: 'skeleton', isElite: false, roomId: 4 });

  return {
    floorNumber: 0,
    width,
    height,
    tiles,
    explored,
    rooms,
    props,
    spawns,
    startWorld,
    stairsWorld,
  };
}

export function generateDungeonFloor(floorNumber: number): DungeonFloor {
  const width = 46;
  const height = 46;
  const tiles = new Uint8Array(width * height);
  const explored = new Uint8Array(width * height);
  const rooms: DungeonRoom[] = [];
  const props: DungeonProp[] = [];
  const spawns: MonsterSpawnPoint[] = [];

  const setTile = (x: number, y: number, t: TileType) => {
    if (x >= 1 && x < width - 1 && y >= 1 && y < height - 1) {
      tiles[y * width + x] = t;
    }
  };
  const getTile = (x: number, y: number): TileType => {
    if (x < 0 || x >= width || y < 0 || y >= height) return TileType.Void;
    return tiles[y * width + x] as TileType;
  };

  // Place 8-10 non-overlapping gothic rooms
  const targetRooms = 8 + Math.min(2, floorNumber);
  let attempts = 0;

  while (rooms.length < targetRooms && attempts < 220) {
    attempts++;
    const isFirst = rooms.length === 0;
    const isLast = rooms.length === targetRooms - 1;
    const w = isFirst ? 7 : isLast ? 10 : randInt(6, 9);
    const h = isFirst ? 7 : isLast ? 10 : randInt(6, 9);
    const x = randInt(3, width - w - 4);
    const y = randInt(3, height - h - 4);

    let overlaps = false;
    for (const r of rooms) {
      if (x <= r.x + r.w + 2 && x + w + 2 >= r.x && y <= r.y + r.h + 2 && y + h + 2 >= r.y) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;

    const kind: DungeonRoom['kind'] = isFirst
      ? 'start'
      : isLast
        ? 'boss'
        : rooms.length % 3 === 0
          ? 'vault'
          : rooms.length % 2 === 0
            ? 'nave'
            : 'crypt';

    rooms.push({
      id: rooms.length,
      x,
      y,
      w,
      h,
      cx: Math.floor(x + w / 2),
      cy: Math.floor(y + h / 2),
      kind,
    });

    for (let ry = y; ry < y + h; ry++) {
      for (let rx = x; rx < x + w; rx++) {
        setTile(rx, ry, TileType.Floor);
      }
    }
  }

  // Ensure the farthest room from start is marked as the boss room
  if (rooms.length > 1) {
    const start = rooms[0];
    let farthestIdx = rooms.length - 1;
    let bestDist = -1;
    for (let i = 1; i < rooms.length; i++) {
      const d = Math.hypot(rooms[i].cx - start.cx, rooms[i].cy - start.cy);
      if (d > bestDist) {
        bestDist = d;
        farthestIdx = i;
      }
    }
    for (let i = 1; i < rooms.length; i++) {
      if (rooms[i].kind === 'boss') rooms[i].kind = 'crypt';
    }
    rooms[farthestIdx].kind = 'boss';
  }

  // Connect rooms with wide 3-tile gothic corridors (feels awesome for ARPG movement!)
  const carveCorridor = (x1: number, y1: number, x2: number, y2: number) => {
    let cx = x1;
    let cy = y1;
    while (cx !== x2) {
      for (let dy = -1; dy <= 1; dy++) setTile(cx, cy + dy, TileType.Floor);
      cx += cx < x2 ? 1 : -1;
    }
    while (cy !== y2) {
      for (let dx = -1; dx <= 1; dx++) setTile(cx + dx, cy, TileType.Floor);
      cy += cy < y2 ? 1 : -1;
    }
  };

  // Connect each room to its nearest already-connected room (MST-like + 1 loop)
  for (let i = 1; i < rooms.length; i++) {
    let bestJ = 0;
    let bestD = Infinity;
    for (let j = 0; j < i; j++) {
      const d = Math.hypot(rooms[i].cx - rooms[j].cx, rooms[i].cy - rooms[j].cy);
      if (d < bestD) {
        bestD = d;
        bestJ = j;
      }
    }
    carveCorridor(rooms[bestJ].cx, rooms[bestJ].cy, rooms[i].cx, rooms[i].cy);
  }
  if (rooms.length > 3) {
    carveCorridor(rooms[1].cx, rooms[1].cy, rooms[rooms.length - 2].cx, rooms[rooms.length - 2].cy);
  }

  // Wrap all floor tiles with gothic walls
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      if (getTile(x, y) !== TileType.Void) continue;
      let adjacentFloor = false;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (getTile(x + dx, y + dy) === TileType.Floor) {
            adjacentFloor = true;
          }
        }
      }
      if (adjacentFloor) {
        tiles[y * width + x] = TileType.Wall;
      }
    }
  }

  // Place gothic pillars inside large rooms (cathedral feel)
  for (const r of rooms) {
    if (r.w >= 7 && r.h >= 7 && r.kind !== 'start') {
      const corners = [
        [r.x + 2, r.y + 2],
        [r.x + r.w - 3, r.y + 2],
        [r.x + 2, r.y + r.h - 3],
        [r.x + r.w - 3, r.y + r.h - 3],
      ];
      for (const [px, py] of corners) {
        if (Math.abs(px - r.cx) > 1 || Math.abs(py - r.cy) > 1) {
          setTile(px, py, TileType.Pillar);
        }
      }
    }
  }

  // Populate props and SRD 5.2 monster packs
  let propCounter = 0;
  const startRoom = rooms[0];
  const bossRoom = rooms.find((r) => r.kind === 'boss') ?? rooms[rooms.length - 1];

  const startWorld = tileToWorld(startRoom.cx, startRoom.cy);
  const stairsWorld = tileToWorld(bossRoom.cx, bossRoom.cy);

  // Starting sanctuary Short-Rest Brazier
  props.push({
    id: `prop_${propCounter++}`,
    kind: 'brazier',
    wx: startWorld.x + TILE_SIZE * 1.4,
    wz: startWorld.z - TILE_SIZE * 1.1,
    roomId: startRoom.id,
  });

  // Descent portal / stairs in boss room
  props.push({
    id: `prop_${propCounter++}`,
    kind: 'stairs',
    wx: stairsWorld.x,
    wz: stairsWorld.z - TILE_SIZE * 2.2,
    roomId: bossRoom.id,
  });

  const floor1Pool = ['skeleton', 'skeleton', 'zombie', 'skeleton_archer', 'ghoul'];
  const floor2Pool = ['skeleton', 'skeleton_archer', 'ghoul', 'shadow', 'gargoyle', 'zombie'];
  const floor3Pool = ['ghoul', 'shadow', 'gargoyle', 'wight', 'skeleton_archer'];
  const pool = floorNumber === 1 ? floor1Pool : floorNumber === 2 ? floor2Pool : floor3Pool;
  const affixes: MonsterSpawnPoint['eliteAffix'][] = [
    'Necrotic Aura',
    'Vampiric',
    'Hasted',
    'Arcane Shielded',
  ];

  for (const r of rooms) {
    // Torches near room corners for warm Diablo-style light pools
    const torchPositions = [
      tileToWorld(r.x + 1, r.y + 1),
      tileToWorld(r.x + r.w - 2, r.y + r.h - 2),
    ];
    for (const tp of torchPositions) {
      props.push({
        id: `prop_${propCounter++}`,
        kind: 'torch',
        wx: tp.x,
        wz: tp.z,
        roomId: r.id,
      });
    }

    if (r.kind === 'start') continue;

    // Breakable urns along room edges
    for (let u = 0; u < 3; u++) {
      const ux = randInt(r.x + 1, r.x + r.w - 2);
      const uy = randInt(r.y + 1, r.y + r.h - 2);
      if (getTile(ux, uy) === TileType.Floor && (ux !== r.cx || uy !== r.cy)) {
        const wpos = tileToWorld(ux, uy);
        props.push({
          id: `prop_${propCounter++}`,
          kind: 'urn',
          wx: wpos.x + (Math.random() - 0.5) * 0.8,
          wz: wpos.z + (Math.random() - 0.5) * 0.8,
          roomId: r.id,
        });
      }
    }

    // Treasure chests in vault rooms or mid-floor rooms
    if (r.kind === 'vault' || Math.random() < 0.35) {
      const cw = tileToWorld(r.cx, r.cy);
      props.push({
        id: `prop_${propCounter++}`,
        kind: 'chest',
        wx: cw.x,
        wz: cw.z,
        roomId: r.id,
      });
    }

    // Mid-dungeon Short Rest Brazier in one nave
    if (r.kind === 'nave' && !props.some((p) => p.kind === 'brazier' && p.roomId !== startRoom.id)) {
      const bw = tileToWorld(r.cx, r.cy);
      props.push({
        id: `prop_${propCounter++}`,
        kind: 'brazier',
        wx: bw.x,
        wz: bw.z,
        roomId: r.id,
      });
    }

    if (r.kind === 'boss') {
      const bw = tileToWorld(r.cx, r.cy);
      if (floorNumber >= 3) {
        // Act I Boss: Lord Malakor, Wight Sovereign!
        spawns.push({
          wx: bw.x,
          wz: bw.z,
          monsterId: 'boss_malakor',
          isElite: true,
          roomId: r.id,
        });
        // Honor guard skeletons
        for (let g = 0; g < 3; g++) {
          const ang = (g / 3) * Math.PI * 2;
          spawns.push({
            wx: bw.x + Math.cos(ang) * 4.2,
            wz: bw.z + Math.sin(ang) * 4.2,
            monsterId: g === 0 ? 'wight' : 'skeleton_archer',
            isElite: false,
            roomId: r.id,
          });
        }
      } else {
        // Floor Guardian Elite
        const guardianId = floorNumber === 1 ? 'wight' : 'gargoyle';
        spawns.push({
          wx: bw.x,
          wz: bw.z,
          monsterId: guardianId,
          isElite: true,
          eliteAffix: affixes[floorNumber % affixes.length],
          roomId: r.id,
        });
        for (let g = 0; g < 4; g++) {
          const ang = (g / 4) * Math.PI * 2;
          spawns.push({
            wx: bw.x + Math.cos(ang) * 3.8,
            wz: bw.z + Math.sin(ang) * 3.8,
            monsterId: pool[randInt(0, pool.length - 1)],
            isElite: false,
            roomId: r.id,
          });
        }
      }
      continue;
    }

    // Normal room monster squad (3-5 monsters + chance of Elite champion)
    const count = randInt(3, 5);
    const hasElite = r.kind === 'vault' || Math.random() < 0.35;
    for (let m = 0; m < count; m++) {
      const mx = randInt(r.x + 1, r.x + r.w - 2);
      const my = randInt(r.y + 1, r.y + r.h - 2);
      if (getTile(mx, my) !== TileType.Floor) continue;
      const wpos = tileToWorld(mx, my);
      const isElite = hasElite && m === 0;
      spawns.push({
        wx: wpos.x + (Math.random() - 0.5) * 1.1,
        wz: wpos.z + (Math.random() - 0.5) * 1.1,
        monsterId: pool[randInt(0, pool.length - 1)],
        isElite,
        eliteAffix: isElite ? affixes[randInt(0, affixes.length - 1)] : undefined,
        roomId: r.id,
      });
    }
  }

  return {
    floorNumber,
    width,
    height,
    tiles,
    explored,
    rooms,
    props,
    spawns,
    startWorld,
    stairsWorld,
  };
}

export function isPointWalkable(floor: DungeonFloor, wx: number, wz: number, radius = 0.45): boolean {
  const offsets = [
    [0, 0],
    [radius, 0],
    [-radius, 0],
    [0, radius],
    [0, -radius],
  ];
  for (const [ox, oz] of offsets) {
    const { tx, ty } = worldToTile(wx + ox, wz + oz);
    if (tx < 0 || tx >= floor.width || ty < 0 || ty >= floor.height) return false;
    const t = floor.tiles[ty * floor.width + tx];
    if (t !== TileType.Floor) return false;
  }
  return true;
}

export function revealFogAround(floor: DungeonFloor, wx: number, wz: number, tileRadius = 6): void {
  const { tx, ty } = worldToTile(wx, wz);
  const r2 = tileRadius * tileRadius;
  for (let dy = -tileRadius; dy <= tileRadius; dy++) {
    for (let dx = -tileRadius; dx <= tileRadius; dx++) {
      if (dx * dx + dy * dy > r2) continue;
      const nx = tx + dx;
      const ny = ty + dy;
      if (nx >= 0 && nx < floor.width && ny >= 0 && ny < floor.height) {
        floor.explored[ny * floor.width + nx] = 1;
      }
    }
  }
}
