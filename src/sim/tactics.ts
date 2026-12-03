// 전법 6종: 지휘관(플레이어 또는 AI)이 군략 에너지를 써서 원하는 지점에 건다.
// 무장 기술은 자동이지만, 전법은 "언제·어디에"를 사람이 고르는 것이 핵심이다.

import type { Battle } from './battle';
import { TACTIC_BY_ID } from './data';
import type { Command } from './types';

export function applyTactic(b: Battle, cmd: Command): boolean {
  const def = TACTIC_BY_ID[cmd.tactic];
  if (!def || b.energy[cmd.team] < def.cost) return false;
  b.energy[cmd.team] -= def.cost;
  const { team, x, y } = cmd;
  const emit = (extra: { text?: string; shape?: 'circle' | 'none'; r?: number } = {}) =>
    b.emit({
      kind: 'tactic',
      tick: b.tick,
      team,
      text: extra.text ?? `${team === 0 ? '아군' : '적군'} 전법 「${def.name}」`,
      x,
      y,
      shape: extra.shape ?? 'circle',
      r: extra.r ?? def.radius,
      tactic: def.id,
    });

  switch (def.id) {
    // 화계: 5초 동안 불타는 땅
    case 'fire':
      // 강풍 규칙: 불길이 두 배로 거세다
      b.zones.push({ kind: 'fire', team, x, y, r: def.radius, until: b.tick + 100, dmgMul: 1, dps: b.rules.wind ? 0.9 : 0.45 });
      emit();
      return true;

    // 수공: 밀어내기 + 피해 + 4초 감속
    case 'water': {
      const hit = new Set<number>();
      const power = b.rules.river ? 2 : 1; // 강가 규칙: 수공 두 배
      for (const id of b.enemiesNear(team, x, y, def.radius)) {
        const v = b.units[id];
        const dx = v.x - x, dy = v.y - y;
        const d = Math.sqrt(dx * dx + dy * dy);
        const nx = d > 0.01 ? dx / d : team === 0 ? 1 : -1;
        const ny = d > 0.01 ? dy / d : 0;
        b.displace(v, nx * 45 * Math.sqrt(power), ny * 45 * Math.sqrt(power));
        v.slowUntil = b.tick + 80;
        b.applyDamage(v, 12 * power, null, x, y, false);
        hit.add(v.squadId);
      }
      for (const s of hit) b.moraleLoss(b.squads[s], 8);
      emit();
      return true;
    }

    // 낙석: 바위 7개가 위에서 떨어진다
    case 'rocks':
      for (let i = 0; i < 7; i++) {
        const tx = x + b.rng.range(-30, 30);
        const ty = y + b.rng.range(-30, 30);
        b.projectiles.push({
          x: tx, y: ty - 240, px: tx, py: ty - 240,
          tx, ty,
          targetId: -1,
          speed: 380 + i * 25,
          dmg: 45,
          splash: 18,
          team,
          troop: 'infantry',
          kind: 'rock',
          moraleHit: 3,
          alive: true,
        });
      }
      emit();
      return true;

    // 매복: 15초 동안 숨은 복병. 적이 들어오면 발동 (Battle.updateZones)
    case 'ambush':
      b.zones.push({ kind: 'trap', team, x, y, r: def.radius, until: b.tick + 300, dmgMul: 1, dps: 0 });
      emit();
      return true;

    // 전군 돌격: 6초 동안 공격 +20%, 속도 +30%, 사기 +10
    case 'charge':
      for (const sq of b.squads) {
        if (sq.team !== team || sq.routed) continue;
        sq.chargeUntil = b.tick + 120;
        sq.morale = Math.min(100, sq.morale + 10);
      }
      emit({ shape: 'none' });
      return true;

    // 철벽: 6초 동안 범위 안 아군 받는 피해 절반
    case 'wall':
      b.zones.push({ kind: 'shield', team, x, y, r: def.radius, until: b.tick + 120, dmgMul: 0.5, dps: 0 });
      emit();
      return true;
  }
  return false;
}
