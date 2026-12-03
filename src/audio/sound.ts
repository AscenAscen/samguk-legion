// 효과음과 배경음을 Web Audio로 직접 합성한다 (소리 파일 없음 → 저작권 걱정 없음).
// 브라우저 규칙상 소리는 사용자가 한 번 터치·클릭한 뒤에만 켜진다 → unlock().

import type { TacticId } from '../sim/types';

const STORE_KEY = 'samguk-legion-muted';

// 오음 음계 (D 단조 펜타토닉): 레 파 솔 라 도
const PENTA = [0, 3, 5, 7, 10];
const BASE_HZ = 146.83; // D3
const hz = (step: number) => BASE_HZ * Math.pow(2, (PENTA[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5)) / 12);

class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private noiseBuf!: AudioBuffer;
  muted = false;

  private musicKind: 'menu' | 'battle' | null = null;
  private musicTimer: number | null = null;
  private nextBeat = 0;
  private beat = 0;
  private melodyStep = 7;
  private last: Record<string, number> = {};

  constructor() {
    try {
      this.muted = localStorage.getItem(STORE_KEY) === '1';
    } catch {
      /* 저장소를 못 쓰는 환경 */
    }
  }

  /** 첫 터치·클릭 때 부른다 */
  unlock(): void {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.8;
        this.master.connect(this.ctx.destination);
        this.sfx = this.ctx.createGain();
        this.sfx.gain.value = 0.7;
        this.sfx.connect(this.master);
        this.music = this.ctx.createGain();
        this.music.gain.value = 0.32;
        this.music.connect(this.master);
        const len = this.ctx.sampleRate;
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        if (this.musicKind) this.startMusicLoop();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      this.ctx = null;
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem(STORE_KEY, this.muted ? '1' : '0');
    } catch {
      /* 무시 */
    }
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.ctx.currentTime, 0.02);
    return this.muted;
  }

  // ───────────────────────── 합성 도구 ─────────────────────────

  private get ok(): boolean {
    return !!this.ctx && !this.muted && this.ctx.state === 'running';
  }

  /** 같은 소리를 너무 자주 내지 않게 (ms) */
  private throttle(key: string, ms: number): boolean {
    const now = performance.now();
    if ((this.last[key] ?? 0) + ms > now) return false;
    this.last[key] = now;
    return true;
  }

  private tone(
    freq: number,
    dur: number,
    o: { type?: OscillatorType; vol?: number; to?: number; at?: number; attack?: number; dest?: AudioNode } = {},
  ): void {
    const c = this.ctx!;
    const t = c.currentTime + (o.at ?? 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.vol ?? 0.3, t + (o.attack ?? 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(o.dest ?? this.sfx);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private noise(
    dur: number,
    o: { vol?: number; type?: BiquadFilterType; freq?: number; to?: number; q?: number; at?: number; dest?: AudioNode } = {},
  ): void {
    const c = this.ctx!;
    const t = c.currentTime + (o.at ?? 0);
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = o.type ?? 'bandpass';
    f.frequency.setValueAtTime(o.freq ?? 1000, t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    f.Q.value = o.q ?? 1;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.vol ?? 0.3, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(o.dest ?? this.sfx);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  private drum(at: number, vol: number, dest?: AudioNode): void {
    this.tone(120, 0.35, { to: 42, vol, at, dest });
    this.noise(0.08, { vol: vol * 0.3, type: 'lowpass', freq: 900, at, dest });
  }

  // ───────────────────────── 효과음 ─────────────────────────

  click(): void {
    if (!this.ok) return;
    this.tone(880, 0.06, { type: 'triangle', vol: 0.15 });
  }

  /** 근접 전투 소리. intensity = 이번 프레임에 공격한 병사 수 */
  combat(intensity: number): void {
    if (!this.ok || intensity <= 0) return;
    const gap = Math.max(45, 220 - intensity * 12);
    if (!this.throttle('clash', gap)) return;
    const f = 1800 + Math.random() * 1400;
    this.tone(f, 0.05, { type: 'square', vol: 0.035, to: f * 0.7 });
    this.noise(0.05, { vol: 0.07, type: 'highpass', freq: 2500 });
  }

  arrows(count: number): void {
    if (!this.ok || count <= 0 || !this.throttle('arrow', 160)) return;
    this.noise(0.18, { vol: Math.min(0.12, 0.03 + count * 0.004), freq: 3200, to: 1300, q: 3 });
  }

  skill(): void {
    if (!this.ok || !this.throttle('skill', 120)) return;
    this.noise(0.35, { vol: 0.2, freq: 600, to: 3000, q: 1.5 });
    this.tone(440, 0.3, { type: 'triangle', vol: 0.12, to: 880 });
  }

  tactic(id: TacticId): void {
    if (!this.ok) return;
    switch (id) {
      case 'fire':
        this.noise(1.4, { vol: 0.3, type: 'lowpass', freq: 500, to: 1400 });
        for (let i = 0; i < 6; i++) this.noise(0.04, { vol: 0.12, type: 'highpass', freq: 3000, at: 0.1 + Math.random() * 1 });
        break;
      case 'water':
        this.noise(1.2, { vol: 0.35, freq: 300, to: 1400, q: 0.8 });
        this.noise(0.9, { vol: 0.2, freq: 1400, to: 250, q: 0.8, at: 0.4 });
        break;
      case 'rocks':
        this.noise(0.5, { vol: 0.15, freq: 2000, to: 400 });
        break;
      case 'ambush':
        for (let i = 0; i < 3; i++) this.drum(i * 0.13, 0.4);
        break;
      case 'charge':
        for (const f of [220, 277, 330]) this.tone(f, 1.0, { type: 'sawtooth', vol: 0.07, to: f * 1.12, attack: 0.08 });
        this.drum(0, 0.5);
        this.drum(0.25, 0.4);
        break;
      case 'wall':
        this.tone(620, 0.8, { type: 'square', vol: 0.06, to: 600 });
        this.tone(931, 0.7, { type: 'sine', vol: 0.12 });
        this.tone(1417, 0.5, { type: 'sine', vol: 0.06 });
        break;
    }
  }

  rockHit(): void {
    if (!this.ok || !this.throttle('rock', 50)) return;
    this.tone(95, 0.3, { to: 40, vol: 0.4 });
    this.noise(0.2, { vol: 0.2, type: 'lowpass', freq: 700 });
  }

  ambushTrigger(): void {
    if (!this.ok) return;
    this.noise(0.4, { vol: 0.25, freq: 1500, to: 500 });
    for (let i = 0; i < 4; i++) this.drum(i * 0.09, 0.35);
  }

  /** 무장 격파: 징 소리 */
  gong(): void {
    if (!this.ok) return;
    this.tone(98, 2.2, { vol: 0.35, attack: 0.01 });
    this.tone(147, 1.8, { vol: 0.18 });
    this.tone(233, 1.4, { vol: 0.1 });
    this.noise(0.3, { vol: 0.1, type: 'lowpass', freq: 800 });
  }

  rout(): void {
    if (!this.ok || !this.throttle('rout', 300)) return;
    this.tone(420, 0.6, { type: 'triangle', vol: 0.12, to: 160 });
  }

  victory(): void {
    if (!this.ok) return;
    [0, 2, 4, 5, 7, 10].forEach((s, i) => this.tone(hz(s + 5), 0.5, { type: 'triangle', vol: 0.2, at: i * 0.12 }));
    this.drum(0, 0.5);
    this.drum(0.72, 0.6);
  }

  defeat(): void {
    if (!this.ok) return;
    [7, 5, 3, 0].forEach((s, i) => this.tone(hz(s), 0.7, { type: 'triangle', vol: 0.18, at: i * 0.25 }));
  }

  // ───────────────────────── 배경음 ─────────────────────────

  /** menu = 잔잔한 뜯는 소리, battle = 북 + 선율 */
  playMusic(kind: 'menu' | 'battle' | null): void {
    if (this.musicKind === kind) return;
    this.musicKind = kind;
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (kind && this.ctx) this.startMusicLoop();
  }

  private startMusicLoop(): void {
    if (!this.ctx || this.musicTimer !== null) return;
    this.nextBeat = this.ctx.currentTime + 0.1;
    this.beat = 0;
    this.musicTimer = window.setInterval(() => this.schedule(), 100);
  }

  /** 0.4초 앞까지 미리 음표를 예약한다 */
  private schedule(): void {
    const c = this.ctx;
    if (!c || !this.musicKind) return;
    const battle = this.musicKind === 'battle';
    const spb = battle ? 60 / 112 / 2 : 60 / 76 / 2; // 8분음표 길이
    while (this.nextBeat < c.currentTime + 0.4) {
      const at = this.nextBeat - c.currentTime;
      const b = this.beat % 16;
      if (!this.muted) {
        if (battle) {
          if (b === 0 || b === 6 || b === 8 || b === 11) this.drum(at, b === 0 ? 0.5 : 0.32, this.music);
          if (b === 4 || b === 12) this.noise(0.06, { vol: 0.12, type: 'highpass', freq: 2000, at, dest: this.music });
          if (b % 2 === 0 && Math.random() < 0.7) this.pluck(at, 0.16);
        } else {
          if (b % 4 === 0 && Math.random() < 0.8) this.pluck(at, 0.14);
          if (b === 0) this.tone(hz(-5), 2.4, { type: 'sine', vol: 0.06, at, dest: this.music });
        }
      }
      this.nextBeat += spb;
      this.beat++;
    }
  }

  /** 가야금 비슷한 뜯는 소리로 오음 음계를 오르내린다 */
  private pluck(at: number, vol: number): void {
    this.melodyStep += [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)];
    this.melodyStep = Math.max(3, Math.min(13, this.melodyStep));
    const f = hz(this.melodyStep);
    this.tone(f, 0.9, { type: 'triangle', vol, at, dest: this.music });
    this.tone(f * 2.01, 0.4, { type: 'sine', vol: vol * 0.3, at, dest: this.music });
  }
}

export const sound = new Sound();
