// 도트 그림을 코드로 그리기 위한 작은 도화지(Grid). 외부 그림 파일 없이 모든 그림을 여기서 만든다.

/** 0xRRGGBB 색, 0 = 투명 */
export type Color = number;

export class Grid {
  readonly data: Uint32Array;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.data = new Uint32Array(w * h);
  }

  /** 색을 칠한다 (0xRRGGBB). 내부에서는 불투명 표시를 위해 0x1000000을 더해 저장 */
  set(x: number, y: number, c: Color): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.data[y * this.w + x] = c === 0 ? 0 : (c & 0xffffff) | 0x1000000;
  }

  get(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.data[y * this.w + x];
  }

  rect(x: number, y: number, w: number, h: number, c: Color): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
  }

  /** 그려진 부분 바깥쪽 1칸에 테두리를 두른다 (작은 그림이 배경에서 잘 보이게) */
  outline(c: Color): void {
    const marks: number[] = [];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (this.get(x, y)) continue;
        if (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1)) marks.push(y * this.w + x);
      }
    }
    for (const i of marks) this.data[i] = (c & 0xffffff) | 0x1000000;
  }

  /** 좌우 반전한 새 그림 (빨강 팀은 왼쪽을 본다) */
  mirrored(): Grid {
    const g = new Grid(this.w, this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) g.data[y * this.w + (this.w - 1 - x)] = this.data[y * this.w + x];
    return g;
  }

  /** RGBA 바이트 배열 (캔버스·PNG용) */
  toRGBA(): Uint8ClampedArray {
    const out = new Uint8ClampedArray(this.w * this.h * 4);
    for (let i = 0; i < this.data.length; i++) {
      const v = this.data[i];
      if (!v) continue;
      out[i * 4] = (v >> 16) & 0xff;
      out[i * 4 + 1] = (v >> 8) & 0xff;
      out[i * 4 + 2] = v & 0xff;
      out[i * 4 + 3] = 255;
    }
    return out;
  }
}

/** 공용 색 */
export const C = {
  outline: 0x14161c,
  black: 0x1e1e24,
  skin: 0xf2c79a,
  skinShade: 0xd59c70,
  redFace: 0xc4503a,
  metal: 0xd4dae4,
  metalDark: 0x7c8594,
  wood: 0x9a6431,
  woodDark: 0x5e3b1a,
  horse: 0x8b5a3c,
  horseDark: 0x5a3826,
  white: 0xf4f4f0,
  string: 0xd8d8c8,
  gold: 0xffd54a,
  purple: 0xc58bff,
  green: 0x2f8a4a,
  greenDark: 0x1f5c33,
};

/** 팀 색: [몸통, 어두운색(바지·투구), 밝은색] */
export const TEAM_PALETTE: [Color, Color, Color][] = [
  [0x3f7fe8, 0x24498f, 0x9cc6ff],
  [0xe2453b, 0x8e2621, 0xffa69a],
];

/** 부대 깃발·투구 장식 색 (0번 = 총대장 부대는 금색) */
export const SQUAD_ACCENTS: Color[][] = [
  [0xffd54a, 0x7fe3ff, 0x8ff0b0, 0xd2a8ff, 0xfff6a8],
  [0xffd54a, 0xffb36a, 0xff8fd0, 0xfff09a, 0xc9ff8a],
];
