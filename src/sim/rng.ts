// 씨앗값(seed)이 같으면 항상 같은 순서의 난수를 만드는 생성기 (mulberry32).
// Math.random()을 쓰지 않는 이유: 같은 조건이면 같은 결과가 나와야
// 나중에 리플레이·비동기 대전·밸런스 자동 테스트가 가능하다.

export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** 0 이상 1 미만 */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** min 이상 max 미만 */
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }
}
