// 캠페인 난이도 점검: 플레이어 쪽도 AI가 지휘한다고 보고, 스테이지마다 20판 승률을 잰다.
// 실행: npx tsx tools/campaign-test.ts
import { AiCommander } from '../src/sim/ai';
import { Battle } from '../src/sim/battle';
import { autoArrange } from '../src/sim/formations';
import { CAMPAIGN, STAGES, expToNext, stageEnemy } from '../src/game/campaign';
import type { FormationId, TacticId } from '../src/sim/types';

const tactics: TacticId[] = [...CAMPAIGN.start.tactics];
const formations: FormationId[] = [...CAMPAIGN.start.formations];
const generals = [...CAMPAIGN.start.generals];
const lv: Record<string, { lvl: number; exp: number }> = {};
const level = (id: string) => lv[id]?.lvl ?? 1;

for (const st of STAGES) {
  const picks = ['liubei', 'guanyu', 'zhangfei', ...(generals.includes('zhaoyun') ? ['zhaoyun'] : []), 'generic:archer', 'generic:spear'].slice(0, 5);
  const formation: FormationId = formations.includes('circle') ? 'circle' : 'fish';
  let wins = 0, secs = 0;
  const reasons: Record<string, number> = {};
  const N = 20;
  for (let seed = 1; seed <= N; seed++) {
    const b = new Battle({
      perSide: 150,
      seed,
      armies: [{ generals: picks, cells: autoArrange(picks, formation), formation, levels: picks.map(level), soldiers: st.playerSoldiers ?? 150 }, stageEnemy(st)],
      rules: { ...st.rules, tactics: [[...tactics], null] },
    });
    const ais = [new AiCommander(0, seed), new AiCommander(1, seed)];
    while (b.winner === -1) { for (const a of ais) a.update(b); b.step(); }
    if (b.winner === 0) wins++;
    secs += b.tick / 20;
    const k = b.winReason.replace(/총대장 .+ 격파/, '총대장 격파');
    reasons[k] = (reasons[k] ?? 0) + 1;
  }
  console.log(`${st.id} ${st.name.padEnd(10)} 아군Lv ${picks.map(level).join(',')} 적Lv ${st.enemy.levels[0]}  승률 ${Math.round((wins / N) * 100)}%  평균 ${Math.round(secs / N)}초`, reasons);
  // 승리했다고 치고 보상 반영
  for (const id of picks) {
    const r = lv[id] ?? { lvl: 1, exp: 0 };
    r.exp += st.rewards.exp;
    while (r.lvl < 10 && r.exp >= expToNext(r.lvl)) { r.exp -= expToNext(r.lvl); r.lvl++; }
    lv[id] = r;
  }
  tactics.push(...(st.rewards.tactics ?? []));
  formations.push(...(st.rewards.formations ?? []));
  generals.push(...(st.rewards.generals ?? []));
}
