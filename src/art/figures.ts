// 병사·무장 도트 그림. 모두 오른쪽(파랑 진영 기준)을 보고 그리고, 빨강은 좌우 반전한다.
// 병사 12×12, 무장 24×24 (병사 그림을 2배로 키운 뒤 수염·깃털 같은 무장별 특징을 덧그린다).

import type { TroopId } from '../sim/types';
import { C, type Color, Grid } from './pixels';

export type Pose = 'walk0' | 'walk1' | 'attack' | 'dead';
export const POSES: Pose[] = ['walk0', 'walk1', 'attack', 'dead'];

type Headgear = 'helmet' | 'cap' | 'scholar' | 'crown' | 'plumed';
type Weapon = 'sword' | 'spear' | 'bow' | 'fan' | 'lance' | 'guandao' | 'halberd' | 'snake';

export interface FigureOpts {
  /** 몸통 */
  main: Color;
  /** 바지·투구 */
  dark: Color;
  /** 투구 장식·방패 무늬·깃발 */
  accent: Color;
  skin: Color;
  headgear: Headgear;
  weapon: Weapon;
  shield?: boolean;
  /** 긴 옷 (책사) — 다리 대신 옷자락 */
  robe?: boolean;
  horse?: { body: Color; dark: Color };
}

/** 얼굴 위치 (12칸 기준) — 무장 장식을 붙일 때 쓴다 */
interface Anchor {
  faceX: number;
  faceY: number;
  /** 등 쪽 x (깃발 꽂는 곳) */
  backX: number;
  topY: number;
}

/**
 * 사람(또는 말 탄 사람) 한 명을 그린다.
 * s = 배율 (병사 1, 무장 2). 좌표는 12칸 기준으로 적고 s배 한다.
 */
export function drawFigure(g: Grid, s: number, o: FigureOpts, pose: Pose): Anchor {
  const R = (x: number, y: number, w: number, h: number, c: Color) => g.rect(x * s, y * s, w * s, h * s, c);
  if (o.horse) return drawRider(g, s, o, pose, R);

  if (pose === 'dead') {
    R(2, 9, 5, 2, o.main);
    R(7, 9, 2, 2, o.skin);
    R(8, 9, 1, 1, o.dark);
    R(1, 10, 1, 1, o.dark);
    R(9, 10, 2, 1, o.weapon === 'bow' ? C.wood : C.metal);
    return { faceX: 7, faceY: 9, backX: 2, topY: 9 };
  }

  // 다리 / 옷자락
  if (o.robe) {
    R(4, 8, 4, 2, o.main);
    if (pose === 'walk1') R(4, 10, 5, 1, o.dark);
    else R(3, 10, 6, 1, o.dark);
  } else if (pose === 'walk0') {
    R(4, 8, 1, 2, o.dark); R(7, 8, 1, 2, o.dark);
    R(3, 10, 2, 1, C.black); R(7, 10, 2, 1, C.black);
  } else if (pose === 'walk1') {
    R(5, 8, 1, 2, o.dark); R(6, 8, 1, 2, o.dark);
    R(5, 10, 1, 1, C.black); R(6, 10, 2, 1, C.black);
  } else {
    R(3, 8, 1, 2, o.dark); R(7, 8, 1, 2, o.dark);
    R(2, 10, 2, 1, C.black); R(7, 10, 2, 1, C.black);
  }

  // 몸통
  R(4, 5, 4, 3, o.main);
  if (!o.robe) R(4, 7, 4, 1, o.dark);
  R(3, 5, 1, 2, o.main); // 뒤쪽 팔

  // 머리
  R(4, 3, 4, 2, o.skin);
  R(6, 3, 1, 1, C.black); // 눈
  drawHeadgear(R, o, 4, 1);

  const attack = pose === 'attack';
  // 앞쪽 팔
  if (attack && o.weapon !== 'fan') {
    R(8, 5, 1, 1, o.main);
    R(9, 5, 1, 1, o.skin);
  } else if (attack) {
    R(8, 3, 1, 2, o.main);
    R(8, 2, 1, 1, o.skin);
  } else {
    R(8, 5, 1, 1, o.main);
    R(8, 6, 1, 1, o.skin);
  }

  if (o.shield) {
    R(2, 5, 2, 4, C.metalDark);
    R(2, 6, 1, 2, o.accent);
  }

  // 무기
  switch (o.weapon) {
    case 'sword':
      if (attack) { R(9, 5, 1, 1, C.wood); R(10, 5, 2, 1, C.metal); }
      else { R(9, 6, 1, 1, C.wood); R(9, 2, 1, 4, C.metal); }
      break;
    case 'spear':
    case 'snake':
    case 'guandao':
    case 'halberd':
      if (attack) {
        R(4, 5, 7, 1, C.wood);
        R(11, 5, 1, 1, C.metal);
        if (o.weapon !== 'spear') R(10, 4, 1, 1, C.metal);
      } else {
        R(9, 1, 1, 10, C.wood);
        R(9, 0, 1, 2, C.metal);
        if (o.weapon === 'guandao' || o.weapon === 'halberd') R(10, 1, 1, 2, C.metal);
        if (o.weapon === 'halberd') R(8, 1, 1, 1, C.metal);
      }
      break;
    case 'bow':
      if (attack) {
        R(10, 3, 1, 5, C.wood); R(9, 2, 1, 1, C.wood); R(9, 8, 1, 1, C.wood);
        R(7, 3, 1, 1, C.string); R(7, 7, 1, 1, C.string);
        R(7, 5, 4, 1, C.wood); R(11, 5, 1, 1, C.metal);
      } else {
        R(9, 3, 1, 5, C.wood); R(8, 2, 1, 1, C.wood); R(8, 8, 1, 1, C.wood);
      }
      break;
    case 'fan':
      if (attack) { R(9, 1, 2, 2, C.white); R(11, 0, 1, 1, C.purple); }
      else { R(9, 4, 2, 2, C.white); R(9, 6, 1, 1, C.wood); }
      break;
    case 'lance':
      break;
  }
  return { faceX: 4, faceY: 3, backX: 3, topY: 1 };
}

function drawHeadgear(R: (x: number, y: number, w: number, h: number, c: Color) => void, o: FigureOpts, x: number, y: number) {
  switch (o.headgear) {
    case 'helmet':
    case 'plumed':
      R(x, y, 4, 2, o.dark);
      R(x - 1, y + 1, 1, 1, o.dark);
      R(x + 1, y - 1, 2, 1, o.accent);
      break;
    case 'cap':
      R(x, y, 4, 2, o.main);
      R(x, y + 1, 4, 1, o.accent);
      break;
    case 'scholar':
      R(x, y - 1, 4, 3, C.black);
      R(x, y + 1, 4, 1, o.accent);
      break;
    case 'crown':
      R(x, y, 4, 2, o.dark);
      R(x, y - 1, 1, 1, C.gold); R(x + 2, y - 1, 1, 1, C.gold); R(x + 3, y - 1, 1, 1, C.gold);
      R(x, y + 1, 4, 1, C.gold);
      break;
  }
}

function drawRider(
  _g: Grid,
  _s: number,
  o: FigureOpts,
  pose: Pose,
  R: (x: number, y: number, w: number, h: number, c: Color) => void,
): Anchor {
  const h = o.horse!;
  if (pose === 'dead') {
    R(2, 8, 8, 3, h.body);
    R(10, 9, 2, 2, h.body);
    R(3, 11, 6, 1, h.dark);
    R(4, 7, 3, 1, o.main);
    R(7, 7, 1, 1, o.skin);
    return { faceX: 7, faceY: 7, backX: 4, topY: 7 };
  }
  // 말
  R(2, 6, 8, 3, h.body);
  R(3, 8, 6, 1, h.dark);
  R(9, 4, 2, 3, h.body);
  R(10, 3, 2, 2, h.body);
  R(9, 3, 1, 2, h.dark); // 갈기
  R(11, 3, 1, 1, C.black);
  R(1, 6, 1, 3, h.dark); // 꼬리
  const legs = pose === 'walk1' ? [2, 4, 8, 10] : [3, 5, 7, 9];
  for (const lx of legs) R(lx, 9, 1, 2, h.dark);
  // 안장 천
  R(5, 6, 3, 1, o.main);
  R(5, 7, 3, 1, o.accent);
  // 사람
  R(5, 3, 3, 3, o.main);
  R(6, 6, 1, 1, o.dark);
  R(5, 1, 3, 2, o.skin);
  R(7, 1, 1, 1, C.black);
  // 투구 (말 탄 사람은 머리가 3칸이라 따로)
  if (o.headgear === 'crown') {
    R(5, 0, 3, 1, C.gold);
  } else {
    R(5, 0, 3, 1, o.dark);
    R(4, 1, 1, 1, o.dark);
    if (o.headgear !== 'cap') R(6, -1, 1, 1, o.accent);
  }
  const attack = pose === 'attack';
  // 무기 (창)
  if (attack) {
    R(8, 3, 1, 1, o.skin);
    R(4, 3, 7, 1, C.wood);
    R(11, 3, 1, 1, C.metal);
    if (o.weapon === 'guandao' || o.weapon === 'halberd') R(10, 2, 2, 1, C.metal);
  } else {
    R(8, 4, 1, 1, o.skin);
    R(8, 0, 1, 7, C.wood);
    R(8, 0, 1, 1, C.metal);
    if (o.weapon === 'guandao' || o.weapon === 'halberd') R(9, 0, 1, 2, C.metal);
    if (o.weapon === 'halberd') R(7, 0, 1, 1, C.metal);
  }
  return { faceX: 5, faceY: 1, backX: 5, topY: 0 };
}

// ───────────────────────── 병사 ─────────────────────────

/** 병종별 병사 모습 */
export function soldierOpts(troop: TroopId, team: [Color, Color, Color], accent: Color): FigureOpts {
  const [main, dark] = team;
  const base = { main, dark, accent, skin: C.skin };
  switch (troop) {
    case 'infantry':
      return { ...base, headgear: 'helmet', weapon: 'sword', shield: true };
    case 'spear':
      return { ...base, headgear: 'helmet', weapon: 'spear' };
    case 'cavalry':
      return { ...base, headgear: 'helmet', weapon: 'lance', horse: { body: C.horse, dark: C.horseDark } };
    case 'archer':
      return { ...base, headgear: 'cap', weapon: 'bow' };
    case 'strategist':
      return { ...base, headgear: 'scholar', weapon: 'fan', robe: true };
  }
}

export function soldierSprite(troop: TroopId, team: [Color, Color, Color], accent: Color, pose: Pose): Grid {
  const g = new Grid(12, 12);
  drawFigure(g, 1, soldierOpts(troop, team, accent), pose);
  g.outline(C.outline);
  return g;
}

// ───────────────────────── 무장 ─────────────────────────

interface Hero {
  opts: (team: [Color, Color, Color], accent: Color) => FigureOpts;
  /** 24칸 그림에 덧그리기 */
  extra?: (g: Grid, a: Anchor, pose: Pose) => void;
}

const HEROES: Record<string, Hero> = {
  guanyu: {
    // 녹색 전포, 붉은 얼굴, 긴 수염, 청룡언월도, 적토마는 나중 이야기
    opts: (t, a) => ({ main: C.green, dark: C.greenDark, accent: a, skin: C.redFace, headgear: 'helmet', weapon: 'guandao', horse: { body: 0x8b5a3c, dark: 0x5a3826 } }),
    extra: (g, a, pose) => {
      if (pose === 'dead') return;
      const fx = a.faceX * 2, fy = a.faceY * 2;
      g.rect(fx + 2, fy + 4, 4, 4, C.black);
      g.rect(fx + 3, fy + 8, 2, 3, C.black);
    },
  },
  zhangfei: {
    opts: (t, a) => ({ main: 0x3a3a46, dark: t[1], accent: a, skin: C.skin, headgear: 'helmet', weapon: 'snake' }),
    extra: (g, a, pose) => {
      if (pose === 'dead') return;
      const fx = a.faceX * 2, fy = a.faceY * 2;
      g.rect(fx + 1, fy + 2, 7, 4, C.black); // 덥수룩한 수염
      g.rect(fx + 5, fy, 1, 1, C.black); // 부리부리한 눈
      g.set(fx + 4, fy - 1, C.black);
      g.set(fx + 6, fy - 1, C.black);
    },
  },
  zhaoyun: {
    // 은빛 갑옷, 백마
    opts: (t, a) => ({ main: 0xe4e8f0, dark: t[1], accent: a, skin: C.skin, headgear: 'helmet', weapon: 'spear', horse: { body: 0xf0f0ec, dark: 0xa8acb4 } }),
  },
  zhugeliang: {
    // 흰 학창의, 윤건, 깃털 부채
    opts: (t, a) => ({ main: C.white, dark: 0xb8bcc8, accent: a, skin: C.skin, headgear: 'scholar', weapon: 'fan', robe: true }),
    extra: (g, a, pose) => {
      if (pose === 'dead') return;
      const fx = a.faceX * 2, fy = a.faceY * 2;
      g.rect(fx + 3, fy + 4, 2, 2, C.black); // 짧은 수염
    },
  },
  caocao: {
    opts: (t, a) => ({ main: 0x5a3a7a, dark: 0x332046, accent: a, skin: C.skin, headgear: 'crown', weapon: 'sword' }),
    extra: (g, a, pose) => {
      if (pose === 'dead') return;
      const fx = a.faceX * 2, fy = a.faceY * 2;
      g.rect(fx + 4, fy + 3, 3, 1, C.black); // 콧수염
    },
  },
  xiahoudun: {
    opts: (t, a) => ({ main: 0x6a6f7c, dark: t[1], accent: a, skin: C.skin, headgear: 'helmet', weapon: 'sword', shield: true }),
    extra: (g, a, pose) => {
      if (pose === 'dead') return;
      const fx = a.faceX * 2, fy = a.faceY * 2;
      g.rect(fx + 3, fy, 3, 2, C.black); // 안대
      g.rect(fx, fy, 3, 1, C.black); // 끈
    },
  },
  zhouyu: {
    opts: (t, a) => ({ main: 0xc23a3a, dark: 0x7a1f22, accent: a, skin: C.skin, headgear: 'cap', weapon: 'bow' }),
  },
  liubei: {
    // 황금빛 옷, 쌍고검
    opts: (t, a) => ({ main: 0xd9a83a, dark: t[1], accent: a, skin: C.skin, headgear: 'crown', weapon: 'sword' }),
    extra: (g, a, pose) => {
      if (pose === 'dead') return;
      const fx = a.faceX * 2, fy = a.faceY * 2;
      g.rect(fx + 4, fy + 3, 3, 1, C.black); // 콧수염
    },
  },
  chengyuanzhi: {
    // 황건적: 노란 두건
    opts: (t, a) => ({ main: 0xb8902a, dark: t[1], accent: 0xffe14a, skin: C.skin, headgear: 'cap', weapon: 'sword', shield: true }),
  },
  zhangbao: {
    opts: (t, a) => ({ main: 0xd8b33a, dark: 0x8a6a1a, accent: 0xffe14a, skin: C.skin, headgear: 'scholar', weapon: 'fan', robe: true }),
  },
  zhangjiao: {
    // 태평도 교주: 노란 도포, 흰 수염
    opts: (t, a) => ({ main: 0xf0d04a, dark: 0x9a7a1a, accent: 0xffffff, skin: C.skin, headgear: 'scholar', weapon: 'fan', robe: true }),
    extra: (g, a, pose) => {
      if (pose === 'dead') return;
      const fx = a.faceX * 2, fy = a.faceY * 2;
      g.rect(fx + 2, fy + 4, 5, 3, C.white);
      g.rect(fx + 3, fy + 7, 3, 3, C.white);
    },
  },
  huaxiong: {
    opts: (t, a) => ({ main: 0x5a2e22, dark: t[1], accent: a, skin: C.skin, headgear: 'helmet', weapon: 'guandao', horse: { body: 0x3a3030, dark: 0x1e1818 } }),
    extra: (g, a, pose) => {
      if (pose === 'dead') return;
      const fx = a.faceX * 2, fy = a.faceY * 2;
      g.rect(fx + 1, fy + 3, 5, 2, 0x4a2a1a); // 구레나룻
    },
  },
  dongzhuo: {
    // 폭군: 검은 비단옷, 관, 수염
    opts: (t, a) => ({ main: 0x2a2236, dark: t[1], accent: a, skin: C.skin, headgear: 'crown', weapon: 'sword' }),
    extra: (g, a, pose) => {
      if (pose === 'dead') return;
      const fx = a.faceX * 2, fy = a.faceY * 2;
      g.rect(fx + 1, fy + 3, 7, 3, 0x3a2a1a);
    },
  },
  lubu: {
    // 꿩 깃털 두 가닥, 방천화극, 적토마
    opts: (t, a) => ({ main: 0x8a2a2a, dark: 0x3a1a1a, accent: a, skin: C.skin, headgear: 'plumed', weapon: 'halberd', horse: { body: 0xb8402a, dark: 0x6e2416 } }),
    extra: (g, a, pose) => {
      if (pose === 'dead') return;
      const x = a.faceX * 2 + 1, y = a.topY * 2 - 1;
      for (let i = 0; i < 7; i++) {
        g.set(x - i, y - Math.floor(i / 2), 0xe0452a);
        g.set(x + 2 - i, y - 1 - Math.floor(i / 2), 0xe0452a);
      }
    },
  },
};

/** 깃발: 등에 꽂은 부대 깃발 (부대 색) */
function drawFlag(g: Grid, a: Anchor, accent: Color, team: [Color, Color, Color]) {
  const px = a.backX * 2 - 2;
  const top = Math.max(0, a.topY * 2 - 6);
  g.rect(px, top, 1, 14, C.woodDark);
  g.rect(px - 6, top, 6, 5, accent);
  g.rect(px - 6, top + 4, 6, 1, team[1]);
}

export function generalSprite(
  id: string,
  troop: TroopId,
  team: [Color, Color, Color],
  accent: Color,
  pose: Pose,
): Grid {
  const g = new Grid(24, 24);
  const hero = HEROES[id];
  const opts = hero ? hero.opts(team, accent) : soldierOpts(troop, team, accent);
  // 무장은 팀 색이 잘 보이도록, 영웅 고유색 옷이라도 바지·안장·투구 장식에 팀색을 남긴다
  if (hero && !opts.robe) opts.dark = team[1];
  const a = drawFigure(g, 2, opts, pose);
  hero?.extra?.(g, a, pose);
  if (pose !== 'dead') drawFlag(g, a, accent, team);
  g.outline(C.outline);
  return g;
}
