// 배치 화면: 진형을 고르면 자동으로 늘어서고, 부대를 끌어서 칸을 바꿀 수 있다.
// 오른쪽에는 적 진형이 미리 보인다.
// 카메라 2대: 전장(world, 세로 화면에서는 작게 맞춤) + 버튼(ui)

import Phaser from 'phaser';
import { buildAtlases, generalFrame, soldierFrame } from '../art/atlas';
import { sound } from '../audio/sound';
import { availableFormations, game, newSeed, rollEnemy } from '../game/state';
import { MAX_SOLDIERS_PER_SQUAD, SIM } from '../sim/config';
import { TROOPS, generalById } from '../sim/data';
import {
  FORMATIONS,
  FORMATION_ORDER,
  GRID_COLS,
  GRID_ROWS,
  autoArrange,
  cellToXY,
  formationMods,
  xyToCell,
} from '../sim/formations';
import type { ArmySpec, Cell, Team } from '../sim/types';
import { layout } from '../ui/layout';
import { BTN_BG, BTN_ON, TEAM_COLOR, TEAM_CSS, button } from '../ui/widgets';

interface Token {
  index: number;
  box: Phaser.GameObjects.Container;
}

export class DeployScene extends Phaser.Scene {
  private tokens: Token[] = [];
  private world!: Phaser.GameObjects.Layer;
  private ui!: Phaser.GameObjects.Layer;
  private enemyLayer!: Phaser.GameObjects.Container;
  private cellGfx!: Phaser.GameObjects.Graphics;
  private bonusLabels: Phaser.GameObjects.Text[] = [];
  private formBtns: Phaser.GameObjects.Text[] = [];
  private formDesc!: Phaser.GameObjects.Text;
  private enemyText!: Phaser.GameObjects.Text;

  constructor() {
    super('deploy');
  }

  private get campaign(): boolean {
    return game.mode === 'campaign' && !!game.stage;
  }

  private w<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.world.add(o);
    return o;
  }

  private u<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.ui.add(o);
    return o;
  }

  create(): void {
    if (game.picks.length !== 5) {
      this.scene.start('lineup');
      return;
    }
    this.tokens = [];
    this.formBtns = [];
    this.bonusLabels = [];
    buildAtlases(this);
    sound.playMusic('menu');
    this.input.on('pointerdown', () => sound.unlock());
    const { W, H, portrait } = layout(this);

    // 카메라: 전장은 위쪽, 세로 화면이면 전장 전체가 들어오게 줄인다
    this.world = this.add.layer();
    this.ui = this.add.layer().setDepth(100);
    // 세로: 아군 쪽을 크게 보여 주고(손가락으로 끌기 쉽게), 빈 곳을 끌면 옆으로 움직인다
    const pz = 1.05;
    const view = portrait ? { x: 0, y: 96, w: W, h: Math.round(SIM.FIELD_H * pz) } : { x: 0, y: 0, w: W, h: SIM.FIELD_H };
    const cam = this.cameras.main;
    cam.setViewport(view.x, view.y, view.w, view.h);
    cam.setBounds(0, 0, SIM.FIELD_W, SIM.FIELD_H);
    cam.setZoom(portrait ? pz : Math.min(view.w / SIM.FIELD_W, view.h / SIM.FIELD_H));
    cam.centerOn(portrait ? 380 : SIM.FIELD_W / 2, SIM.FIELD_H / 2);
    if (portrait) {
      let tokenDrag = false;
      let lastX = 0;
      this.input.on('dragstart', () => (tokenDrag = true));
      this.input.on('dragend', () => (tokenDrag = false));
      this.input.on('pointerdown', (p: Phaser.Input.Pointer) => (lastX = p.x));
      this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
        if (!p.isDown || tokenDrag || p.y < view.y || p.y > view.y + view.h) return;
        cam.scrollX -= (p.x - lastX) / cam.zoom;
        lastX = p.x;
      });
    }
    cam.setBackgroundColor('#1a1d21');
    const uiCam = this.cameras.add(0, 0, W, H);
    cam.ignore(this.ui);
    uiCam.ignore(this.world);

    this.drawField();
    this.cellGfx = this.w(this.add.graphics());
    this.u(this.add.rectangle(0, portrait ? view.y + view.h : SIM.FIELD_H, W, H, 0x1d1f22).setOrigin(0));
    if (portrait) this.u(this.add.rectangle(0, 0, W, view.y, 0x1d1f22).setOrigin(0));

    // 위쪽 안내
    const title = this.campaign ? `배치 — ${game.stage!.name}` : '배치';
    this.u(
      this.add.text(12, 8, `${title}\n부대를 끌어서 칸을 바꿀 수 있습니다. 오른쪽(앞줄)이 적과 먼저 만납니다.${portrait ? ' 빈 곳을 끌면 적 진영이 보입니다.' : ''}`, {
        fontFamily: 'sans-serif',
        fontSize: portrait ? '15px' : '14px',
        color: '#fff',
        backgroundColor: 'rgba(0,0,0,0.55)',
        padding: { x: 8, y: 5 },
        lineSpacing: 3,
        wordWrap: { width: portrait ? W - 24 : 640, useAdvancedWrap: true },
      }),
    );
    this.enemyText = this.u(
      this.add
        .text(portrait ? 12 : W - 12, portrait ? view.y + view.h + 12 : 10, '', {
          fontFamily: 'sans-serif',
          fontSize: portrait ? '18px' : '14px',
          color: TEAM_CSS[1],
          backgroundColor: 'rgba(0,0,0,0.55)',
          padding: { x: 8, y: 5 },
          align: portrait ? 'left' : 'right',
          wordWrap: { width: portrait ? W - 24 : 520, useAdvancedWrap: true },
        })
        .setOrigin(portrait ? 0 : 1, 0),
    );
    this.formDesc = this.u(
      this.add
        .text(portrait ? 12 : 640, portrait ? view.y + view.h + 120 : 612, '', {
          fontFamily: 'sans-serif',
          fontSize: portrait ? '18px' : '15px',
          color: '#ffe680',
          backgroundColor: 'rgba(0,0,0,0.6)',
          padding: { x: 10, y: 5 },
          wordWrap: { width: portrait ? W - 24 : 900, useAdvancedWrap: true },
        })
        .setOrigin(portrait ? 0 : 0.5, portrait ? 0 : 0.5),
    );

    // 진형 버튼 (캠페인은 배운 진형만)
    const allowed = availableFormations();
    const fy = portrait ? view.y + view.h + 250 : 680;
    if (!portrait) this.u(this.add.text(118, fy, '진형', { fontFamily: 'sans-serif', fontSize: '16px', color: '#aab' }).setOrigin(0, 0.5));
    FORMATION_ORDER.forEach((f, i) => {
      const ok = !allowed || allowed.includes(f);
      const x = portrait ? 12 + i * 176 : 160 + i * 92;
      const b = this.u(
        button(this, x, fy, ok ? FORMATIONS[f].name : `${FORMATIONS[f].name} 🔒`, () => {
          if (!ok) {
            this.formDesc.setText(`「${FORMATIONS[f].name}」은(는) 아직 배우지 않았습니다. 캠페인을 진행하면 배울 수 있습니다.`);
            return;
          }
          sound.click();
          game.formation = f;
          game.cells = autoArrange(game.picks, f);
          this.layoutTokens();
        }, { size: portrait ? 20 : 18, padX: portrait ? 22 : 10 }),
      );
      b.setAlpha(ok ? 1 : 0.45);
      this.formBtns.push(b);
    });

    const by = portrait ? H - 60 : 680;
    this.u(button(this, 12, portrait ? by : 680, '◀ 편성', () => this.scene.start('lineup'), { size: portrait ? 20 : 18 }));
    if (!this.campaign) {
      this.u(
        button(this, portrait ? 130 : 540, by, '적 다시 뽑기', () => {
          game.seed = newSeed();
          rollEnemy();
          this.drawEnemy();
        }, { size: portrait ? 20 : 18 }),
      );
    }
    this.u(
      button(this, W - 12, by, '전투 시작 ▶', () => this.scene.start('battle', { mode: 'play' }), {
        size: portrait ? 26 : 22,
        originX: 1,
        padX: 20,
        padY: 12,
        bg: BTN_ON,
      }),
    );

    if (game.cells.length !== game.picks.length) game.cells = autoArrange(game.picks, game.formation);
    game.picks.forEach((id, i) => {
      const box = this.w(this.makeToken(0, id, i === 0, i));
      box.setSize(76, 76).setInteractive({ draggable: true, useHandCursor: true });
      this.tokens.push({ index: i, box });
    });
    this.input.on('drag', (_p: Phaser.Input.Pointer, obj: Phaser.GameObjects.Container, x: number, y2: number) => {
      obj.setPosition(x, y2).setDepth(15);
    });
    this.input.on('dragend', (_p: Phaser.Input.Pointer, obj: Phaser.GameObjects.Container) => this.drop(obj));

    this.enemyLayer = this.w(this.add.container(0, 0));
    this.drawEnemy();
    this.layoutTokens();
  }

  private drawField(): void {
    const g = this.w(this.add.graphics());
    g.fillStyle(0x2f3d2a).fillRect(0, 0, SIM.FIELD_W, SIM.FIELD_H);
    g.lineStyle(1, 0x3a4a34, 1);
    for (let x = 0; x <= SIM.FIELD_W; x += 80) g.lineBetween(x, 0, x, SIM.FIELD_H);
    for (let y = 0; y <= SIM.FIELD_H; y += 80) g.lineBetween(0, y, SIM.FIELD_W, y);
  }

  /** 무장 + 병사 대형 미리보기 한 덩어리 (실제 도트 그림) */
  private makeToken(team: Team, id: string, isCmd: boolean, slot: number): Phaser.GameObjects.Container {
    const g = generalById(id);
    const dir = team === 0 ? 1 : -1;
    const d = team === 0 ? 'r' : 'l';
    const items: Phaser.GameObjects.GameObject[] = [];
    const soldiers: { x: number; y: number }[] = [];
    for (let i = 0; i < MAX_SOLDIERS_PER_SQUAD; i++) {
      const r = Math.floor(i / 6), c = i % 6;
      soldiers.push({ x: dir * (16 + r * 9), y: (c - 2.5) * 9 });
    }
    soldiers.sort((a, b) => a.y - b.y);
    for (const p of soldiers) items.push(this.add.image(p.x, p.y - 3, 'soldiers', soldierFrame(team, slot, g.troop, 'walk0', d)));
    const ring = this.add.graphics();
    ring.fillStyle(TEAM_COLOR[team], 0.35).fillEllipse(0, 6, 26, 9);
    ring.lineStyle(2, isCmd ? 0xffd54a : TEAM_COLOR[team], 0.9).strokeEllipse(0, 6, 26, 9);
    items.push(ring);
    items.push(this.add.image(0, -6, 'generals', generalFrame(id, team, slot, 'walk0', d)));
    const { portrait } = layout(this);
    items.push(
      this.add
        .text(0, -24, `${isCmd ? '★' : ''}${g.name} ${TROOPS[g.troop].symbol}`, {
          fontFamily: 'sans-serif',
          fontSize: portrait ? '20px' : '13px',
          fontStyle: 'bold',
          color: TEAM_CSS[team],
          stroke: '#000',
          strokeThickness: 3,
        })
        .setOrigin(0.5, 1),
    );
    return this.add.container(0, 0, items).setDepth(5);
  }

  private drop(obj: Phaser.GameObjects.Container): void {
    const me = this.tokens.find((t) => t.box === obj)!;
    const cell = xyToCell(obj.x, obj.y);
    if (cell) {
      const other = this.tokens.find((t) => t !== me && sameCell(game.cells[t.index], cell));
      if (other) game.cells[other.index] = game.cells[me.index];
      game.cells[me.index] = cell;
    }
    obj.setDepth(5);
    this.layoutTokens();
  }

  private layoutTokens(): void {
    const mods = formationMods(game.formation);
    this.cellGfx.clear();
    for (const l of this.bonusLabels) l.destroy();
    this.bonusLabels = [];
    const { portrait } = layout(this);
    for (let col = 0; col < GRID_COLS; col++) {
      for (let row = 0; row < GRID_ROWS; row++) {
        const { x, y } = cellToXY(0, { col, row });
        this.cellGfx.lineStyle(portrait ? 2 : 1, 0xffffff, 0.25).strokeRect(x - 24, y - 44, 80, 88);
        const bonus = mods.atkMul({ col, row }, 'infantry');
        if (bonus !== 1) {
          this.cellGfx.fillStyle(0xffe680, 0.1).fillRect(x - 24, y - 44, 80, 88);
          this.bonusLabels.push(
            this.w(
              this.add
                .text(x + 54, y + 42, `공격 +${Math.round((bonus - 1) * 100)}%`, { fontFamily: 'sans-serif', fontSize: portrait ? '16px' : '11px', color: '#ffe680' })
                .setOrigin(1, 1),
            ),
          );
        }
      }
    }
    for (const t of this.tokens) {
      const { x, y } = cellToXY(0, game.cells[t.index]);
      t.box.setPosition(x, y);
    }
    this.formBtns.forEach((b, i) => b.setBackgroundColor(FORMATION_ORDER[i] === game.formation ? BTN_ON : BTN_BG));
    this.formDesc.setText(`${FORMATIONS[game.formation].name}: ${FORMATIONS[game.formation].desc}`);
  }

  private drawEnemy(): void {
    this.enemyLayer.removeAll(true);
    const enemy: ArmySpec = game.enemy ?? rollEnemy();
    enemy.generals.forEach((id, i) => {
      const box = this.makeToken(1, id, i === 0, i);
      const { x, y } = cellToXY(1, enemy.cells[i]);
      box.setPosition(x, y);
      this.enemyLayer.add(box);
    });
    const f = FORMATIONS[enemy.formation];
    const lv = enemy.levels ? ` · Lv ${enemy.levels[0]}` : '';
    const rule = this.campaign ? `\n특수 규칙: ${game.stage!.ruleText}` : '';
    this.enemyText.setText(`적 진형: ${f.name}${lv}\n${f.desc}${rule}`);
  }
}

function sameCell(a: Cell, b: Cell): boolean {
  return a.col === b.col && a.row === b.row;
}
