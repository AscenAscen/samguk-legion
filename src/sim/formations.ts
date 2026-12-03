// 진형 4종: 자동 배치 모양 + 능력 보너스.
// 배치 격자는 3줄(뒷줄·가운데·앞줄) × 5칸. 플레이어는 자동 배치 후 끌어서 바꿀 수 있다.

import { SIM } from './config';
import { TROOPS, generalById } from './data';
import type { Cell, FormationId, Team } from './types';

export const GRID_COLS = 3;
export const GRID_ROWS = 5;
/** 파랑 기준 칸의 x (뒷줄 → 앞줄). 빨강은 좌우를 뒤집는다 */
const COL_X = [170, 255, 340];
const ROW_Y = [130, 225, 320, 415, 510];

export function cellToXY(team: Team, c: Cell): { x: number; y: number } {
  const x = COL_X[c.col];
  return { x: team === 0 ? x : SIM.FIELD_W - x, y: ROW_Y[c.row] };
}

/** 화면 좌표 → 가장 가까운 칸 (파랑 진영 안일 때만) */
export function xyToCell(x: number, y: number): Cell | null {
  if (x < COL_X[0] - 50 || x > COL_X[2] + 50 || y < ROW_Y[0] - 50 || y > ROW_Y[4] + 50) return null;
  let col = 0, row = 0;
  COL_X.forEach((cx, i) => {
    if (Math.abs(x - cx) < Math.abs(x - COL_X[col])) col = i;
  });
  ROW_Y.forEach((ry, i) => {
    if (Math.abs(y - ry) < Math.abs(y - ROW_Y[row])) row = i;
  });
  return { col, row };
}

export interface FormationDef {
  id: FormationId;
  name: string;
  desc: string;
  /** 총대장 자리 */
  cmd: Cell;
  /** 근접 부대 자리 (우선순위 순) */
  melee: Cell[];
  /** 원거리 부대 자리 (우선순위 순) */
  ranged: Cell[];
}

const c = (col: number, row: number): Cell => ({ col, row });

export const FORMATIONS: Record<FormationId, FormationDef> = {
  fish: {
    id: 'fish',
    name: '어린진',
    desc: '중앙 돌파 — 앞줄 가운데 칸 부대 공격 +25%, 전군 속도 +5%',
    cmd: c(0, 2),
    melee: [c(2, 2), c(1, 1), c(1, 3), c(2, 1), c(2, 3)],
    ranged: [c(0, 1), c(0, 3), c(1, 2), c(0, 0), c(0, 4)],
  },
  crane: {
    id: 'crane',
    name: '학익진',
    desc: '양 날개 포위 — 맨 위·아래 칸 부대 공격 +30%, 측면·후방 공격 피해 1.6배',
    cmd: c(0, 2),
    melee: [c(2, 0), c(2, 4), c(1, 1), c(1, 3), c(2, 2)],
    ranged: [c(1, 2), c(0, 1), c(0, 3), c(0, 0), c(0, 4)],
  },
  circle: {
    id: 'circle',
    name: '방원진',
    desc: '수비 — 전군 받는 피해 -15%, 원거리 사거리 +10%, 전군 속도 -10%',
    cmd: c(1, 2),
    melee: [c(2, 2), c(1, 0), c(1, 4), c(0, 2), c(2, 1)],
    ranged: [c(1, 1), c(1, 3), c(0, 1), c(0, 3), c(2, 3)],
  },
  awl: {
    id: 'awl',
    name: '추행진',
    desc: '기병 돌격 — 기병 속도 +15%·돌격 피해 +50%, 전군 받는 피해 +10%',
    cmd: c(0, 2),
    melee: [c(2, 2), c(2, 1), c(2, 3), c(1, 2), c(1, 1)],
    ranged: [c(1, 3), c(0, 1), c(0, 3), c(1, 1), c(0, 0)],
  },
};

export const FORMATION_ORDER: FormationId[] = ['fish', 'crane', 'circle', 'awl'];

/** 진형 모양대로 무장들을 자동 배치한다. 첫 번째 무장 = 총대장 */
export function autoArrange(generalIds: string[], formation: FormationId): Cell[] {
  const f = FORMATIONS[formation];
  const used = new Set<string>();
  const key = (x: Cell) => `${x.col},${x.row}`;
  const take = (list: Cell[]): Cell | null => {
    for (const x of list) if (!used.has(key(x))) { used.add(key(x)); return x; }
    return null;
  };
  const all: Cell[] = [];
  for (let col = GRID_COLS - 1; col >= 0; col--) for (let row = 0; row < GRID_ROWS; row++) all.push(c(col, row));

  const cells: Cell[] = [];
  cells[0] = f.cmd;
  used.add(key(f.cmd));
  // 추행진은 기병을 앞에 먼저 세운다
  const rest = generalIds.slice(1).map((id, i) => ({ i: i + 1, g: generalById(id) }));
  if (formation === 'awl') rest.sort((a, b) => Number(b.g.troop === 'cavalry') - Number(a.g.troop === 'cavalry') || a.i - b.i);
  for (const { i, g } of rest) {
    const list = TROOPS[g.troop].ranged ? f.ranged : f.melee;
    cells[i] = take(list) ?? take(all)!;
  }
  return cells;
}

/** 진형 보너스 (전투 시작 시 한 번 적용) */
export interface FormationMods {
  /** 이 칸 부대의 공격 배율 */
  atkMul: (cell: Cell, troop: string) => number;
  speedMul: (troop: string) => number;
  rangeMul: number;
  /** 우리 편이 받는 피해 배율 */
  dmgTakenMul: number;
  /** 우리 편이 측면·후방을 때릴 때 피해 배율 */
  flankMul: number;
  /** 기병 돌격 배율에 더하는 값 */
  chargeBonus: number;
}

export function formationMods(id: FormationId): FormationMods {
  const base: FormationMods = {
    atkMul: () => 1,
    speedMul: () => 1,
    rangeMul: 1,
    dmgTakenMul: 1,
    flankMul: 1.25,
    chargeBonus: 0,
  };
  switch (id) {
    case 'fish':
      return { ...base, atkMul: (cl) => (cl.col === 2 && cl.row === 2 ? 1.25 : 1), speedMul: () => 1.05 };
    case 'crane':
      return { ...base, atkMul: (cl) => (cl.row === 0 || cl.row === 4 ? 1.3 : 1), flankMul: 1.6 };
    case 'circle':
      return { ...base, dmgTakenMul: 0.85, rangeMul: 1.1, speedMul: () => 0.9 };
    case 'awl':
      return { ...base, speedMul: (t) => (t === 'cavalry' ? 1.15 : 1), chargeBonus: 0.5, dmgTakenMul: 1.1 };
  }
}
