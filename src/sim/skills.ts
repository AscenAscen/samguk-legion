// 무장 고유 기술 8종. 기력이 가득 차면 자동으로 발동을 시도한다.
// 조건(사거리 안에 적이 있는지 등)이 안 맞으면 false를 돌려주고, 기력은 가득 찬 채로 다음 틱에 다시 시도한다.
// 무력(war) 기술은 무력에, 지력(int) 기술은 지력에 비례해 강해진다.

import type { Battle } from './battle';
import type { Squad, Unit } from './types';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);

/** 가장 가까운 적이 r 안에 있으면 돌려준다 */
function nearestWithin(b: Battle, g: Unit, r: number): Unit | null {
  const id = b.grid.nearestEnemy(g, b.units);
  if (id < 0) return null;
  const t = b.units[id];
  return dist(t, g) <= r ? t : null;
}

export function trySkill(b: Battle, sq: Squad, g: Unit): boolean {
  const skill = sq.general.skill!;
  const war = sq.general.war / 100;
  const int = sq.general.int / 100;
  const say = (shape: 'cone' | 'circle' | 'line' | 'none', extra: Record<string, number> = {}) =>
    b.emit({
      kind: 'skill',
      tick: b.tick,
      team: g.team,
      text: `${sq.name} 「${skill.name}」`,
      x: g.x,
      y: g.y,
      shape,
      ...extra,
    });

  switch (skill.id) {
    // 관우 — 청룡언월참: 앞쪽 부채꼴의 적을 한꺼번에 벤다
    case 'qinglong': {
      const t = nearestWithin(b, g, 75);
      if (!t) return false;
      const d = dist(t, g) || 1;
      const fx = (t.x - g.x) / d, fy = (t.y - g.y) / d;
      const hit = new Set<number>();
      for (const id of b.enemiesNear(g.team, g.x, g.y, 75)) {
        const v = b.units[id];
        const vd = dist(v, g) || 1;
        if (((v.x - g.x) * fx + (v.y - g.y) * fy) / vd < 0.45) continue; // 앞쪽 약 120도만
        b.applyDamage(v, 70 * war, null, g.x, g.y, false);
        hit.add(v.squadId);
      }
      for (const s of hit) b.moraleLoss(b.squads[s], 8);
      say('cone', { r: 75, ang: Math.atan2(fy, fx) });
      return true;
    }

    // 장비 — 장판교 일갈: 주변 병사를 겁먹게 해 물러나게 하고 사기를 꺾는다
    case 'roar': {
      const ids = b.enemiesNear(g.team, g.x, g.y, 90);
      if (ids.length < 3) return false;
      const hit = new Set<number>();
      for (const id of ids) {
        const v = b.units[id];
        hit.add(v.squadId);
        if (v.isGeneral) continue; // 무장은 겁먹지 않는다
        v.fearTicks = 40;
        v.fearX = g.x;
        v.fearY = g.y;
      }
      for (const s of hit) b.moraleLoss(b.squads[s], 18 * war);
      say('circle', { r: 90 });
      return true;
    }

    // 조운 — 단기돌파: 적진으로 돌진하며 지나가는 적을 벤다 (돌진 중 무적)
    case 'dash': {
      const t = nearestWithin(b, g, 170);
      if (!t) return false;
      const d = dist(t, g) || 1;
      const ticks = 7;
      const len = 150;
      g.dashTicks = ticks;
      g.dashVx = ((t.x - g.x) / d) * (len / ticks);
      g.dashVy = ((t.y - g.y) / d) * (len / ticks);
      g.dashHit = [];
      say('line', { x2: g.x + g.dashVx * ticks, y2: g.y + g.dashVy * ticks });
      return true;
    }

    // 제갈량 — 팔진도: 6초 동안 범위 안 아군이 받는 피해 감소
    case 'bagua': {
      if (!nearestWithin(b, g, 220)) return false;
      b.zones.push({ kind: 'shield', team: g.team, x: g.x, y: g.y, r: 95, until: b.tick + 120, dmgMul: 1 - 0.4 * int, dps: 0 });
      say('circle', { r: 95 });
      return true;
    }

    // 조조 — 간웅의 호령: 아군 전체 8초 공격력 +25%, 사기 +15
    case 'rally': {
      if (!nearestWithin(b, g, 160)) return false;
      for (const s of b.squads) {
        if (s.team !== g.team || s.routed) continue;
        s.atkBuffUntil = b.tick + 160;
        s.morale = Math.min(100, s.morale + 15 * int);
      }
      say('none');
      return true;
    }

    // 하후돈 — 불굴: 체력이 70% 아래면 6초간 받는 피해 절반 + 체력 20% 회복
    case 'unyielding': {
      if (g.hp >= g.maxHp * 0.7) return false;
      g.dmgTakenMul = 0.5;
      g.dmgTakenUntil = b.tick + 120;
      g.hp = Math.min(g.maxHp, g.hp + g.maxHp * 0.2);
      say('circle', { r: 30 });
      return true;
    }

    // 주유 — 화시: 적이 모인 곳에 불화살 10발 일제 사격 (맞은 부대 사기 추가 하락)
    case 'firearrow': {
      const t = nearestWithin(b, g, 230);
      if (!t) return false;
      for (let i = 0; i < 10; i++) {
        const tx = t.x + b.rng.range(-40, 40);
        const ty = t.y + b.rng.range(-40, 40);
        b.projectiles.push({
          x: g.x, y: g.y, px: g.x, py: g.y,
          tx, ty,
          targetId: -1,
          speed: 260 + i * 8,
          dmg: 30 * int,
          splash: 20,
          team: g.team,
          troop: 'archer',
          kind: 'fire',
          moraleHit: 2,
          alive: true,
        });
      }
      say('circle', { r: 50, x2: t.x, y2: t.y });
      return true;
    }

    // 여포 — 방천화극 난무: 주변 적 3명에게 큰 피해 (무장을 먼저 노린다)
    case 'rampage': {
      const ids = b.enemiesNear(g.team, g.x, g.y, 95);
      if (ids.length === 0) return false;
      const picks = ids
        .map((id) => b.units[id])
        .sort((a, c) => Number(c.isGeneral) - Number(a.isGeneral) || dist(a, g) - dist(c, g) || a.id - c.id)
        .slice(0, 3);
      for (const v of picks) {
        b.applyDamage(v, 160 * war, null, g.x, g.y, false);
        b.moraleLoss(b.squads[v.squadId], 6);
      }
      say('circle', { r: 95 });
      return true;
    }

    // 유비 — 인덕: 아군 전체 사기 +20, 아군 무장 체력 10% 회복
    case 'virtue': {
      if (!nearestWithin(b, g, 200)) return false;
      for (const s of b.squads) {
        if (s.team !== g.team || s.routed) continue;
        s.morale = Math.min(100, s.morale + 20);
        const gu = b.units[s.generalUnitId];
        if (gu.alive) gu.hp = Math.min(gu.maxHp, gu.hp + gu.maxHp * 0.1);
      }
      say('none');
      return true;
    }
  }
  return false;
}
