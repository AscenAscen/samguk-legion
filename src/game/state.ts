// 화면(편성 → 배치 → 전투) 사이에 주고받는 설정. 전투 계산과는 관계없다.

import { type EnemyMode, enemyArmy } from '../sim/armies';
import { MAX_SOLDIERS_PER_SIDE } from '../sim/config';
import { autoArrange } from '../sim/formations';
import type { ArmySpec, BattleOptions, Cell, Command, FormationId } from '../sim/types';
import { type Report, type StageDef, level, save, stageEnemy, stageRules } from './campaign';

export type BattleMode = 'play' | 'spectate' | 'replay';
/** free = 자유 대전, campaign = 캠페인 */
export type GameMode = 'free' | 'campaign';

export const game = {
  mode: 'free' as GameMode,
  /** 캠페인에서 지금 도전하는 스테이지 */
  stage: null as StageDef | null,

  perSide: MAX_SOLDIERS_PER_SIDE,
  /** 고른 무장 id (고른 순서, 첫 번째 = 총대장) */
  picks: [] as string[],
  /** 캠페인 편성과 자유 대전 편성은 따로 기억 */
  campaignPicks: [] as string[],
  freePicks: [] as string[],
  enemyMode: 'rest' as EnemyMode,
  formation: 'fish' as FormationId,
  cells: [] as Cell[],
  seed: 1,
  enemy: null as ArmySpec | null,

  /** 마지막 전투 (리플레이용) */
  last: null as { options: BattleOptions; log: Command[]; hash: string } | null,
  /** 마지막 캠페인 보상 */
  report: null as Report | null,
};

export function newSeed(): number {
  return 1 + Math.floor(Math.random() * 99999);
}

export function myArmy(): ArmySpec {
  if (game.cells.length !== game.picks.length) game.cells = autoArrange(game.picks, game.formation);
  const army: ArmySpec = { generals: [...game.picks], cells: game.cells.map((c) => ({ ...c })), formation: game.formation };
  if (game.mode === 'campaign') {
    army.levels = game.picks.map(level);
    army.soldiers = game.stage?.playerSoldiers ?? MAX_SOLDIERS_PER_SIDE;
  }
  return army;
}

/** 새 적 편성 (씨앗이 바뀔 때마다). 캠페인은 스테이지가 정한 적 */
export function rollEnemy(): ArmySpec {
  game.enemy = game.mode === 'campaign' && game.stage ? stageEnemy(game.stage) : enemyArmy(game.enemyMode, game.seed, game.picks);
  return game.enemy;
}

export function battleOptions(): BattleOptions {
  const opts: BattleOptions = { perSide: game.perSide, seed: game.seed, armies: [myArmy(), game.enemy ?? rollEnemy()] };
  if (game.mode === 'campaign' && game.stage) {
    opts.perSide = MAX_SOLDIERS_PER_SIDE;
    opts.rules = stageRules(game.stage);
  }
  return opts;
}

/** 지금 쓸 수 있는 진형 (캠페인은 배운 것만) */
export function availableFormations(): FormationId[] | null {
  return game.mode === 'campaign' ? save().formations : null;
}
