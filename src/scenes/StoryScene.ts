// 이야기 장면: 무장 얼굴 + 이름 + 대사 상자. 화면을 누르면 다음 대사.
// 끝나면 다음 화면(편성 또는 지도)으로 간다.

import Phaser from 'phaser';
import { buildAtlases, generalFrame } from '../art/atlas';
import { sound } from '../audio/sound';
import { type Story, markSeen, stageById } from '../game/campaign';
import { generalById } from '../sim/data';
import { layout } from '../ui/layout';
import { TEAM_CSS, button } from '../ui/widgets';

interface StoryData {
  stageId: string;
  which: 'pre' | 'post' | 'capture';
  /** 끝나면 갈 곳 */
  next: 'lineup' | 'campaign';
}

export class StoryScene extends Phaser.Scene {
  private d!: StoryData;
  private story!: Story;
  private index = 0;
  private portrait?: Phaser.GameObjects.Image;
  private nameText!: Phaser.GameObjects.Text;
  private bodyText!: Phaser.GameObjects.Text;
  private typing?: Phaser.Time.TimerEvent;
  private full = '';
  private enemies: string[] = [];

  constructor() {
    super('story');
  }

  init(data: StoryData): void {
    this.d = data;
  }

  create(): void {
    buildAtlases(this);
    sound.playMusic('menu');
    const st = stageById(this.d.stageId);
    this.story = this.d.which === 'pre' ? st.pre : this.d.which === 'post' ? st.post : st.capturePost ?? st.post;
    this.enemies = this.d.which === 'capture' ? [] : st.enemy.generals;
    this.index = 0;
    const { W, H, portrait } = layout(this);

    this.drawBackground(W, H);
    this.add
      .text(W / 2, 30, `${st.name} — ${this.d.which === 'pre' ? '전투 전' : '전투 후'}`, {
        fontFamily: 'sans-serif',
        fontSize: '18px',
        color: '#ffe680',
        backgroundColor: 'rgba(0,0,0,0.5)',
        padding: { x: 10, y: 4 },
      })
      .setOrigin(0.5, 0);
    button(this, W - 12, 46, '건너뛰기 ▶▶', () => this.done(), { size: 15, originX: 1 });

    const boxH = portrait ? 300 : 200;
    const boxY = H - boxH - 20;
    this.add.rectangle(20, boxY, W - 40, boxH, 0x0e1014, 0.88).setOrigin(0).setStrokeStyle(2, 0xd9a83a);
    this.nameText = this.add.text(44, boxY + 16, '', { fontFamily: 'sans-serif', fontSize: '24px', fontStyle: 'bold', color: '#ffe680' });
    this.bodyText = this.add.text(44, boxY + 56, '', {
      fontFamily: 'sans-serif',
      fontSize: portrait ? '26px' : '24px',
      color: '#ffffff',
      wordWrap: { width: W - 90, useAdvancedWrap: true },
      lineSpacing: 8,
    });
    this.add
      .text(W - 40, H - 34, '화면을 누르면 다음 ▼', { fontFamily: 'sans-serif', fontSize: '14px', color: '#aab' })
      .setOrigin(1, 1);

    this.input.on('pointerdown', (_p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      sound.unlock();
      if (over.length) return;
      this.advance();
    });
    this.input.keyboard?.on('keydown-SPACE', () => this.advance());
    this.input.keyboard?.on('keydown-ENTER', () => this.advance());
    this.show();
  }

  private drawBackground(W: number, H: number): void {
    const g = this.add.graphics();
    const bg = this.story.bg;
    const sky: Record<string, [number, number]> = {
      peach: [0xf4c8d8, 0xfbe8d0],
      camp: [0x2a2a4a, 0xc87a3a],
      night: [0x0a0e22, 0x22284a],
      gate: [0x5a6272, 0xb8a888],
    };
    const [top, bottom] = sky[bg] ?? sky.camp;
    g.fillGradientStyle(top, top, bottom, bottom, 1).fillRect(0, 0, W, H);
    const ground = H * 0.62;
    g.fillStyle(bg === 'night' ? 0x141a14 : 0x2f3d2a).fillRect(0, ground, W, H - ground);
    const rnd = new Phaser.Math.RandomDataGenerator([bg]);
    if (bg === 'peach') {
      // 복숭아 나무
      for (let i = 0; i < 4; i++) {
        const x = W * (0.12 + i * 0.26), y = ground;
        g.fillStyle(0x5a3a22).fillRect(x - 6, y - 120, 12, 120);
        for (let k = 0; k < 40; k++) g.fillStyle(rnd.pick([0xff9ac0, 0xffc0d8, 0xffffff])).fillCircle(x + rnd.between(-70, 70), y - 130 + rnd.between(-50, 40), rnd.between(6, 12));
      }
      this.add.particles(0, -10, 'puff', {
        x: { min: 0, max: W },
        speedY: { min: 20, max: 50 },
        speedX: { min: -20, max: 20 },
        lifespan: 9000,
        scale: { min: 0.4, max: 0.8 },
        tint: [0xffb0d0, 0xffffff],
        frequency: 220,
      });
    } else if (bg === 'night') {
      for (let i = 0; i < 80; i++) g.fillStyle(0xffffff, rnd.realInRange(0.3, 1)).fillRect(rnd.between(0, W), rnd.between(0, Math.floor(ground)), 2, 2);
      g.fillStyle(0xfff4c0).fillCircle(W * 0.8, H * 0.14, 30);
    } else if (bg === 'camp') {
      for (let i = 0; i < 5; i++) {
        const x = W * (0.1 + i * 0.2), y = ground;
        g.fillStyle(i % 2 ? 0xc8b088 : 0xb09a70).fillTriangle(x - 60, y, x, y - 80, x + 60, y);
      }
      g.fillStyle(0xff8a2a).fillCircle(W * 0.5, ground + 30, 14);
    } else {
      // 관문
      g.fillStyle(0x6a6058).fillRect(0, ground - 200, W, 200);
      g.fillStyle(0x4a423a).fillRect(W / 2 - 70, ground - 140, 140, 140);
      for (let x = 0; x < W; x += 50) g.fillStyle(0x6a6058).fillRect(x, ground - 230, 30, 30);
    }
  }

  private show(): void {
    const line = this.story.lines[this.index];
    const { W, H, portrait } = layout(this);
    this.portrait?.destroy();
    this.portrait = undefined;
    if (line.who === 'narrator') {
      this.nameText.setText('');
      this.bodyText.setColor('#e8e0d0').setFontStyle('italic');
    } else {
      const g = generalById(line.who);
      const enemy = this.enemies.includes(line.who);
      this.nameText.setText(g.name).setColor(enemy ? TEAM_CSS[1] : TEAM_CSS[0]);
      this.bodyText.setColor('#ffffff').setFontStyle('normal');
      const boxTop = H - (portrait ? 300 : 200) - 20;
      this.portrait = this.add
        .image(enemy ? W * 0.75 : W * 0.25, boxTop + 10, 'generals', generalFrame(line.who, enemy ? 1 : 0, 0, 'walk0', enemy ? 'l' : 'r'))
        .setScale(portrait ? 9 : 8)
        .setOrigin(0.5, 1);
      this.tweens.add({ targets: this.portrait, y: boxTop + 4, duration: 160, yoyo: true });
    }
    // 한 글자씩 나타나기
    this.full = line.text;
    this.bodyText.setText('');
    this.typing?.remove();
    let n = 0;
    this.typing = this.time.addEvent({
      delay: 28,
      repeat: this.full.length - 1,
      callback: () => this.bodyText.setText(this.full.slice(0, ++n)),
    });
  }

  private advance(): void {
    // 글자가 아직 나오는 중이면 한 번에 다 보여 준다
    if (this.bodyText.text.length < this.full.length) {
      this.typing?.remove();
      this.bodyText.setText(this.full);
      return;
    }
    sound.click();
    this.index++;
    if (this.index >= this.story.lines.length) this.done();
    else this.show();
  }

  private done(): void {
    this.typing?.remove();
    markSeen(`${this.d.stageId}:${this.d.which}`);
    this.scene.start(this.d.next);
  }
}
