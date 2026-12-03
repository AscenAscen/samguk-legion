// 캠페인 지도: 스테이지가 길로 이어지고, 깨면 다음 스테이지가 열린다.
// 스테이지를 누르면 정보(적·특수 규칙·보상)가 보이고 출전할 수 있다.

import Phaser from 'phaser';
import { buildAtlases, generalFrame } from '../art/atlas';
import { sound } from '../audio/sound';
import { CHAPTER, STAGES, type StageDef, hasSeen, isCleared, isOpen, nextStage, save } from '../game/campaign';
import { game } from '../game/state';
import { TACTIC_BY_ID, generalById } from '../sim/data';
import { FORMATIONS } from '../sim/formations';
import { layout } from '../ui/layout';
import { BTN_BG, BTN_ON, button } from '../ui/widgets';

export class CampaignScene extends Phaser.Scene {
  private info?: Phaser.GameObjects.Container;
  private nodes: { st: StageDef; ring: Phaser.GameObjects.Arc }[] = [];

  constructor() {
    super('campaign');
  }

  create(): void {
    buildAtlases(this);
    sound.playMusic('menu');
    this.input.on('pointerdown', () => sound.unlock());
    game.mode = 'campaign';
    this.nodes = [];
    this.info = undefined;
    const { W, H, portrait } = layout(this);

    this.add.rectangle(0, 0, W, H, 0x1a1d21).setOrigin(0);
    // 지도 영역
    const map = portrait ? { x: 16, y: 84, w: W - 32, h: 640 } : { x: 16, y: 70, w: 820, h: 634 };
    this.drawMap(map);

    // 위쪽
    button(this, 12, 36, '◀ 처음 화면', () => this.scene.start('title'), { size: 16 });
    this.add
      .text(portrait ? W - 12 : 150, portrait ? 36 : 36, CHAPTER.name, {
        fontFamily: 'sans-serif',
        fontSize: portrait ? '18px' : '22px',
        fontStyle: 'bold',
        color: '#ffe680',
      })
      .setOrigin(portrait ? 1 : 0, 0.5);
    const s = save();
    this.add
      .text(portrait ? W - 12 : 820, portrait ? 62 : 36, `진행 ${s.cleared.length}/${STAGES.length} · 무장 ${s.generals.length}명 · 전법 ${s.tactics.length}/6 · 진형 ${s.formations.length}/4`, {
        fontFamily: 'sans-serif',
        fontSize: '14px',
        color: '#c8ccd4',
      })
      .setOrigin(1, 0.5);

    // 스테이지 점
    STAGES.forEach((st, i) => {
      const x = map.x + st.map[0] * map.w + (portrait ? 0 : 40);
      const y = map.y + st.map[1] * map.h;
      const cleared = isCleared(st.id), open = isOpen(st.id);
      const color = cleared ? 0xd9a83a : open ? 0xc23a3a : 0x6a6a6a;
      const ring = this.add.circle(x, y, 30, 0xffffff, 0).setStrokeStyle(4, 0xffe680, 0);
      const dot = this.add.circle(x, y, 22, color).setStrokeStyle(3, 0x2a1a0a).setInteractive({ useHandCursor: true });
      dot.on('pointerdown', () => {
        sound.click();
        this.select(st);
      });
      this.add
        .text(x, y, cleared ? '✔' : String(i + 1), { fontFamily: 'sans-serif', fontSize: '20px', fontStyle: 'bold', color: '#fff' })
        .setOrigin(0.5);
      this.add
        .text(x, y + 30, st.name, {
          fontFamily: 'sans-serif',
          fontSize: portrait ? '18px' : '15px',
          fontStyle: 'bold',
          color: open ? '#2a1a0a' : '#6a6a6a',
          backgroundColor: 'rgba(240,226,190,0.75)',
          padding: { x: 4, y: 1 },
        })
        .setOrigin(0.5, 0);
      // 이 스테이지의 적 대장 얼굴
      const boss = st.enemy.generals[0];
      if (!boss.startsWith('generic:') && open) {
        this.add.image(x + 30, y - 22, 'generals', generalFrame(boss, 1, 0, 'walk0', 'l')).setScale(1.3);
      }
      if (open && !cleared) {
        this.tweens.add({ targets: dot, scale: 1.12, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      }
      this.nodes.push({ st, ring });
    });

    this.select(nextStage());
  }

  /** 옛 지도 느낌: 양피지 바탕 + 강 + 산 + 길 */
  private drawMap(m: { x: number; y: number; w: number; h: number }): void {
    const { portrait } = layout(this);
    const g = this.add.graphics();
    g.fillStyle(0xe6d6ae).fillRoundedRect(m.x, m.y, m.w, m.h, 12);
    g.lineStyle(4, 0x8a6a3a).strokeRoundedRect(m.x, m.y, m.w, m.h, 12);
    // 황하
    g.lineStyle(10, 0x7fb2d8, 0.8);
    const river = new Phaser.Curves.Spline([
      m.x, m.y + m.h * 0.12,
      m.x + m.w * 0.3, m.y + m.h * 0.08,
      m.x + m.w * 0.55, m.y + m.h * 0.15,
      m.x + m.w * 0.8, m.y + m.h * 0.08,
      m.x + m.w, m.y + m.h * 0.14,
    ]);
    river.draw(g, 64);
    // 산
    const rnd = new Phaser.Math.RandomDataGenerator(['map']);
    for (let i = 0; i < 16; i++) {
      const x = m.x + rnd.between(30, m.w - 30), y = m.y + rnd.between(Math.floor(m.h * 0.3), m.h - 30);
      const s = rnd.between(14, 26);
      g.fillStyle(0xb8a070).fillTriangle(x - s, y, x, y - s * 1.2, x + s, y);
      g.fillStyle(0xcfb98a).fillTriangle(x - s * 0.2, y - s * 0.9, x, y - s * 1.2, x + s * 0.4, y - s * 0.7);
    }
    // 스테이지를 잇는 길
    const pts = STAGES.map((st) => ({ x: m.x + st.map[0] * m.w + (portrait ? 0 : 40), y: m.y + st.map[1] * m.h }));
    for (let i = 1; i < pts.length; i++) {
      const done = isCleared(STAGES[i - 1].id);
      g.lineStyle(done ? 5 : 3, done ? 0x8a3a1a : 0x9a8a6a, done ? 0.9 : 0.6);
      g.lineBetween(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y);
    }
  }

  private select(st: StageDef): void {
    for (const n of this.nodes) n.ring.setStrokeStyle(4, 0xffe680, n.st === st ? 1 : 0);
    this.info?.destroy();
    const { W, H, portrait } = layout(this);
    const box = portrait ? { x: 16, y: 740, w: W - 32, h: H - 756 } : { x: 856, y: 70, w: W - 872, h: 634 };
    const items: Phaser.GameObjects.GameObject[] = [];
    items.push(this.add.rectangle(0, 0, box.w, box.h, 0x262a31).setOrigin(0).setStrokeStyle(2, 0x4a4f58));

    const idx = STAGES.indexOf(st) + 1;
    const open = isOpen(st.id), cleared = isCleared(st.id);
    const enemy = st.enemy.generals.map((id, i) => `${i === 0 ? '★' : ''}${generalById(id).name}`).join(', ');
    const rw: string[] = [];
    if (st.rewards.tactics?.length) rw.push(`병법서 ${st.rewards.tactics.map((t) => `「${TACTIC_BY_ID[t].name}」`).join(' ')}`);
    if (st.rewards.formations?.length) rw.push(`진형 ${st.rewards.formations.map((f) => `「${FORMATIONS[f].name}」`).join(' ')}`);
    if (st.rewards.generals?.length) rw.push(`무장 합류: ${st.rewards.generals.map((g) => generalById(g).name).join(', ')}`);
    rw.push(`경험치 ${st.rewards.exp} (출전 무장마다)`);

    const wrap = box.w - 28;
    const lines: [string, string, number, boolean?][] = [
      [`${idx}. ${st.name}`, '#ffe680', 24, true],
      [`${st.place}${cleared ? ' · 완료 ✔' : open ? '' : ' · 잠김 (앞 스테이지를 먼저 깨세요)'}`, '#c8ccd4', 15],
      [st.desc, '#ffffff', 16],
      [`적: ${enemy}  (Lv ${st.enemy.levels[0]}, 병사 ${st.enemy.soldiers})`, '#ff8a80', 15],
      [`특수 규칙: ${st.ruleText}`, '#ffd54a', 15],
      ...(st.requires ? [[`필수 출전: ${st.requires.map((r) => generalById(r).name).join(', ')}`, '#9fe870', 15] as [string, string, number]] : []),
      ...(st.capture ? [[`등용 조건: ${st.capture.text}`, '#9fe870', 15] as [string, string, number]] : []),
      [`보상${cleared ? ' (처음 깼을 때만, 경험치는 매번)' : ''}: ${rw.join(' · ')}`, '#7fb2ff', 15],
    ];
    let y = 16;
    for (const [text, color, size, bold] of lines) {
      const t = this.add.text(14, y, text, {
        fontFamily: 'sans-serif',
        fontSize: `${portrait ? Math.round(size * 1.25) : size}px`,
        fontStyle: bold ? 'bold' : 'normal',
        color,
        wordWrap: { width: wrap, useAdvancedWrap: true },
        lineSpacing: 3,
      });
      items.push(t);
      y += t.height + (portrait ? 8 : 10);
    }
    const by = box.h - 36;
    const go = button(this, box.w - 14, by, '출전 ▶', () => this.start(st), { size: 22, originX: 1, padX: 22, padY: 12, bg: open ? BTN_ON : BTN_BG });
    go.setAlpha(open ? 1 : 0.4);
    items.push(go);
    if (hasSeen(`${st.id}:pre`)) {
      items.push(button(this, 14, by, '이야기 다시 보기', () => this.scene.start('story', { stageId: st.id, which: 'pre', next: 'campaign' }), { size: 15 }));
    }
    this.info = this.add.container(box.x, box.y, items);
  }

  private start(st: StageDef): void {
    if (!isOpen(st.id)) return;
    sound.click();
    game.stage = st;
    if (!hasSeen(`${st.id}:pre`)) this.scene.start('story', { stageId: st.id, which: 'pre', next: 'lineup' });
    else this.scene.start('lineup');
  }
}
