// 가로·세로 화면 지원.
// 가로: 게임 화면 1280×720 / 세로: 720×1280. 폰을 돌리면 화면 크기를 바꾸고 지금 화면을 다시 배치한다.

import Phaser from 'phaser';

export const LANDSCAPE = { w: 1280, h: 720 };
export const PORTRAIT = { w: 720, h: 1280 };

/** 세로 화면 크기: 폭 720 고정, 높이는 폰 모양에 맞춰 1280~1560 (위아래 검은 띠를 줄인다) */
export function portraitSize(): { w: number; h: number } {
  const ratio = window.innerHeight / Math.max(1, window.innerWidth);
  return { w: 720, h: Math.round(Math.min(1560, Math.max(1280, 720 * ratio))) };
}

export interface Layout {
  W: number;
  H: number;
  portrait: boolean;
}

export function layout(scene: Phaser.Scene): Layout {
  const W = scene.scale.width, H = scene.scale.height;
  return { W, H, portrait: H > W };
}

/** 지금 창이 세로로 긴가 */
export function windowIsPortrait(): boolean {
  return window.innerHeight > window.innerWidth * 1.05;
}

/** 화면을 다시 배치할 수 있는 장면 (전투처럼 상태를 잃으면 안 되는 장면) */
export interface Relayoutable {
  relayout(): void;
}

/**
 * 창 크기가 바뀔 때 가로↔세로가 바뀌었으면 게임 크기를 바꾼다.
 * 전투 장면은 relayout()으로 버튼만 다시 놓고, 다른 장면은 처음부터 다시 그린다.
 */
export function watchOrientation(game: Phaser.Game): void {
  let timer = 0;
  const check = () => {
    const wantPortrait = windowIsPortrait();
    const isPortrait = game.scale.height > game.scale.width;
    if (wantPortrait === isPortrait) return;
    const size = wantPortrait ? portraitSize() : LANDSCAPE;
    game.scale.setGameSize(size.w, size.h);
    for (const scene of game.scene.getScenes(true)) {
      const r = scene as unknown as Partial<Relayoutable>;
      if (typeof r.relayout === 'function') r.relayout();
      else scene.scene.restart(scene.sys.settings.data);
    }
  };
  window.addEventListener('resize', () => {
    clearTimeout(timer);
    timer = window.setTimeout(check, 150);
  });
  window.addEventListener('orientationchange', () => {
    clearTimeout(timer);
    timer = window.setTimeout(check, 300);
  });
}
