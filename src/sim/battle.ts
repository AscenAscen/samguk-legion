// 전투 시뮬레이션 본체. 화면(Phaser) 코드가 하나도 없다.
// 화면은 이 클래스의 units / squads / projectiles / zones를 "읽기만" 한다.
//
// 1틱(1/20초)의 순서
//   1) 무장 기력 충전 → 가득 차면 기술 자동 발동
//   2) 유닛 행동: 도주 / 공포 / 돌진 / 목표 찾기 → 이동 또는 공격
//   3) 화살·술법 날아가서 맞히기
//   4) 사망 처리 → 사기 하락 → 무장 격파·부대 붕괴 → 주변 전파
//   5) 겹침 풀기
//   6) 승패 판정

import {
  COMMANDER_HOLD,
  COUNTER_STRONG,
  COUNTER_WEAK,
  DAMAGE_SCALE,
  DT,
  FLANK_DAMAGE_MUL,
  FORMATION,
  GENERAL_GUARD,
  GENERAL_RADIUS,
  MAX_SOLDIERS_PER_SIDE,
  MAX_SOLDIERS_PER_SQUAD,
  MORALE,
  SIM,
  SOLDIER_RADIUS,
} from './config';
import { TACTIC_BY_ID, TROOPS, counterMul, generalById } from './data';
import { type FormationMods, cellToXY, formationMods } from './formations';
import { SpatialGrid } from './grid';
import { Rng } from './rng';
import { trySkill } from './skills';
import { applyTactic } from './tactics';
import type {
  BattleEvent,
  BattleOptions,
  BattleRules,
  Cell,
  Command,
  GeneralDef,
  Projectile,
  Squad,
  TacticId,
  Team,
  TroopId,
  Unit,
  Winner,
  Zone,
} from './types';

export class Battle {
  readonly units: Unit[] = [];
  readonly squads: Squad[] = [];
  projectiles: Projectile[] = [];
  zones: Zone[] = [];
  /** 화면이 아직 가져가지 않은 사건 */
  private pending: BattleEvent[] = [];
  /** 무장 격파·부대 붕괴 기록 (결과 화면용) */
  readonly history: BattleEvent[] = [];

  tick = 0;
  winner: Winner = -1;
  winReason = '';
  lastStepMs = 0;
  /** 실제 적용된 한쪽 병사 수 (상한 적용 후) */
  readonly perSide: number;

  readonly rng: Rng;
  readonly grid = new SpatialGrid(SIM.FIELD_W, SIM.FIELD_H, SIM.CELL);
  private readonly commanderDown: [boolean, boolean] = [false, false];

  /** 군략 에너지 (전법에 쓴다). 최대 ENERGY_MAX */
  readonly energy: [number, number] = [30, 30];
  static readonly ENERGY_MAX = 100;
  private readonly energyRegen: [number, number] = [0, 0];
  /** 진형 보너스 */
  readonly mods: [FormationMods, FormationMods];
  /** 실제로 실행된 명령 기록 (리플레이용) */
  readonly commandLog: Command[] = [];
  private queued: Command[] = [];
  private readonly order: number[] = [];
  private readonly squadOrder: number[] = [];
  private readonly tmp: number[] = [];

  constructor(readonly options: BattleOptions) {
    this.rng = new Rng(options.seed);
    // 병사 수 상한: 어떤 값이 들어와도 한쪽 150명을 넘지 않는다
    this.perSide = Math.max(10, Math.min(MAX_SOLDIERS_PER_SIDE, Math.floor(options.perSide)));

    this.rules = options.rules ?? {};
    this.mods = [formationMods(options.armies[0].formation), formationMods(options.armies[1].formation)];
    for (const team of [0, 1] as Team[]) {
      const army = options.armies[team];
      const defs = army.generals.map(generalById);
      // 군대별 병사 수도 상한(150)을 넘지 못한다
      const count = Math.max(10, Math.min(MAX_SOLDIERS_PER_SIDE, Math.floor(army.soldiers ?? this.perSide)));
      const perSquad = Math.min(MAX_SOLDIERS_PER_SQUAD, Math.floor(count / defs.length));
      defs.forEach((g, i) =>
        this.createSquad(team, g, i === 0, perSquad, army.cells[i], {
          level: army.levels?.[i] ?? 1,
          boost: army.hpBoost?.[i] ?? 1,
          power: army.power ?? 1,
          morale: army.morale ?? MORALE.START,
        }),
      );
      // 군략 회복: 초당 2.5 + 총대장 지력에 비례해 최대 +1
      this.energyRegen[team] = (2.5 + defs[0].int / 100) / SIM.TICK_RATE;
    }

    // 계산 순서를 파랑·빨강 번갈아 섞는다 (한쪽만 먼저 계산하면 그쪽이 유리해진다)
    const interleave = (ids: number[], teamOf: (id: number) => Team, out: number[]) => {
      const a = ids.filter((id) => teamOf(id) === 0);
      const b = ids.filter((id) => teamOf(id) === 1);
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        if (i < a.length) out.push(a[i]);
        if (i < b.length) out.push(b[i]);
      }
    };
    interleave(this.units.map((u) => u.id), (id) => this.units[id].team, this.order);
    interleave(this.squads.map((s) => s.id), (id) => this.squads[id].team, this.squadOrder);

    // 특수 규칙: 적 매복 2곳 (아군 앞쪽 길목)
    if (this.rules.enemyAmbush) {
      for (const y of [210, 430]) {
        this.zones.push({ kind: 'trap', team: 1, x: 560, y, r: 80, until: SIM.MAX_TICKS, dmgMul: 1, dps: 0 });
      }
    }
  }

  /** 스테이지 특수 규칙 */
  readonly rules: BattleRules;

  /** 이 팀이 이 전법을 쓸 수 있나 (캠페인에서 아직 못 배운 전법은 못 쓴다) */
  allowed(team: Team, tactic: TacticId): boolean {
    const list = this.rules.tactics?.[team];
    return !list || list.includes(tactic);
  }

  /** 제한 시간(틱) */
  get timeLimitTicks(): number {
    return this.rules.timeLimitSec ? this.rules.timeLimitSec * SIM.TICK_RATE : SIM.MAX_TICKS;
  }

  // ───────────────────────── 준비 ─────────────────────────

  private createSquad(
    team: Team,
    g: GeneralDef,
    isCommander: boolean,
    count: number,
    cell: Cell,
    extra: { level: number; boost: number; morale: number; power: number },
  ) {
    const troop = TROOPS[g.troop];
    const mods = this.mods[team];
    const { x, y } = cellToXY(team, cell);
    let speedMul = mods.speedMul(g.troop);
    if (this.rules.river && g.troop === 'cavalry') speedMul *= 0.85; // 강가: 기병이 느리다
    const nightMul = this.rules.night ? 0.7 : 1; // 밤: 멀리 못 본다
    const reach = troop.ranged ? troop.reach * mods.rangeMul * nightMul : troop.reach;
    // 레벨 1당 +2.5% (레벨 10 = +22.5%)
    const lvl = Math.max(1, Math.min(10, extra.level));
    const levelMul = (1 + 0.025 * (lvl - 1)) * extra.power;
    const facing = team === 0 ? 1 : -1;
    const sq: Squad = {
      id: this.squads.length,
      team,
      name: g.name,
      general: g,
      generalUnitId: -1,
      troop: g.troop,
      soldierIds: [],
      initialSoldiers: count,
      aliveSoldiers: count,
      isCommander,
      cell,
      morale: extra.morale,
      routed: false,
      facingX: facing,
      facingY: 0,
      energy: 0,
      atkBuffUntil: 0,
      atkMul: mods.atkMul(cell, g.troop),
      chargeUntil: 0,
    };
    this.squads.push(sq);

    // 무장
    const gHp = (800 + g.vit * 6) * levelMul * extra.boost;
    const general = this.newUnit(team, sq.id, true, g.troop, -1, x, y, {
      hp: gHp,
      atk: (10 + g.war * 0.25) * levelMul * Math.sqrt(extra.boost),
      reach: troop.ranged ? reach : 4,
      speed: troop.speed * speedMul,
      attackTicks: troop.ranged ? troop.attackTicks : 20,
      ranged: troop.ranged,
      radius: GENERAL_RADIUS,
    });
    sq.generalUnitId = general.id;

    // 병사: 통솔이 높을수록 체력·공격력이 조금 오른다 (통솔 95 → +18%)
    const leadMul = 1 + (g.lead - 50) / 250;
    for (let i = 0; i < count; i++) {
      const p = this.slotPos(sq, i);
      const u = this.newUnit(team, sq.id, false, g.troop, i, p.x, p.y, {
        hp: troop.hp * leadMul * levelMul * this.rng.range(0.92, 1.08),
        atk: troop.atk * leadMul * levelMul,
        reach,
        speed: troop.speed * speedMul * this.rng.range(0.95, 1.05),
        attackTicks: troop.attackTicks,
        ranged: troop.ranged,
        radius: SOLDIER_RADIUS,
      });
      sq.soldierIds.push(u.id);
    }
  }

  private newUnit(
    team: Team,
    squadId: number,
    isGeneral: boolean,
    troop: TroopId,
    slot: number,
    x: number,
    y: number,
    s: { hp: number; atk: number; reach: number; speed: number; attackTicks: number; ranged: boolean; radius: number },
  ): Unit {
    const u: Unit = {
      id: this.units.length,
      team,
      squadId,
      isGeneral,
      troop,
      slot,
      x, y, px: x, py: y,
      hp: s.hp,
      maxHp: s.hp,
      atk: s.atk,
      reach: s.reach,
      speed: s.speed,
      attackTicks: s.attackTicks,
      ranged: s.ranged,
      radius: s.radius,
      cooldown: Math.floor(this.rng.range(0, s.attackTicks)),
      targetId: -1,
      retargetIn: this.units.length % 10,
      movedTicks: 0,
      fearTicks: 0,
      fearX: 0,
      fearY: 0,
      dmgTakenMul: 1,
      dmgTakenUntil: 0,
      slowUntil: 0,
      dashTicks: 0,
      dashVx: 0,
      dashVy: 0,
      dashHit: [],
      alive: true,
      fled: false,
    };
    this.units.push(u);
    return u;
  }

  /** 대형에서 slot번 병사가 서야 할 자리 (무장 앞쪽, 진행 방향 기준) */
  slotPos(sq: Squad, slot: number): { x: number; y: number } {
    const g = this.units[sq.generalUnitId];
    const r = Math.floor(slot / FORMATION.COLS);
    const c = slot % FORMATION.COLS;
    const fwd = FORMATION.FRONT + r * FORMATION.GAP;
    const lat = (c - (FORMATION.COLS - 1) / 2) * FORMATION.GAP;
    return {
      x: g.x + sq.facingX * fwd - sq.facingY * lat,
      y: g.y + sq.facingY * fwd + sq.facingX * lat,
    };
  }

  // ───────────────────────── 1틱 진행 ─────────────────────────

  step(): void {
    if (this.winner !== -1) return;
    const t0 = performance.now();
    this.tick++;

    // 0) 군략 회복 → 이번 틱 명령(전법) 실행
    for (const t of [0, 1] as Team[]) this.energy[t] = Math.min(Battle.ENERGY_MAX, this.energy[t] + this.energyRegen[t]);
    if (this.queued.length) {
      const now = this.queued.filter((c) => c.tick === this.tick);
      this.queued = this.queued.filter((c) => c.tick > this.tick);
      for (const c of now) if (applyTactic(this, c)) this.commandLog.push(c);
    }

    this.grid.rebuild(this.units);
    for (const u of this.units) {
      if (!u.alive) continue;
      u.px = u.x;
      u.py = u.y;
    }

    // 1) 기력 충전 → 기술
    for (const id of this.squadOrder) {
      const sq = this.squads[id];
      const g = this.units[sq.generalUnitId];
      const skill = sq.general.skill;
      if (!skill || !g.alive || sq.routed || g.dashTicks > 0) continue;
      sq.energy = Math.min(skill.charge, sq.energy + 1);
      if (sq.energy >= skill.charge && trySkill(this, sq, g)) sq.energy = 0;
    }

    // 2) 유닛 행동
    for (const id of this.order) this.act(this.units[id]);

    // 3) 화살·술법·바위, 바닥 효과(화계·매복)
    this.updateProjectiles();
    this.updateZones();

    // 4) 사망 → 사기 → 붕괴
    this.resolveDeaths();

    // 5) 겹침 풀기 (두 번 반복하면 덜 뭉친다)
    this.grid.rebuild(this.units);
    this.separate();
    this.separate();

    this.zones = this.zones.filter((z) => z.until > this.tick);

    // 6) 승패
    this.checkVictory();

    this.lastStepMs = performance.now() - t0;
  }

  private act(u: Unit): void {
    if (!u.alive) return;
    const sq = this.squads[u.squadId];

    // 도주: 자기 진영 끝으로 달아나고, 끝에 닿으면 전장에서 빠진다
    if (sq.routed) {
      u.x += (u.team === 0 ? -1 : 1) * this.speedOf(u, sq) * 1.15 * DT;
      if (u.x <= u.radius + 2 || u.x >= SIM.FIELD_W - u.radius - 2) {
        u.alive = false;
        u.fled = true;
        if (!u.isGeneral) sq.aliveSoldiers--;
      }
      return;
    }

    // 공포: 기준점에서 멀어지는 쪽으로 달아난다
    if (u.fearTicks > 0) {
      u.fearTicks--;
      const dx = u.x - u.fearX, dy = u.y - u.fearY;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      u.x += (dx / d) * this.speedOf(u, sq) * DT;
      u.y += (dy / d) * this.speedOf(u, sq) * DT;
      return;
    }

    // 돌진 (조운 단기돌파)
    if (u.dashTicks > 0) {
      this.dashStep(u, sq);
      return;
    }

    if (u.cooldown > 0) u.cooldown--;

    let target = u.targetId >= 0 ? this.units[u.targetId] : undefined;
    if (!target || target.hp <= 0 || !target.alive || u.retargetIn <= 0) {
      // 무장은 위아래로 멀리 있는 적을 덜 노린다 → 부대가 자기 정면의 적과 맞붙어 전선이 유지된다
      u.targetId = this.grid.nearestEnemy(u, this.units, u.isGeneral ? 2.5 : 1);
      target = u.targetId >= 0 ? this.units[u.targetId] : undefined;
      u.retargetIn = 10 + (u.id % 5);
    }
    u.retargetIn--;
    if (!target) return;

    const dx = target.x - u.x;
    const dy = target.y - u.y;
    const dist = Math.sqrt(dx * dx + dy * dy) || 0.0001;
    const reachDist = u.radius + target.radius + u.reach;

    if (u.isGeneral) {
      // 무장이 노리는 쪽이 부대의 진행 방향이 된다 (천천히 돌아선다)
      const fx = sq.facingX * 0.85 + (dx / dist) * 0.15;
      const fy = sq.facingY * 0.85 + (dy / dist) * 0.15;
      const fl = Math.sqrt(fx * fx + fy * fy) || 1;
      sq.facingX = fx / fl;
      sq.facingY = fy / fl;
    }

    if (dist <= reachDist + 1) {
      if (u.cooldown <= 0) this.attack(u, target, sq);
      return;
    }

    if (u.isGeneral) {
      // 근접 무장은 병사가 남아 있으면 병사들 뒤(50px)에서 기다린다
      let hold = !u.ranged && sq.aliveSoldiers > 0 ? 50 : 0;
      // 총대장은 병사가 남아 있으면 뒤에서 지휘한다
      if (sq.isCommander && sq.aliveSoldiers > 0) hold = COMMANDER_HOLD;
      this.moveToward(u, sq, target.x, target.y, Math.max(reachDist - 1, hold));
      return;
    }

    const engage = u.ranged ? reachDist + 40 : FORMATION.ENGAGE;
    if (dist <= engage) {
      this.moveToward(u, sq, target.x, target.y, reachDist - 1);
    } else {
      // 적이 멀면 대형 자리로 간다
      const p = this.slotPos(sq, u.slot);
      if (!this.moveToward(u, sq, p.x, p.y, 1)) u.movedTicks = 0;
    }
  }

  /** 지금 이동 속도: 수공 감속 ×0.5, 전군 돌격 ×1.3 */
  private speedOf(u: Unit, sq: Squad): number {
    let s = u.speed;
    if (u.slowUntil > this.tick) s *= 0.5;
    if (sq.chargeUntil > this.tick) s *= 1.3;
    return s;
  }

  private moveToward(u: Unit, sq: Squad, tx: number, ty: number, stop: number): boolean {
    const dx = tx - u.x, dy = ty - u.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d <= stop) return false;
    const m = Math.min(this.speedOf(u, sq) * DT, d - stop);
    u.x += (dx / d) * m;
    u.y += (dy / d) * m;
    u.movedTicks++;
    return true;
  }

  /** 공격력 계산: 기본 × 흔들림 × 버프 × 돌격 */
  private attack(u: Unit, t: Unit, sq: Squad): void {
    let power = u.atk * DAMAGE_SCALE * this.rng.range(0.85, 1.15);
    power *= sq.atkMul; // 진형 보너스
    if (sq.atkBuffUntil > this.tick) power *= 1.25;
    if (sq.chargeUntil > this.tick) power *= 1.2;
    // 하후돈 불굴(패시브): 체력이 낮을수록 강해진다
    if (u.isGeneral && sq.general.skill?.id === 'unyielding') power *= 1 + (1 - u.hp / u.maxHp) * 0.8;
    const chargeMul = TROOPS[u.troop].chargeMul;
    if (chargeMul && u.movedTicks >= 10) power *= chargeMul + this.mods[u.team].chargeBonus;
    u.movedTicks = 0;

    if (u.ranged) {
      const troop = TROOPS[u.troop];
      this.projectiles.push({
        x: u.x, y: u.y, px: u.x, py: u.y,
        tx: t.x, ty: t.y,
        targetId: t.id,
        speed: troop.projectileSpeed ?? 300,
        dmg: power,
        splash: troop.splash ?? 0,
        team: u.team,
        troop: u.troop,
        kind: troop.splash ? 'orb' : 'arrow',
        moraleHit: 0,
        alive: true,
      });
    } else {
      this.applyDamage(t, power, u.troop, u.x, u.y, true, this.mods[u.team].flankMul);
    }
    u.cooldown = u.attackTicks + Math.floor(this.rng.range(0, 4));
  }

  private dashStep(u: Unit, sq: Squad): void {
    u.x = Math.min(SIM.FIELD_W - u.radius, Math.max(u.radius, u.x + u.dashVx));
    u.y = Math.min(SIM.FIELD_H - u.radius, Math.max(u.radius, u.y + u.dashVy));
    u.dashTicks--;
    const dmg = 55 * (sq.general.war / 100);
    for (const id of this.enemiesNear(u.team, u.x, u.y, 18)) {
      if (u.dashHit.includes(id)) continue;
      u.dashHit.push(id);
      const v = this.units[id];
      this.applyDamage(v, dmg, null, u.x, u.y, false);
      this.moraleLoss(this.squads[v.squadId], 1);
    }
  }

  // ───────────────────────── 피해와 사기 ─────────────────────────

  /**
   * 피해를 준다. attackerTroop가 있으면 상성 적용(일반 공격), 없으면 기술 피해.
   * melee이면 측면·후방 판정을 한다.
   */
  applyDamage(
    v: Unit,
    amount: number,
    attackerTroop: TroopId | null,
    ax: number,
    ay: number,
    melee: boolean,
    flankMul = FLANK_DAMAGE_MUL,
  ): number {
    if (!v.alive || v.hp <= 0 || v.dashTicks > 0) return 0;
    const vs = this.squads[v.squadId];
    let mul = 1;
    if (attackerTroop) {
      mul *= counterMul(attackerTroop, v.troop, COUNTER_STRONG, COUNTER_WEAK);
      if (v.isGeneral) mul *= GENERAL_GUARD; // 무장은 호위병이 막아 준다
    }

    if (melee && !vs.routed) {
      const dx = ax - v.x, dy = ay - v.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      // 공격자가 부대 진행 방향의 뒤쪽(90도 넘게)에 있으면 측면·후방 공격
      if (d > 0 && (dx * vs.facingX + dy * vs.facingY) / d < 0) {
        mul *= flankMul;
        this.moraleLoss(vs, MORALE.FLANK_HIT);
      }
    }

    let zoneMul = 1;
    for (const z of this.zones) {
      if (z.kind !== 'shield' || z.team !== v.team) continue;
      const dx = v.x - z.x, dy = v.y - z.y;
      if (dx * dx + dy * dy <= z.r * z.r) zoneMul = Math.min(zoneMul, z.dmgMul);
    }
    mul *= zoneMul;
    mul *= this.mods[v.team].dmgTakenMul; // 진형 보너스
    if (v.dmgTakenUntil > this.tick) mul *= v.dmgTakenMul;

    const dmg = amount * mul;
    v.hp -= dmg;
    if (v.isGeneral) this.moraleLoss(vs, (MORALE.GENERAL_HIT_TOTAL * dmg) / v.maxHp);
    return dmg;
  }

  moraleLoss(sq: Squad, amount: number): void {
    if (sq.routed) return;
    const mul = (sq.isCommander ? MORALE.COMMANDER_LOSS_MUL : 1) * (this.rules.moraleLossMul?.[sq.team] ?? 1);
    sq.morale = Math.max(0, sq.morale - amount * mul);
  }

  /** 주변 아군 부대로 사기 하락이 번진다. 전파만으로는 SPREAD_FLOOR 아래로 안 떨어진다 */
  private spread(team: Team, x: number, y: number, amount: number, exceptId: number): void {
    const r2 = MORALE.SPREAD_RADIUS * MORALE.SPREAD_RADIUS;
    for (const id of this.squadOrder) {
      const sq = this.squads[id];
      if (sq.team !== team || sq.routed || sq.id === exceptId) continue;
      const c = this.squadCenter(sq);
      if (!c) continue;
      const dx = c.x - x, dy = c.y - y;
      if (dx * dx + dy * dy > r2) continue;
      const loss = amount * (sq.isCommander ? MORALE.COMMANDER_LOSS_MUL : 1);
      sq.morale = Math.max(Math.min(sq.morale, MORALE.SPREAD_FLOOR), sq.morale - loss);
    }
  }

  squadCenter(sq: Squad): { x: number; y: number } | null {
    const g = this.units[sq.generalUnitId];
    if (g.alive) return { x: g.x, y: g.y };
    let n = 0, x = 0, y = 0;
    for (const id of sq.soldierIds) {
      const u = this.units[id];
      if (!u.alive) continue;
      n++; x += u.x; y += u.y;
    }
    return n ? { x: x / n, y: y / n } : null;
  }

  private rout(sq: Squad): void {
    if (sq.routed) return;
    sq.routed = true;
    sq.morale = 0;
    const c = this.squadCenter(sq) ?? { x: 0, y: 0 };
    this.emit({ kind: 'rout', tick: this.tick, team: sq.team, text: `${sq.name} 부대 붕괴`, x: c.x, y: c.y });
  }

  private resolveDeaths(): void {
    for (const u of this.units) {
      if (!u.alive || u.hp > 0) continue;
      u.alive = false;
      const sq = this.squads[u.squadId];
      if (u.isGeneral) {
        const cmd = sq.isCommander ? '총대장 ' : '';
        this.emit({ kind: 'down', tick: this.tick, team: u.team, text: `${cmd}${sq.name} 격파!`, x: u.x, y: u.y });
        if (sq.isCommander) this.commanderDown[u.team] = true;
        if (!sq.routed) {
          this.spread(u.team, u.x, u.y, MORALE.SPREAD_GENERAL_DOWN, sq.id);
          this.rout(sq);
        }
      } else {
        sq.aliveSoldiers--;
        this.moraleLoss(sq, MORALE.SOLDIER_LOSS_TOTAL / sq.initialSoldiers);
      }
    }
    for (const id of this.squadOrder) {
      const sq = this.squads[id];
      if (sq.routed || sq.morale > 0) continue;
      const c = this.squadCenter(sq);
      this.rout(sq);
      if (c) this.spread(sq.team, c.x, c.y, MORALE.SPREAD_ROUT, sq.id);
    }
  }

  // ───────────────────────── 화살·술법 ─────────────────────────

  private updateProjectiles(): void {
    for (const p of this.projectiles) {
      if (!p.alive) continue;
      p.px = p.x;
      p.py = p.y;
      if (p.targetId >= 0) {
        const t = this.units[p.targetId];
        if (t.alive && t.hp > 0) {
          p.tx = t.x;
          p.ty = t.y;
        } else if (p.splash === 0) {
          p.alive = false; // 대상이 이미 쓰러짐: 빗나감
          continue;
        } else {
          p.targetId = -1;
        }
      }
      const dx = p.tx - p.x, dy = p.ty - p.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const m = p.speed * DT;
      if (d > m) {
        p.x += (dx / d) * m;
        p.y += (dy / d) * m;
        continue;
      }
      // 명중
      p.x = p.tx;
      p.y = p.ty;
      p.alive = false;
      const troop = p.kind === 'fire' || p.kind === 'rock' ? null : p.troop;
      if (p.splash > 0) {
        const hitSquads: number[] = [];
        for (const id of this.enemiesNear(p.team, p.x, p.y, p.splash)) {
          const v = this.units[id];
          // 범위 공격은 무장에게 절반만 (호위병이 몸으로 막는다)
          this.applyDamage(v, v.isGeneral ? p.dmg * 0.5 : p.dmg, troop, p.px, p.py, false);
          if (!hitSquads.includes(v.squadId)) hitSquads.push(v.squadId);
        }
        if (p.moraleHit > 0) for (const s of hitSquads) this.moraleLoss(this.squads[s], p.moraleHit);
      } else if (p.targetId >= 0) {
        this.applyDamage(this.units[p.targetId], p.dmg, troop, p.px, p.py, false);
      }
    }
    this.projectiles = this.projectiles.filter((p) => p.alive);
  }

  // ───────────────────────── 바닥 효과 ─────────────────────────

  private updateZones(): void {
    for (const z of this.zones) {
      if (z.until <= this.tick) continue;
      if (z.kind === 'fire') {
        // 화계: 안에 있는 적이 계속 피해, 부대 사기도 조금씩 떨어진다
        const hit = new Set<number>();
        for (const id of this.enemiesNear(z.team, z.x, z.y, z.r)) {
          const v = this.units[id];
          this.applyDamage(v, v.isGeneral ? z.dps * 2 : z.dps, null, z.x, z.y, false);
          hit.add(v.squadId);
        }
        for (const s of hit) this.moraleLoss(this.squads[s], 0.12);
      } else if (z.kind === 'trap') {
        // 매복: 적이 범위에 들어오면 발동
        const ids = this.enemiesNear(z.team, z.x, z.y, z.r);
        if (ids.length === 0) continue;
        const hit = new Set<number>();
        for (const id of ids) {
          const v = this.units[id];
          this.applyDamage(v, 35, null, z.x, z.y, false);
          if (!v.isGeneral) {
            v.fearTicks = 40;
            v.fearX = z.x;
            v.fearY = z.y;
          }
          hit.add(v.squadId);
        }
        for (const s of hit) this.moraleLoss(this.squads[s], 15);
        z.until = this.tick; // 한 번 쓰면 끝
        this.emit({
          kind: 'tactic', tick: this.tick, team: z.team,
          text: `${z.team === 0 ? '아군' : '적군'} 매복 발동!`,
          x: z.x, y: z.y, shape: 'circle', r: z.r, tactic: 'ambush',
        });
      }
    }
  }

  // ───────────────────────── 명령 ─────────────────────────

  /**
   * 전법 사용 명령을 넣는다. 다음 틱에 실행된다 (플레이어·AI 모두 이 길로만 명령한다).
   * 에너지가 모자라면 false.
   */
  queue(team: Team, tactic: TacticId, x: number, y: number): boolean {
    const def = TACTIC_BY_ID[tactic];
    if (this.winner !== -1 || this.energy[team] < def.cost || !this.allowed(team, tactic)) return false;
    if (this.queued.some((c) => c.team === team)) return false; // 한 틱에 한 번
    this.queued.push({ tick: this.tick + 1, team, tactic, x: Math.round(x), y: Math.round(y) });
    return true;
  }

  /** 리플레이: 기록된 명령을 미리 넣어 둔다 */
  preload(commands: Command[]): void {
    this.queued.push(...commands.map((c) => ({ ...c })));
  }

  /** 다른 위치로 옮긴다 (수공 밀어내기). 전장 밖으로는 안 나간다 */
  displace(u: Unit, dx: number, dy: number): void {
    u.x = Math.min(SIM.FIELD_W - u.radius, Math.max(u.radius, u.x + dx));
    u.y = Math.min(SIM.FIELD_H - u.radius, Math.max(u.radius, u.y + dy));
  }

  // ───────────────────────── 겹침 풀기 ─────────────────────────

  private pushX = new Float64Array(0);
  private pushY = new Float64Array(0);

  /** 밀어낼 양을 먼저 다 구한 뒤 동시에 움직인다 (계산 순서에 따른 유불리 없음) */
  private separate(): void {
    const all = this.units;
    const g = this.grid;
    if (this.pushX.length !== all.length) {
      this.pushX = new Float64Array(all.length);
      this.pushY = new Float64Array(all.length);
    }
    const fx = this.pushX, fy = this.pushY;
    fx.fill(0);
    fy.fill(0);
    for (const s of all) {
      if (!s.alive) continue;
      const cx = g.cellX(s.x), cy = g.cellY(s.y);
      for (let y = cy - 1; y <= cy + 1; y++) {
        if (y < 0 || y >= g.rows) continue;
        for (let x = cx - 1; x <= cx + 1; x++) {
          if (x < 0 || x >= g.cols) continue;
          for (const id of g.cell(x, y)) {
            if (id <= s.id) continue;
            const o = all[id];
            if (!o.alive) continue;
            let dx = o.x - s.x;
            let dy = o.y - s.y;
            const min = s.radius + o.radius;
            let d2 = dx * dx + dy * dy;
            if (d2 >= min * min) continue;
            if (d2 === 0) {
              dx = ((id * 7) % 3) - 1 || 1;
              dy = ((id * 13) % 3) - 1;
              d2 = dx * dx + dy * dy;
            }
            const d = Math.sqrt(d2);
            const push = (min - d) / 2;
            const nx = dx / d, ny = dy / d;
            // 무장은 병사에게 덜 밀린다
            const sw = s.isGeneral && !o.isGeneral ? 0.3 : 1;
            const ow = o.isGeneral && !s.isGeneral ? 0.3 : 1;
            fx[s.id] -= nx * push * sw; fy[s.id] -= ny * push * sw;
            fx[id] += nx * push * ow; fy[id] += ny * push * ow;
          }
        }
      }
    }
    for (const s of all) {
      if (!s.alive) continue;
      s.x = Math.min(SIM.FIELD_W - s.radius, Math.max(s.radius, s.x + fx[s.id]));
      s.y = Math.min(SIM.FIELD_H - s.radius, Math.max(s.radius, s.y + fy[s.id]));
    }
  }

  // ───────────────────────── 승패 ─────────────────────────

  /** 아직 싸우는(도주하지 않은) 병사 수 */
  activeSoldiers(team: Team): number {
    let n = 0;
    for (const sq of this.squads) if (sq.team === team && !sq.routed) n += sq.aliveSoldiers;
    return n;
  }

  private activeSquads(team: Team): number {
    let n = 0;
    for (const sq of this.squads) {
      if (sq.team !== team || sq.routed) continue;
      if (sq.aliveSoldiers > 0 || this.units[sq.generalUnitId].alive) n++;
    }
    return n;
  }

  private strength(team: Team): number {
    let s = 0;
    for (const u of this.units) {
      if (!u.alive || u.team !== team || this.squads[u.squadId].routed) continue;
      s += (u.isGeneral ? 5 : 1) * (u.hp / u.maxHp);
    }
    return s;
  }

  private checkVictory(): void {
    const [c0, c1] = this.commanderDown;
    const cmdName = (team: Team) => this.squads.find((s) => s.team === team && s.isCommander)!.name;
    if (c0 && c1) return this.finish(2, '양쪽 총대장 동시 격파');
    if (c1) return this.finish(0, `총대장 ${cmdName(1)} 격파`);
    if (c0) return this.finish(1, `총대장 ${cmdName(0)} 격파`);

    const a0 = this.activeSquads(0), a1 = this.activeSquads(1);
    if (a0 === 0 && a1 === 0) return this.finish(2, '양군 모두 붕괴');
    if (a1 === 0) return this.finish(0, '적 전군 붕괴');
    if (a0 === 0) return this.finish(1, '아군 전군 붕괴');

    if (this.tick >= this.timeLimitTicks) {
      const loser = this.rules.timeoutLoses;
      if (loser !== undefined) return this.finish(loser === 0 ? 1 : 0, `제한 시간 ${this.rules.timeLimitSec}초 초과`);
      const s0 = this.strength(0), s1 = this.strength(1);
      if (Math.abs(s0 - s1) < 0.5) return this.finish(2, '시간 초과 (전력 동률)');
      return this.finish(s0 > s1 ? 0 : 1, '시간 초과 (남은 전력 비교)');
    }
  }

  private finish(w: Winner, reason: string): void {
    this.winner = w;
    this.winReason = reason;
  }

  // ───────────────────────── 도우미 ─────────────────────────

  /** (x, y) 반경 r 안의 살아 있는 적 id (id 순서 보장 아님, 칸 순서) */
  enemiesNear(team: Team, x: number, y: number, r: number): number[] {
    const ids = this.grid.inRadius(this.units, x, y, r, this.tmp);
    const out: number[] = [];
    for (const id of ids) {
      const v = this.units[id];
      if (v.team !== team && v.alive && v.hp > 0) out.push(id);
    }
    return out;
  }

  emit(e: BattleEvent): void {
    this.pending.push(e);
    if (e.kind !== 'skill') this.history.push(e);
  }

  /** 화면이 새 사건을 가져간다 */
  takeEvents(): BattleEvent[] {
    const e = this.pending;
    this.pending = [];
    return e;
  }

  /** 결과 코드: 같은 조건이면 같은 코드가 나와야 한다 (결정성 확인용) */
  hash(): string {
    let h = 2166136261 >>> 0;
    const mix = (n: number) => {
      h ^= n & 0xffff;
      h = Math.imul(h, 16777619) >>> 0;
      h ^= (n >>> 16) & 0xffff;
      h = Math.imul(h, 16777619) >>> 0;
    };
    mix(this.tick);
    for (const s of this.squads) mix(Math.round(s.morale * 100));
    mix(Math.round(this.energy[0] * 100));
    mix(Math.round(this.energy[1] * 100));
    for (const u of this.units) {
      if (!u.alive) continue;
      mix(u.id);
      mix(Math.round(u.x * 100));
      mix(Math.round(u.y * 100));
      mix(Math.round(u.hp * 100));
    }
    return h.toString(16).padStart(8, '0').toUpperCase();
  }
}
