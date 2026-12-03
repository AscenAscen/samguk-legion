// 편성 만들기: 적 AI 편성, 관전·시험용 프리셋.

import { FREE_GENERALS, TROOP_ORDER, generalById } from './data';
import { FORMATION_ORDER, autoArrange } from './formations';
import { Rng } from './rng';
import type { ArmyPreset, ArmySpec, FormationId } from './types';

/** rest: 내가 고르지 않은 무장 + 무명 부장 / random: 무작위 (같은 무장이 양쪽에 나올 수 있음) */
export type EnemyMode = 'rest' | 'random';

export const ENEMY_LABELS: Record<EnemyMode, string> = {
  rest: '남은 무장',
  random: '무작위',
};

export const PRESET_LABELS: Record<ArmyPreset, string> = {
  default: '촉 대 위·오·여포',
  random: '무작위',
  mirror: '거울(같은 편성)',
};

const SHU = ['zhugeliang', 'guanyu', 'zhangfei', 'zhaoyun', 'generic:archer'];
const WEI = ['caocao', 'xiahoudun', 'generic:spear', 'lubu', 'zhouyu'];

export function spec(generals: string[], formation: FormationId): ArmySpec {
  return { generals, formation, cells: autoArrange(generals, formation) };
}

/** 무작위 편성: 이름 있는 무장 4명 + 무명 부장 1명, 통솔이 가장 높은 무장이 총대장 */
function randomGenerals(rng: Rng, exclude: string[] = []): string[] {
  const pool = FREE_GENERALS.map((g) => g.id).filter((id) => !exclude.includes(id));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const picks = pool.slice(0, 4);
  const troop = TROOP_ORDER[Math.floor(rng.next() * TROOP_ORDER.length)];
  picks.push(`generic:${troop}`);
  picks.sort((a, b) => generalById(b).lead - generalById(a).lead || a.localeCompare(b));
  return picks;
}

function randomFormation(rng: Rng): FormationId {
  return FORMATION_ORDER[Math.floor(rng.next() * FORMATION_ORDER.length)];
}

/** 내가 고르지 않은 무장들로 적을 꾸린다. 5명이 안 되면 무명 부장으로 채운다 */
function restGenerals(rng: Rng, picks: string[]): string[] {
  const rest = FREE_GENERALS.map((g) => g.id).filter((id) => !picks.includes(id));
  const fill: string[] = ['generic:spear', 'generic:archer', 'generic:infantry', 'generic:cavalry', 'generic:strategist'];
  const out = rest.slice(0, 5);
  let k = Math.floor(rng.next() * fill.length);
  while (out.length < 5) out.push(fill[k++ % fill.length]);
  out.sort((a, b) => generalById(b).lead - generalById(a).lead || a.localeCompare(b));
  return out;
}

/** 적(빨강) 편성. 진형은 무작위로 고른다 */
export function enemyArmy(mode: EnemyMode, seed: number, picks: string[] = []): ArmySpec {
  const rng = new Rng(seed ^ 0x5bd1e995);
  const generals = mode === 'rest' ? restGenerals(rng, picks) : randomGenerals(rng);
  return spec(generals, randomFormation(rng));
}

/** 관전·시험용: 양쪽 다 정해진 편성 */
export function presetArmies(preset: ArmyPreset, seed: number): [ArmySpec, ArmySpec] {
  const rng = new Rng(seed ^ 0x27d4eb2f);
  if (preset === 'default') return [spec(SHU, 'fish'), spec(WEI, 'fish')];
  if (preset === 'mirror') return [spec(SHU, 'fish'), spec(SHU, 'fish')];
  const blue = randomGenerals(rng);
  const red = randomGenerals(rng, blue);
  return [spec(blue, randomFormation(rng)), spec(red, randomFormation(rng))];
}
