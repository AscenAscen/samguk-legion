// 여러 화면에서 같이 쓰는 버튼·색.

import Phaser from 'phaser';

export const TEAM_COLOR = [0x4a90ff, 0xff5a4e];
export const TEAM_CSS = ['#7fb2ff', '#ff8a80'];
export const BTN_BG = '#3a3f47';
export const BTN_ON = '#2f6fd6';

export function button(
  scene: Phaser.Scene,
  x: number,
  y: number,
  label: string,
  onClick: () => void,
  opts: { size?: number; bg?: string; originX?: number; padX?: number; padY?: number } = {},
): Phaser.GameObjects.Text {
  const t = scene.add
    .text(x, y, label, {
      fontFamily: 'sans-serif',
      fontSize: `${opts.size ?? 18}px`,
      color: '#ffffff',
      backgroundColor: opts.bg ?? BTN_BG,
      padding: { x: opts.padX ?? 10, y: opts.padY ?? 8 },
      align: 'center',
    })
    .setOrigin(opts.originX ?? 0, 0.5)
    .setDepth(20)
    .setInteractive({ useHandCursor: true });
  t.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
    e.stopPropagation();
    onClick();
  });
  return t;
}

export function label(scene: Phaser.Scene, x: number, y: number, text: string, size = 15, color = '#aab'): Phaser.GameObjects.Text {
  return scene.add.text(x, y, text, { fontFamily: 'sans-serif', fontSize: `${size}px`, color }).setOrigin(0, 0.5);
}

/** 전장 배경 */
export function drawField(scene: Phaser.Scene): void {
  const g = scene.add.graphics();
  g.fillStyle(0x2f3d2a).fillRect(0, 0, 1280, 640);
  g.lineStyle(1, 0x3a4a34, 1);
  for (let x = 0; x <= 1280; x += 80) g.lineBetween(x, 0, x, 640);
  for (let y = 0; y <= 640; y += 80) g.lineBetween(0, y, 1280, y);
  g.fillStyle(0x1d1f22).fillRect(0, 640, 1280, 80);
}
