// 캠페인: 스테이지 데이터, 진행 저장, 보상·경험치·레벨.
// 저장은 브라우저 저장소(localStorage)에 자동으로 한다. 기기를 옮길 때는 "저장 코드"로 내보내고 불러온다.

import campaignJson from '../data/campaign.json';
import { TROOP_ORDER, generalById } from '../sim/data';
import { autoArrange } from '../sim/formations';
import type { ArmySpec, BattleRules, FormationId, TacticId } from '../sim/types';

export interface StoryLine {
  /** 무장 id 또는 'narrator' */
  who: string;
  text: string;
}

export interface Story {
  bg: 'peach' | 'camp' | 'night' | 'gate';
  lines: StoryLine[];
}

export interface StageDef {
  id: string;
  name: string;
  place: string;
  /** 지도 위치 (가로 화면 기준 0~1) */
  map: [number, number];
  desc: string;
  enemy: {
    generals: string[];
    formation: FormationId;
    levels: number[];
    hpBoost?: number[];
    soldiers: number;
    morale?: number;
    /** 적 군대 전체 강화 배율 (난이도) */
    power?: number;
  };
  playerSoldiers?: number;
  /** 꼭 출전해야 하는 무장 */
  requires?: string[];
  rules: BattleRules;
  ruleText: string;
  rewards: { exp: number; tactics?: TacticId[]; formations?: FormationId[]; generals?: string[] };
  capture?: { general: string; text: string };
  pre: Story;
  post: Story;
  capturePost?: Story;
}

interface CampaignData {
  start: { generals: string[]; tactics: TacticId[]; formations: FormationId[] };
  chapters: { id: string; name: string; stages: StageDef[] }[];
}

export const CAMPAIGN = campaignJson as unknown as CampaignData;
export const CHAPTER = CAMPAIGN.chapters[0];
export const STAGES: StageDef[] = CHAPTER.stages;
export const GENERIC_IDS = TROOP_ORDER.map((t) => `generic:${t}`);
export const MAX_LEVEL = 10;

export interface SaveData {
  v: 1;
  /** 깬 스테이지 */
  cleared: string[];
  /** 무장별 레벨·경험치 (무명 부장 포함) */
  roster: Record<string, { lvl: number; exp: number }>;
  /** 합류한 이름 있는 무장 */
  generals: string[];
  tactics: TacticId[];
  formations: FormationId[];
  /** 본 이야기 (스테이지id:pre / :post) */
  seen: string[];
}

const KEY = 'samguk-legion-save-v1';

function fresh(): SaveData {
  const s = CAMPAIGN.start;
  return {
    v: 1,
    cleared: [],
    roster: {},
    generals: [...s.generals],
    tactics: [...s.tactics],
    formations: [...s.formations],
    seen: [],
  };
}

function valid(d: unknown): d is SaveData {
  const x = d as SaveData;
  return !!x && x.v === 1 && Array.isArray(x.cleared) && Array.isArray(x.generals) && Array.isArray(x.tactics) && Array.isArray(x.formations) && typeof x.roster === 'object';
}

let data: SaveData = load();

function load(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (valid(d)) return { ...fresh(), ...d };
    }
  } catch {
    /* 저장소를 못 쓰는 환경: 메모리에만 */
  }
  return fresh();
}

export function save(): SaveData {
  return data;
}

/** 자동 저장 */
export function persist(): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function resetSave(): void {
  data = fresh();
  persist();
}

/** 다른 기기로 옮길 저장 코드 */
export function exportCode(): string {
  const json = JSON.stringify(data);
  return 'SGL1-' + btoa(unescape(encodeURIComponent(json)));
}

export function importCode(code: string): boolean {
  try {
    const body = code.trim().replace(/^SGL1-/, '');
    const d = JSON.parse(decodeURIComponent(escape(atob(body))));
    if (!valid(d)) return false;
    data = { ...fresh(), ...d };
    persist();
    return true;
  } catch {
    return false;
  }
}

// ───────────────────────── 진행 ─────────────────────────

export function stageById(id: string): StageDef {
  const s = STAGES.find((x) => x.id === id);
  if (!s) throw new Error(`스테이지 없음: ${id}`);
  return s;
}

export function isCleared(id: string): boolean {
  return data.cleared.includes(id);
}

/** 첫 스테이지, 또는 바로 앞 스테이지를 깼으면 열린다 */
export function isOpen(id: string): boolean {
  const i = STAGES.findIndex((s) => s.id === id);
  return i === 0 || (i > 0 && isCleared(STAGES[i - 1].id));
}

/** 다음에 할 스테이지 (모두 깼으면 마지막) */
export function nextStage(): StageDef {
  return STAGES.find((s) => !isCleared(s.id)) ?? STAGES[STAGES.length - 1];
}

export function markSeen(key: string): void {
  if (!data.seen.includes(key)) data.seen.push(key);
  persist();
}

export function hasSeen(key: string): boolean {
  return data.seen.includes(key);
}

/** 출전할 수 있는 무장: 합류한 무장 + 무명 부장 5종 */
export function roster(): string[] {
  return [...data.generals, ...GENERIC_IDS];
}

export function level(id: string): number {
  return data.roster[id]?.lvl ?? 1;
}

export function exp(id: string): number {
  return data.roster[id]?.exp ?? 0;
}

/** 다음 레벨까지 필요한 경험치 */
export function expToNext(lvl: number): number {
  return 100 * lvl;
}

// ───────────────────────── 전투 준비 ─────────────────────────

export function stageEnemy(stage: StageDef): ArmySpec {
  const e = stage.enemy;
  return {
    generals: [...e.generals],
    cells: autoArrange(e.generals, e.formation),
    formation: e.formation,
    levels: [...e.levels],
    hpBoost: e.hpBoost ? [...e.hpBoost] : undefined,
    soldiers: e.soldiers,
    morale: e.morale,
    power: e.power,
  };
}

export function stageRules(stage: StageDef): BattleRules {
  return { ...stage.rules, tactics: [[...data.tactics], null] };
}

// ───────────────────────── 보상 ─────────────────────────

export interface LevelUp {
  id: string;
  name: string;
  gain: number;
  from: number;
  to: number;
}

export interface Report {
  win: boolean;
  firstClear: boolean;
  exp: LevelUp[];
  tactics: TacticId[];
  formations: FormationId[];
  generals: string[];
  captured: boolean;
}

function giveExp(id: string, amount: number): LevelUp {
  const r = data.roster[id] ?? { lvl: 1, exp: 0 };
  const from = r.lvl;
  r.exp += amount;
  while (r.lvl < MAX_LEVEL && r.exp >= expToNext(r.lvl)) {
    r.exp -= expToNext(r.lvl);
    r.lvl++;
  }
  if (r.lvl >= MAX_LEVEL) r.exp = 0;
  data.roster[id] = r;
  return { id, name: generalById(id).name, gain: amount, from, to: r.lvl };
}

/**
 * 전투 결과 반영. 승리하면 경험치 전부 + 처음 깼을 때만 병법서·진형·무장 보상.
 * 패배해도 경험치 30%는 준다 (다시 도전할 힘).
 */
export function applyResult(stage: StageDef, deployed: string[], win: boolean, captured: boolean): Report {
  const firstClear = win && !isCleared(stage.id);
  const amount = Math.round(stage.rewards.exp * (win ? 1 : 0.3));
  const report: Report = { win, firstClear, exp: deployed.map((id) => giveExp(id, amount)), tactics: [], formations: [], generals: [], captured: false };
  if (firstClear) {
    data.cleared.push(stage.id);
    for (const t of stage.rewards.tactics ?? []) if (!data.tactics.includes(t)) { data.tactics.push(t); report.tactics.push(t); }
    for (const f of stage.rewards.formations ?? []) if (!data.formations.includes(f)) { data.formations.push(f); report.formations.push(f); }
    for (const g of stage.rewards.generals ?? []) if (!data.generals.includes(g)) { data.generals.push(g); report.generals.push(g); }
  }
  if (win && captured && stage.capture && !data.generals.includes(stage.capture.general)) {
    data.generals.push(stage.capture.general);
    report.generals.push(stage.capture.general);
    report.captured = true;
  }
  persist();
  return report;
}
