// 공간 격자: 전장을 칸으로 나눠 두고, 가까운 칸에 있는 병사만 확인한다.
// 300명이 서로 300명을 전부 확인하면 9만 번이지만, 격자를 쓰면 주변 몇 칸만 보면 된다.

import type { Unit } from './types';

export class SpatialGrid {
  readonly cols: number;
  readonly rows: number;
  private readonly cells: number[][];

  constructor(
    readonly width: number,
    readonly height: number,
    readonly cellSize: number,
  ) {
    this.cols = Math.ceil(width / cellSize);
    this.rows = Math.ceil(height / cellSize);
    this.cells = Array.from({ length: this.cols * this.rows }, () => []);
  }

  cellX(x: number): number {
    return Math.min(this.cols - 1, Math.max(0, Math.floor(x / this.cellSize)));
  }

  cellY(y: number): number {
    return Math.min(this.rows - 1, Math.max(0, Math.floor(y / this.cellSize)));
  }

  /** 살아 있는 유닛을 id 순서대로 칸에 다시 넣는다 (순서가 같아야 결과가 같다) */
  rebuild(units: Unit[]): void {
    for (const cell of this.cells) cell.length = 0;
    for (const u of units) {
      if (!u.alive) continue;
      this.cells[this.cellY(u.y) * this.cols + this.cellX(u.x)].push(u.id);
    }
  }

  cell(cx: number, cy: number): number[] {
    return this.cells[cy * this.cols + cx];
  }

  /** (x, y)에서 반경 r 안의 유닛 id를 칸 순서·id 순서대로 돌려준다 */
  inRadius(units: Unit[], x: number, y: number, r: number, out: number[]): number[] {
    out.length = 0;
    const x0 = this.cellX(x - r), x1 = this.cellX(x + r);
    const y0 = this.cellY(y - r), y1 = this.cellY(y + r);
    const r2 = r * r;
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        for (const id of this.cell(cx, cy)) {
          const u = units[id];
          const dx = u.x - x, dy = u.y - y;
          if (dx * dx + dy * dy <= r2) out.push(id);
        }
      }
    }
    return out;
  }

  /**
   * 가장 가까운 적을 찾는다. 가까운 칸부터 고리 모양으로 넓혀 가며 찾는다.
   * yWeight > 1 이면 위아래 거리를 더 멀게 친다 (정면의 적을 우선).
   */
  nearestEnemy(s: Unit, units: Unit[], yWeight = 1): number {
    const cx = this.cellX(s.x);
    const cy = this.cellY(s.y);
    const maxRing = Math.max(this.cols, this.rows);
    let best = -1;
    let bestD2 = Infinity;

    for (let ring = 0; ring <= maxRing; ring++) {
      const x0 = cx - ring, x1 = cx + ring, y0 = cy - ring, y1 = cy + ring;
      for (let y = y0; y <= y1; y++) {
        if (y < 0 || y >= this.rows) continue;
        const edgeRow = y === y0 || y === y1;
        // 고리의 테두리 칸만 본다 (안쪽은 이전 고리에서 이미 봤다)
        const step = edgeRow ? 1 : x1 - x0 || 1;
        for (let x = x0; x <= x1; x += step) {
          if (x < 0 || x >= this.cols) continue;
          for (const id of this.cell(x, y)) {
            const o = units[id];
            if (o.team === s.team || o.hp <= 0) continue;
            const dx = o.x - s.x, dy = (o.y - s.y) * yWeight;
            const d2 = dx * dx + dy * dy;
            if (d2 < bestD2 || (d2 === bestD2 && id < best)) {
              bestD2 = d2;
              best = id;
            }
          }
        }
      }
      // 다음 고리에 있는 유닛은 최소 ring*칸 크기만큼 떨어져 있다 → 더 볼 필요 없음
      // (yWeight로 늘린 거리는 실제 거리보다 항상 크거나 같으므로 이 판단은 그대로 맞다)
      if (best !== -1) {
        const minNext = ring * this.cellSize;
        if (bestD2 <= minNext * minNext) break;
      }
    }
    return best;
  }
}
