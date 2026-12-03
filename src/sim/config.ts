// 전투 시뮬레이션의 기본 숫자들. 밸런스를 바꿀 때는 이 파일과 src/data/*.json 만 고치면 된다.

export const SIM = {
  /** 초당 전투 계산 횟수 (화면 fps와는 별개) */
  TICK_RATE: 20,
  /** 전장 크기 (화면 좌표와 같다. 아래 80px는 버튼 영역) */
  FIELD_W: 1280,
  FIELD_H: 640,
  /** 공간 격자 한 칸의 크기(px) */
  CELL: 24,
  /** 시간 제한: 3분 */
  MAX_TICKS: 20 * 180,
};

export const DT = 1 / SIM.TICK_RATE;

/** 한쪽 병사 수 상한 (무장 제외). 어떤 설정이 들어와도 이 숫자를 넘지 않는다 */
export const MAX_SOLDIERS_PER_SIDE = 150;
/** 부대 하나의 병사 수 상한 */
export const MAX_SOLDIERS_PER_SQUAD = 30;

export const SOLDIER_RADIUS = 4;
export const GENERAL_RADIUS = 7;

/** 상성: 유리 1.5배, 불리 0.7배 */
export const COUNTER_STRONG = 1.5;
export const COUNTER_WEAK = 0.7;

/** 측면·후방에서 맞으면 피해 1.25배 */
export const FLANK_DAMAGE_MUL = 1.25;

/** 일반 공격 피해 전체 배율 (전투 길이 조절용. 낮출수록 전투가 길어진다) */
export const DAMAGE_SCALE = 0.55;
/** 무장은 호위병 덕분에 일반 공격 피해를 이 비율만 받는다 (기술 피해는 그대로) */
export const GENERAL_GUARD = 0.35;
/** 총대장은 자기 병사가 남아 있는 동안 적에게서 이만큼 떨어져 지휘한다(px) */
export const COMMANDER_HOLD = 160;

export const FORMATION = {
  /** 부대 대형 한 줄의 병사 수 */
  COLS: 6,
  /** 병사 사이 간격(px) */
  GAP: 10,
  /** 무장 앞쪽으로 대형이 시작되는 거리(px) */
  FRONT: 16,
  /** 근접 병사가 대형을 풀고 싸우러 가는 거리(px) */
  ENGAGE: 60,
};

export const MORALE = {
  START: 100,
  /** 병사가 전멸하면 사기가 이만큼 떨어진다 (병사 1명당 = 이 값 / 처음 병사 수) */
  SOLDIER_LOSS_TOTAL: 70,
  /** 무장 체력이 0이 되면 이만큼 떨어진다 (맞은 비율만큼 나눠서) */
  GENERAL_HIT_TOTAL: 25,
  /** 측면·후방 피격 1회당 추가 하락 */
  FLANK_HIT: 0.4,
  /** 무장 격파 시 주변 아군 부대 하락 */
  SPREAD_GENERAL_DOWN: 20,
  /** 아군 부대 붕괴 시 주변 아군 부대 하락 */
  SPREAD_ROUT: 10,
  /** 전파 범위(px) */
  SPREAD_RADIUS: 220,
  /** 전파만으로는 이 값 아래로 떨어지지 않는다 (연쇄 붕괴 방지) */
  SPREAD_FLOOR: 15,
  /** 총대장 부대는 사기 하락을 이 비율만 받는다 */
  COMMANDER_LOSS_MUL: 0.6,
};
