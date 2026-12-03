// 게임 시작 때 도트 그림을 한 번에 만들어 Phaser 텍스처로 등록한다.
//  - 'soldiers': 병사 12×12 — 팀 2 × 부대 5 × 병종 5 × 동작 4 × 방향 2
//  - 'generals': 무장 24×24 — (무장 8 + 무명 5) × 팀 2 × 부대 5 × 동작 4 × 방향 2

import Phaser from 'phaser';
import { TROOP_ORDER, GENERALS } from '../sim/data';
import type { TroopId } from '../sim/types';
import { POSES, type Pose, generalSprite, soldierSprite } from './figures';
import { type Grid, SQUAD_ACCENTS, TEAM_PALETTE } from './pixels';

export type Dir = 'r' | 'l';

export const soldierFrame = (team: number, slot: number, troop: TroopId, pose: Pose, dir: Dir) =>
  `${team}-${slot}-${troop}-${pose}-${dir}`;
export const generalFrame = (id: string, team: number, slot: number, pose: Pose, dir: Dir) =>
  `${id}-${team}-${slot}-${pose}-${dir}`;

/** 무명 부장 id 목록 */
const GENERIC_IDS = TROOP_ORDER.map((t) => `generic:${t}`);

function paint(scene: Phaser.Scene, key: string, size: number, items: { name: string; g: Grid }[]): void {
  if (scene.textures.exists(key)) return;
  const cols = Math.ceil(Math.sqrt(items.length));
  const rows = Math.ceil(items.length / cols);
  const tex = scene.textures.createCanvas(key, cols * size, rows * size)!;
  const ctx = tex.getContext();
  items.forEach((it, i) => {
    const x = (i % cols) * size, y = Math.floor(i / cols) * size;
    ctx.putImageData(new ImageData(it.g.toRGBA() as Uint8ClampedArray<ArrayBuffer>, size, size), x, y);
    tex.add(it.name, 0, x, y, size, size);
  });
  tex.refresh();
}

export function buildAtlases(scene: Phaser.Scene): void {
  const soldiers: { name: string; g: Grid }[] = [];
  const generals: { name: string; g: Grid }[] = [];
  for (const team of [0, 1]) {
    for (let slot = 0; slot < 5; slot++) {
      const accent = SQUAD_ACCENTS[team][slot];
      for (const troop of TROOP_ORDER) {
        for (const pose of POSES) {
          const g = soldierSprite(troop, TEAM_PALETTE[team], accent, pose);
          soldiers.push({ name: soldierFrame(team, slot, troop, pose, 'r'), g });
          soldiers.push({ name: soldierFrame(team, slot, troop, pose, 'l'), g: g.mirrored() });
        }
      }
      const ids: [string, TroopId][] = [
        ...GENERALS.map((x) => [x.id, x.troop] as [string, TroopId]),
        ...GENERIC_IDS.map((id) => [id, id.slice(8) as TroopId] as [string, TroopId]),
      ];
      for (const [id, troop] of ids) {
        for (const pose of POSES) {
          const g = generalSprite(id, troop, TEAM_PALETTE[team], accent, pose);
          generals.push({ name: generalFrame(id, team, slot, pose, 'r'), g });
          generals.push({ name: generalFrame(id, team, slot, pose, 'l'), g: g.mirrored() });
        }
      }
    }
  }
  paint(scene, 'soldiers', 12, soldiers);
  paint(scene, 'generals', 24, generals);

  // 효과용 작은 텍스처
  if (!scene.textures.exists('dot')) {
    const g = scene.make.graphics({}, false);
    g.fillStyle(0xffffff).fillRect(0, 0, 3, 3).generateTexture('dot', 3, 3);
    g.clear().fillStyle(0xffffff).fillCircle(4, 4, 4).generateTexture('puff', 8, 8);
    g.destroy();
  }
}
