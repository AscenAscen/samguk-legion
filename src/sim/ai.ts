// AI 지휘관: 전장 상황을 보고 간단한 규칙으로 전법을 쓴다.
// 플레이어와 똑같이 battle.queue()로만 명령하므로, 반칙(에너지 무시 등)이 없다.
//
// 1초에 한 번 생각하고, 전법을 쓴 뒤에는 2~4초 쉰다 (사람처럼 보이게).
// 우선순위: 철벽(위기의 아군) → 화계(적 밀집) → 낙석(약한 적 무장) → 수공(총대장 근처 적)
//          → 매복(초반 길목) → 전군 돌격(우세할 때·후반)

import type { Battle } from './battle';
import { TACTIC_BY_ID } from './data';
import { Rng } from './rng';
import type { Squad, TacticId, Team, Unit } from './types';

export class AiCommander {
  private readonly rng: Rng;
  private restUntil = 0;
  private usedAmbush = false;

  constructor(
    readonly team: Team,
    seed: number,
  ) {
    this.rng = new Rng((seed * 7919 + team * 104729) >>> 0);
    this.restUntil = 40 + Math.floor(this.rng.range(0, 40));
  }

  /** 매 틱 step() 전에 부른다 */
  update(b: Battle): void {
    if (b.winner !== -1 || b.tick < this.restUntil || b.tick % 20 !== this.team * 10) return;
    const pick = this.decide(b);
    if (!pick) return;
    if (b.queue(this.team, pick.tactic, pick.x, pick.y)) {
      this.restUntil = b.tick + 40 + Math.floor(this.rng.range(0, 40));
      if (pick.tactic === 'ambush') this.usedAmbush = true;
    }
  }

  private can(b: Battle, t: TacticId): boolean {
    return b.allowed(this.team, t) && b.energy[this.team] >= TACTIC_BY_ID[t].cost;
  }

  private decide(b: Battle): { tactic: TacticId; x: number; y: number } | null {
    const me = this.team;
    const mySquads = b.squads.filter((s) => s.team === me && !s.routed);
    const foeSquads = b.squads.filter((s) => s.team !== me && !s.routed);
    const center = (s: Squad) => b.squadCenter(s);

    // 1) 철벽: 사기가 흔들리고 적에게 둘러싸인 아군 부대 (총대장 부대 우선)
    if (this.can(b, 'wall')) {
      const sorted = [...mySquads].sort((a, c) => Number(c.isCommander) - Number(a.isCommander) || a.id - c.id);
      for (const s of sorted) {
        const c = center(s);
        if (!c || s.aliveSoldiers < 5 || s.morale > 55) continue;
        if (b.enemiesNear(me, c.x, c.y, 70).length >= 10) return { tactic: 'wall', ...c };
      }
    }

    // 2) 화계: 적이 가장 많이 모인 곳
    if (this.can(b, 'fire')) {
      let best: { x: number; y: number; n: number } | null = null;
      for (const s of foeSquads) {
        const c = center(s);
        if (!c) continue;
        const n = b.enemiesNear(me, c.x, c.y, 70).length;
        if (!best || n > best.n) best = { ...c, n };
      }
      if (best && best.n >= 18) return { tactic: 'fire', x: best.x, y: best.y };
    }

    // 3) 낙석: 체력이 절반 아래인 적 무장
    if (this.can(b, 'rocks')) {
      for (const s of foeSquads) {
        const g: Unit = b.units[s.generalUnitId];
        if (g.alive && g.hp < g.maxHp * 0.5) return { tactic: 'rocks', x: g.x, y: g.y };
      }
    }

    // 4) 수공: 우리 총대장 근처까지 밀고 들어온 적
    if (this.can(b, 'water')) {
      const cmd = mySquads.find((s) => s.isCommander);
      const g = cmd ? b.units[cmd.generalUnitId] : null;
      if (g?.alive) {
        const ids = b.enemiesNear(me, g.x, g.y, 160);
        if (ids.length >= 8) {
          let x = 0, y = 0;
          for (const id of ids) { x += b.units[id].x; y += b.units[id].y; }
          return { tactic: 'water', x: x / ids.length, y: y / ids.length };
        }
      }
    }

    // 5) 매복: 초반에 한 번, 아군 앞 길목에
    if (!this.usedAmbush && b.tick < 400 && this.can(b, 'ambush') && mySquads.length) {
      const s = mySquads[Math.floor(this.rng.range(0, mySquads.length))];
      const c = center(s);
      if (c) return { tactic: 'ambush', x: c.x + (me === 0 ? 130 : -130), y: c.y };
    }

    // 6) 전군 돌격: 병력이 25% 이상 많거나, 1분이 지나고 에너지가 넉넉할 때
    if (this.can(b, 'charge')) {
      const mine = b.activeSoldiers(me);
      const theirs = b.activeSoldiers(me === 0 ? 1 : 0);
      if (mine >= theirs * 1.25 || (b.tick > 1200 && b.energy[me] >= 80)) return { tactic: 'charge', x: 0, y: 0 };
    }

    return null;
  }
}
