export type Team = 0 | 1; // 0 = 파랑(플레이어, 왼쪽), 1 = 빨강(적, 오른쪽)

export type TroopId = 'infantry' | 'spear' | 'cavalry' | 'archer' | 'strategist';

export type SkillId =
  | 'qinglong'
  | 'roar'
  | 'dash'
  | 'bagua'
  | 'rally'
  | 'unyielding'
  | 'firearrow'
  | 'rampage'
  | 'virtue';

/** 진형: 어린진 · 학익진 · 방원진 · 추행진 */
export type FormationId = 'fish' | 'crane' | 'circle' | 'awl';

/** 전법: 화계 · 수공 · 낙석 · 매복 · 전군 돌격 · 철벽 */
export type TacticId = 'fire' | 'water' | 'rocks' | 'ambush' | 'charge' | 'wall';

/** 병종 데이터 (src/data/troops.json) */
export interface TroopDef {
  id: TroopId;
  name: string;
  symbol: string;
  hp: number;
  atk: number;
  /** 몸이 닿은 뒤 추가로 닿는 거리. 원거리 병종은 사거리 */
  reach: number;
  speed: number;
  attackTicks: number;
  ranged: boolean;
  projectileSpeed?: number;
  splash?: number;
  chargeMul?: number;
  strongAgainst: TroopId | null;
}

/** 무장 데이터 (src/data/generals.json) */
export interface GeneralDef {
  id: string;
  name: string;
  faction: string;
  troop: TroopId;
  war: number;
  int: number;
  lead: number;
  vit: number;
  skill?: { id: SkillId; name: string; charge: number };
  /** free = 자유 대전에서 고를 수 있음, campaign = 캠페인 적 전용 */
  pool?: 'free' | 'campaign';
}

/** 전법 데이터 (src/data/tactics.json) */
export interface TacticDef {
  id: TacticId;
  name: string;
  key: number;
  cost: number;
  radius: number;
  targeted: boolean;
  desc: string;
}

/** 배치 격자 칸: col 0 = 뒷줄, 1 = 가운데, 2 = 앞줄 / row 0~4 = 위에서 아래 */
export interface Cell {
  col: number;
  row: number;
}

/** 한쪽 군대의 편성과 배치 */
export interface ArmySpec {
  /** 무장 id 목록. 첫 번째가 총대장 */
  generals: string[];
  /** 무장마다 놓인 칸 (generals와 같은 순서) */
  cells: Cell[];
  formation: FormationId;
  /** 무장 레벨 (1~10, 없으면 1). 레벨 1당 체력·공격 +2.5% */
  levels?: number[];
  /** 보스 강화: 무장 체력·공격 배율 (없으면 1) */
  hpBoost?: number[];
  /** 군대 전체 강화: 병사·무장 체력·공격 배율 (캠페인 적 난이도용, 없으면 1) */
  power?: number;
  /** 이 군대의 병사 수 (없으면 BattleOptions.perSide). 어떤 경우에도 상한 150 */
  soldiers?: number;
  /** 시작 사기 (없으면 100) */
  morale?: number;
}

/** 캠페인 스테이지 특수 규칙 */
export interface BattleRules {
  /** 밤: 궁병·책사병 사거리 -30% */
  night?: boolean;
  /** 강가: 수공 위력 2배, 기병 속도 -15% */
  river?: boolean;
  /** 강풍: 화계 위력 2배 */
  wind?: boolean;
  /** 적이 매복 2곳을 깔고 시작 */
  enemyAmbush?: boolean;
  /** 제한 시간(초) */
  timeLimitSec?: number;
  /** 제한 시간이 지나면 이 팀이 진다 (없으면 남은 전력 비교) */
  timeoutLoses?: Team;
  /** 팀별 사기 하락 배율 */
  moraleLossMul?: [number, number];
  /** 팀별로 쓸 수 있는 전법 (없으면 전부) */
  tactics?: [TacticId[] | null, TacticId[] | null];
}

/** 전장 위의 한 명 (병사 또는 무장) */
export interface Unit {
  id: number;
  team: Team;
  squadId: number;
  isGeneral: boolean;
  troop: TroopId;
  slot: number;
  x: number;
  y: number;
  px: number;
  py: number;
  hp: number;
  maxHp: number;
  atk: number;
  reach: number;
  speed: number;
  attackTicks: number;
  ranged: boolean;
  radius: number;
  cooldown: number;
  targetId: number;
  retargetIn: number;
  movedTicks: number;
  fearTicks: number;
  fearX: number;
  fearY: number;
  dmgTakenMul: number;
  dmgTakenUntil: number;
  /** 수공으로 느려짐 */
  slowUntil: number;
  dashTicks: number;
  dashVx: number;
  dashVy: number;
  dashHit: number[];
  alive: boolean;
  fled: boolean;
}

export interface Squad {
  id: number;
  team: Team;
  name: string;
  general: GeneralDef;
  generalUnitId: number;
  troop: TroopId;
  soldierIds: number[];
  initialSoldiers: number;
  aliveSoldiers: number;
  isCommander: boolean;
  /** 배치된 칸 */
  cell: Cell;
  morale: number;
  routed: boolean;
  facingX: number;
  facingY: number;
  energy: number;
  /** 기술 버프(간웅의 호령) */
  atkBuffUntil: number;
  /** 진형 보너스: 이 부대 공격 배율 */
  atkMul: number;
  /** 전군 돌격 */
  chargeUntil: number;
}

export interface Projectile {
  x: number;
  y: number;
  px: number;
  py: number;
  tx: number;
  ty: number;
  targetId: number;
  speed: number;
  dmg: number;
  splash: number;
  team: Team;
  troop: TroopId;
  kind: 'arrow' | 'orb' | 'fire' | 'rock';
  moraleHit: number;
  alive: boolean;
}

/** 일정 시간 바닥에 남는 효과 */
export interface Zone {
  kind: 'shield' | 'fire' | 'trap';
  /** 건 쪽 팀 */
  team: Team;
  x: number;
  y: number;
  r: number;
  until: number;
  /** shield: 아군이 받는 피해 배율 */
  dmgMul: number;
  /** fire: 틱당 피해 */
  dps: number;
}

/** 플레이어 또는 AI의 명령 (지금은 전법 사용만) */
export interface Command {
  tick: number;
  team: Team;
  tactic: TacticId;
  x: number;
  y: number;
}

export interface BattleEvent {
  kind: 'skill' | 'tactic' | 'down' | 'rout';
  tick: number;
  team: Team;
  text: string;
  x: number;
  y: number;
  shape?: 'cone' | 'circle' | 'line' | 'none';
  r?: number;
  ang?: number;
  x2?: number;
  y2?: number;
  /** 전법 종류 (연출 색) */
  tactic?: TacticId;
}

export interface BattleOptions {
  /** 한쪽 병사 수 (무장 제외). MAX_SOLDIERS_PER_SIDE를 넘으면 잘린다 */
  perSide: number;
  seed: number;
  armies: [ArmySpec, ArmySpec];
  rules?: BattleRules;
}

/** 옛 프리셋 (관전·시험용) */
export type ArmyPreset = 'default' | 'random' | 'mirror';

export type Winner = -1 | 0 | 1 | 2;
