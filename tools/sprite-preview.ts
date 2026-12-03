// @ts-nocheck — 개발용 도구 (Node 전용 기능을 써서 게임 타입 검사에서 뺀다)
// 도트 그림 미리보기 PNG를 만든다 (개발용). 실행: npx tsx tools/sprite-preview.ts out.png
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { POSES, generalSprite, soldierSprite } from '../src/art/figures';
import { type Grid, SQUAD_ACCENTS, TEAM_PALETTE } from '../src/art/pixels';
import type { TroopId } from '../src/sim/types';

const SCALE = 6;
const troops: TroopId[] = ['infantry', 'spear', 'cavalry', 'archer', 'strategist'];
const heroes: [string, TroopId][] = [['liubei', 'infantry'], ['chengyuanzhi', 'infantry'], ['zhangbao', 'strategist'], ['zhangjiao', 'strategist'], ['huaxiong', 'cavalry'], ['dongzhuo', 'infantry'], ['guanyu', 'cavalry'], ['zhangfei', 'spear'], ['zhaoyun', 'cavalry'], ['zhugeliang', 'strategist'], ['caocao', 'infantry'], ['xiahoudun', 'infantry'], ['zhouyu', 'archer'], ['lubu', 'cavalry']];

const tiles: { g: Grid; x: number; y: number }[] = [];
let y = 2;
for (const team of [0, 1]) {
  troops.forEach((t, i) => POSES.forEach((p, j) => {
    let g = soldierSprite(t, TEAM_PALETTE[team], SQUAD_ACCENTS[team][i], p);
    if (team === 1) g = g.mirrored();
    tiles.push({ g, x: 2 + (i * 4 + j) * 14, y });
  }));
  y += 14;
}
for (const team of [0, 1]) {
  heroes.forEach(([id, t], i) => POSES.forEach((p, j) => {
    if (j > 2) return;
    let g = generalSprite(id, t, TEAM_PALETTE[team], SQUAD_ACCENTS[team][i % 5], p);
    if (team === 1) g = g.mirrored();
    tiles.push({ g, x: 2 + (i * 3 + j) * 26, y });
  }));
  y += 26;
}
const W = 2 + 42 * 26, H = y + 2;
const img = new Uint8Array(W * H * 4);
for (let i = 0; i < W * H; i++) { img[i * 4] = 0x2f; img[i * 4 + 1] = 0x3d; img[i * 4 + 2] = 0x2a; img[i * 4 + 3] = 255; }
for (const t of tiles) {
  const rgba = t.g.toRGBA();
  for (let yy = 0; yy < t.g.h; yy++) for (let xx = 0; xx < t.g.w; xx++) {
    const s = (yy * t.g.w + xx) * 4;
    if (!rgba[s + 3]) continue;
    const d = ((t.y + yy) * W + t.x + xx) * 4;
    img[d] = rgba[s]; img[d + 1] = rgba[s + 1]; img[d + 2] = rgba[s + 2];
  }
}
// 확대 + PNG
const SW = W * SCALE, SH = H * SCALE;
const raw = Buffer.alloc((SW * 4 + 1) * SH);
for (let yy = 0; yy < SH; yy++) {
  raw[yy * (SW * 4 + 1)] = 0;
  for (let xx = 0; xx < SW; xx++) {
    const s = (Math.floor(yy / SCALE) * W + Math.floor(xx / SCALE)) * 4;
    img.slice(s, s + 4).forEach((v, k) => (raw[yy * (SW * 4 + 1) + 1 + xx * 4 + k] = v));
  }
}
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b: Buffer) => { let c = 0xffffffff; for (const v of b) c = crcTable[(c ^ v) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(SW, 0); ihdr.writeUInt32BE(SH, 4); ihdr[8] = 8; ihdr[9] = 6;
writeFileSync(process.argv[2] ?? 'sprites.png', Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log('saved', SW, 'x', SH);
