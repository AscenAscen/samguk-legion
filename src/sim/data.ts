// JSON 데이터를 읽어 와서 id로 찾기 쉽게 정리한다.

import generalsJson from '../data/generals.json';
import tacticsJson from '../data/tactics.json';
import troopsJson from '../data/troops.json';
import type { GeneralDef, TacticDef, TacticId, TroopDef, TroopId } from './types';

export const TROOPS: Record<TroopId, TroopDef> = Object.fromEntries(
  (troopsJson as TroopDef[]).map((t) => [t.id, t]),
) as Record<TroopId, TroopDef>;

export const TROOP_ORDER: TroopId[] = ['infantry', 'spear', 'cavalry', 'archer', 'strategist'];

export const GENERALS: GeneralDef[] = generalsJson as GeneralDef[];
/** 자유 대전에서 고를 수 있는 무장 */
export const FREE_GENERALS: GeneralDef[] = GENERALS.filter((g) => g.pool !== 'campaign');

const GENERIC_NAMES: Record<TroopId, string> = {
  infantry: '보병장',
  spear: '창병장',
  cavalry: '기병장',
  archer: '궁병장',
  strategist: '책사장',
};

/** 'guanyu' 같은 이름 있는 무장, 또는 'generic:archer' 같은 무명 부장 */
export function generalById(id: string): GeneralDef {
  if (id.startsWith('generic:')) {
    const troop = id.slice(8) as TroopId;
    return {
      id,
      name: GENERIC_NAMES[troop],
      faction: '무명',
      troop,
      war: 60,
      int: 50,
      lead: 60,
      vit: 60,
    };
  }
  const g = GENERALS.find((x) => x.id === id);
  if (!g) throw new Error(`무장 데이터 없음: ${id}`);
  return g;
}

/** 상성 배율: 공격하는 병종 → 맞는 병종 */
export function counterMul(attacker: TroopId, victim: TroopId, strong: number, weak: number): number {
  if (TROOPS[attacker].strongAgainst === victim) return strong;
  if (TROOPS[victim].strongAgainst === attacker) return weak;
  return 1;
}

export const TACTICS: TacticDef[] = tacticsJson as TacticDef[];
export const TACTIC_BY_ID: Record<TacticId, TacticDef> = Object.fromEntries(
  TACTICS.map((t) => [t.id, t]),
) as Record<TacticId, TacticDef>;
