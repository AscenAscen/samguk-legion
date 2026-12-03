// 처음 화면: 캠페인 · 자유 대전 · 관전 · 저장 관리 · 소리.

import Phaser from 'phaser';
import { buildAtlases, generalFrame } from '../art/atlas';
import { sound } from '../audio/sound';
import { STAGES, save } from '../game/campaign';
import { game, newSeed, rollEnemy } from '../game/state';
import { autoArrange } from '../sim/formations';
import { openSaveDialog } from '../ui/saveDialog';
import { layout } from '../ui/layout';
import { BTN_ON, button } from '../ui/widgets';

const RECOMMENDED = ['zhugeliang', 'guanyu', 'zhangfei', 'zhaoyun', 'zhouyu'];

export class TitleScene extends Phaser.Scene {
  constructor() {
    super('title');
  }

  create(): void {
    buildAtlases(this);
    sound.playMusic('menu');
    this.input.on('pointerdown', () => sound.unlock());
    const { W, H, portrait } = layout(this);

    // 배경: 저녁 하늘 + 들판 + 무장들
    const g = this.add.graphics();
    g.fillGradientStyle(0x1a2238, 0x1a2238, 0x5a3a2a, 0x5a3a2a, 1).fillRect(0, 0, W, H * 0.62);
    g.fillStyle(0x2f3d2a).fillRect(0, H * 0.62, W, H * 0.38);
    g.fillStyle(0x3a4c33).fillEllipse(W * 0.3, H * 0.64, W * 0.9, 40).fillEllipse(W * 0.8, H * 0.66, W * 0.7, 30);
    g.fillStyle(0x23293a).fillTriangle(0, H * 0.62, W * 0.25, H * 0.42, W * 0.5, H * 0.62);
    g.fillStyle(0x2a2f40).fillTriangle(W * 0.35, H * 0.62, W * 0.7, H * 0.38, W, H * 0.62);
    const heroes = ['liubei', 'guanyu', 'zhangfei', 'zhaoyun', 'zhugeliang', 'caocao', 'lubu'];
    const scale = portrait ? 3 : 3.5;
    heroes.forEach((id, i) => {
      const x = W * (0.12 + (i * 0.76) / (heroes.length - 1));
      const team = i < 5 ? 0 : 1;
      this.add.image(x, H * 0.62 - 6, 'generals', generalFrame(id, team, i % 5, 'walk0', team === 0 ? 'r' : 'l')).setScale(scale).setOrigin(0.5, 1);
    });

    this.add
      .text(W / 2, portrait ? 150 : 90, '삼국 군단', {
        fontFamily: 'serif',
        fontSize: portrait ? '84px' : '92px',
        fontStyle: 'bold',
        color: '#ffe680',
        stroke: '#3a1a08',
        strokeThickness: 10,
      })
      .setOrigin(0.5);
    this.add
      .text(W / 2, portrait ? 236 : 170, '무장과 전법으로 대군을 지휘하라', { fontFamily: 'sans-serif', fontSize: '22px', color: '#e8e0d0' })
      .setOrigin(0.5);

    const s = save();
    const progress = `1장 ${s.cleared.length}/${STAGES.length}`;
    const items: [string, () => void, boolean?][] = [
      [s.cleared.length ? `캠페인 이어하기 (${progress})` : '캠페인 시작', () => this.goCampaign(), true],
      ['자유 대전', () => this.goFree()],
      ['관전 (AI 대 AI)', () => this.goSpectate()],
      ['저장 관리', () => openSaveDialog((changed) => changed && this.scene.restart())],
      [sound.muted ? '소리 꺼짐' : '소리 켜짐', () => undefined],
    ];
    const top = portrait ? H * 0.66 : H * 0.69;
    const gap = portrait ? 78 : 0;
    items.forEach(([label, fn, main], i) => {
      let x: number, y: number;
      if (portrait) {
        x = W / 2;
        y = top + 40 + i * gap;
      } else {
        // 가로: 큰 버튼 하나 + 작은 버튼 줄
        x = i === 0 ? W / 2 : W / 2 + (i - 2.5) * 232;
        y = i === 0 ? top + 40 : top + 130;
      }
      const b = button(this, x, y, label, () => {
        sound.unlock();
        sound.click();
        if (i === 4) {
          sound.toggleMute();
          b.setText(sound.muted ? '소리 꺼짐' : '소리 켜짐');
          return;
        }
        fn();
      }, { originX: 0.5, size: main ? 28 : 20, padX: main ? 34 : 18, padY: main ? 16 : 12, bg: main ? BTN_ON : undefined });
    });
    this.add
      .text(W - 10, H - 8, '그림·소리는 모두 코드로 만들었습니다', { fontFamily: 'sans-serif', fontSize: '12px', color: '#8a8f99' })
      .setOrigin(1, 1);
  }

  private goCampaign(): void {
    game.mode = 'campaign';
    this.scene.start('campaign');
  }

  private goFree(): void {
    game.mode = 'free';
    game.stage = null;
    this.scene.start('lineup');
  }

  private goSpectate(): void {
    game.mode = 'free';
    game.stage = null;
    if (game.picks.length !== 5) game.picks = [...RECOMMENDED];
    game.seed = newSeed();
    game.cells = autoArrange(game.picks, game.formation);
    rollEnemy();
    this.scene.start('battle', { mode: 'spectate' });
  }
}
