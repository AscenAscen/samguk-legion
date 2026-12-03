// 화면 없이 전투만 돌려 보는 테스트.
// 실행: npm run test:sim

import { AiCommander } from '../src/sim/ai';
import { enemyArmy, presetArmies, spec } from '../src/sim/armies';
import { Battle } from '../src/sim/battle';
import { MAX_SOLDIERS_PER_SIDE, SIM } from '../src/sim/config';
import type { ArmySpec, BattleOptions, Command, FormationId } from '../src/sim/types';

interface RunOpts {
  /** 이 팀은 AI 지휘관이 전법을 쓴다 */
  ai: [boolean, boolean];
  replay?: Command[];
}

function run(o: BattleOptions, r: RunOpts) {
  const b = new Battle(o);
  if (r.replay) b.preload(r.replay);
  const ais = [0, 1].map((t) => (r.ai[t] && !r.replay ? new AiCommander(t as 0 | 1, o.seed) : null));
  let total = 0, worst = 0;
  const tactics: Record<string, number> = {};
  while (b.winner === -1) {
    for (const ai of ais) ai?.update(b);
    b.step();
    total += b.lastStepMs;
    worst = Math.max(worst, b.lastStepMs);
    for (const e of b.takeEvents()) if (e.kind === 'tactic') tactics[e.text] = (tactics[e.text] ?? 0) + 1;
  }
  return { b, avg: total / b.tick, worst, tactics };
}

const SHU = ['zhugeliang', 'guanyu', 'zhangfei', 'zhaoyun', 'generic:archer'];

console.log('── 병사 수 상한 ──');
for (const n of [150, 300, 1000]) {
  const b = new Battle({ perSide: n, seed: 1, armies: presetArmies('default', 1) });
  const c = [0, 1].map((t) => b.units.filter((u) => u.team === t && !u.isGeneral).length);
  console.log(`요청 ${n} → 파랑 ${c[0]} / 빨강 ${c[1]} ${c.every((x) => x <= MAX_SOLDIERS_PER_SIDE) ? '✔' : '✘'}`);
}

console.log('\n── 결정성 + 리플레이 ──');
{
  const o: BattleOptions = { perSide: 150, seed: 5, armies: [spec(SHU, 'fish'), enemyArmy('rest', 5, SHU)] };
  const a = run(o, { ai: [true, true] });
  const b = run(o, { ai: [true, true] });
  const r = run(o, { ai: [false, false], replay: a.b.commandLog });
  console.log(`1회 ${a.b.hash()} / 2회 ${b.b.hash()} / 명령 ${a.b.commandLog.length}개 리플레이 ${r.b.hash()}`);
  console.log(a.b.hash() === b.b.hash() && a.b.hash() === r.b.hash() ? '✔ 모두 같음' : '✘ 다름');
}

console.log('\n── 거울 편성 공정성 (양쪽 AI 전법, 40판) ──');
{
  const w = [0, 0, 0];
  for (let seed = 1; seed <= 40; seed++) w[run({ perSide: 150, seed, armies: presetArmies('mirror', seed) }, { ai: [true, true] }).b.winner]++;
  console.log(`파랑 ${w[0]} / 빨강 ${w[1]} / 무승부 ${w[2]}`);
}

console.log('\n── 전법이 승패를 바꾸는가 (같은 거울 편성, 30판) ──');
{
  const cases: [string, [boolean, boolean]][] = [
    ['양쪽 전법 안 씀', [false, false]],
    ['파랑만 전법 씀', [true, false]],
    ['빨강만 전법 씀', [false, true]],
  ];
  for (const [label, ai] of cases) {
    const w = [0, 0, 0];
    for (let seed = 1; seed <= 30; seed++) w[run({ perSide: 150, seed, armies: presetArmies('mirror', seed) }, { ai }).b.winner]++;
    console.log(`${label.padEnd(10)} 파랑 ${w[0]} / 빨강 ${w[1]} / 무승부 ${w[2]}`);
  }
}

console.log('\n── 같은 판에서 화계 타이밍만 다르게 (거울 편성 20판, 화계 한 번) ──');
{
  const ticks = [0, 150, 250, 400, 700];
  const flips: Record<number, number> = {};
  const winsBlue: Record<number, number> = {};
  for (let seed = 1; seed <= 20; seed++) {
    const o: BattleOptions = { perSide: 150, seed, armies: presetArmies('mirror', seed) };
    let base = -1;
    for (const tick of ticks) {
      const b = new Battle(o);
      let used = tick === 0;
      while (b.winner === -1) {
        if (!used && b.tick >= tick) {
          let best = { x: 900, y: 320, n: -1 };
          for (const s of b.squads) {
            if (s.team !== 1 || s.routed) continue;
            const c = b.squadCenter(s);
            if (!c) continue;
            const n = b.enemiesNear(0, c.x, c.y, 70).length;
            if (n > best.n) best = { ...c, n };
          }
          used = b.queue(0, 'fire', best.x, best.y);
        }
        b.step();
      }
      if (tick === 0) base = b.winner;
      else if (b.winner !== base) flips[tick] = (flips[tick] ?? 0) + 1;
      if (b.winner === 0) winsBlue[tick] = (winsBlue[tick] ?? 0) + 1;
    }
  }
  for (const t of ticks) {
    const label = t === 0 ? '화계 안 씀   ' : `${(t / 20).toFixed(1).padStart(4)}초에 화계`;
    console.log(`${label}  파랑 ${winsBlue[t] ?? 0}승/20${t ? `  (안 썼을 때와 승패가 바뀐 판 ${flips[t] ?? 0})` : ''}`);
  }
}

console.log('\n── 진형별 승률 (촉 편성 진형 vs 위 편성 어린진 고정, 양쪽 AI, 20판씩) ──');
for (const f of ['fish', 'crane', 'circle', 'awl'] as FormationId[]) {
  const w = [0, 0, 0];
  for (let seed = 1; seed <= 20; seed++) {
    const red: ArmySpec = spec(['caocao', 'xiahoudun', 'generic:spear', 'lubu', 'zhouyu'], 'fish');
    w[run({ perSide: 150, seed, armies: [spec(SHU, f), red] }, { ai: [true, true] }).b.winner]++;
  }
  console.log(`${f.padEnd(6)} 파랑 ${w[0]} / 빨강 ${w[1]} / 무승부 ${w[2]}`);
}

console.log('\n── AI 전법 사용 (기본 대 기본, 20판 합) ──');
{
  const tac: Record<string, number> = {};
  let secs = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const r = run({ perSide: 150, seed, armies: [spec(SHU, 'fish'), enemyArmy('rest', seed, SHU)] }, { ai: [true, true] });
    secs += r.b.tick / SIM.TICK_RATE;
    for (const [k, v] of Object.entries(r.tactics)) tac[k] = (tac[k] ?? 0) + v;
  }
  console.log(`평균 전투 ${(secs / 20).toFixed(0)}초`, tac);
}

console.log('\n── 계산 시간 ──');
{
  const r = run({ perSide: 150, seed: 7, armies: presetArmies('default', 7) }, { ai: [true, true] });
  console.log(`한쪽 150명 + 양쪽 AI  평균 ${r.avg.toFixed(3)}ms  최대 ${r.worst.toFixed(2)}ms`);
}

console.log('\n── 5단계: 스테이지 규칙·레벨 ──');
{
  const base = () => presetArmies('mirror', 3);
  // 군대별 병사 수도 150 상한
  const [a, c] = base();
  a.soldiers = 999;
  c.soldiers = 90;
  const b1 = new Battle({ perSide: 150, seed: 3, armies: [a, c] });
  const n = [0, 1].map((t) => b1.units.filter((u) => u.team === t && !u.isGeneral).length);
  console.log(`군대별 병사 수 999/90 요청 → ${n[0]}/${n[1]} ${n[0] <= MAX_SOLDIERS_PER_SIDE ? '✔' : '✘'}`);

  // 못 배운 전법은 못 쓴다
  const b2 = new Battle({ perSide: 150, seed: 3, armies: base(), rules: { tactics: [['charge'], null] } });
  b2.energy[0] = 100;
  console.log(`배우지 않은 화계 사용 시도 → ${b2.queue(0, 'fire', 600, 300) ? '✘ 써짐' : '✔ 거부'} / 배운 돌격 → ${b2.queue(0, 'charge', 0, 0) ? '✔ 됨' : '✘'}`);

  // 제한 시간: 시간 안에 못 이기면 패배
  const b3 = new Battle({ perSide: 150, seed: 3, armies: base(), rules: { timeLimitSec: 5, timeoutLoses: 0 } });
  while (b3.winner === -1) b3.step();
  console.log(`제한 시간 5초 → ${b3.winner === 1 ? '✔' : '✘'} ${b3.winReason}`);

  // 레벨 10 vs 레벨 1 (거울 편성, 양쪽 AI, 20판)
  const w = [0, 0, 0];
  for (let seed = 1; seed <= 20; seed++) {
    const [x, y] = presetArmies('mirror', seed);
    x.levels = [10, 10, 10, 10, 10];
    w[run({ perSide: 150, seed, armies: [x, y] }, { ai: [true, true] }).b.winner]++;
  }
  console.log(`레벨 10 대 레벨 1 (같은 편성): 레벨10쪽 ${w[0]}승 / ${w[1]}패 / 무 ${w[2]}`);

  // 적 매복 규칙
  const b4 = new Battle({ perSide: 150, seed: 3, armies: base(), rules: { enemyAmbush: true } });
  console.log(`적 매복 규칙 → 시작 시 함정 ${b4.zones.filter((z) => z.kind === 'trap').length}개`);
}
