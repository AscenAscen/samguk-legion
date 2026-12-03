// 4단계 전투 화면: 도트 병사·무장, 연출, 소리, 카메라.
// - play: 플레이어(파랑)가 전법을 쓰고, 적(빨강)은 AI 지휘관
// - spectate: 양쪽 다 AI (관전)
// - replay: 마지막 전투의 명령 기록을 그대로 다시 재생 (결과가 똑같아야 정상)
//
// 화면 구성: 카메라 2대
//   world 카메라 — 전장(병사·무장·효과). 확대·이동 가능. 화면 위쪽 1280×640
//   ui 카메라    — 버튼·막대·초상화·컷인. 항상 그대로

import Phaser from 'phaser';
import { type Dir, buildAtlases, generalFrame, soldierFrame } from '../art/atlas';
import type { Pose } from '../art/figures';
import { sound } from '../audio/sound';
import { applyResult, hasSeen } from '../game/campaign';
import { type BattleMode, battleOptions, game } from '../game/state';
import { AiCommander } from '../sim/ai';
import { Battle } from '../sim/battle';
import { SIM } from '../sim/config';
import { TACTICS, TACTIC_BY_ID, generalById } from '../sim/data';
import { FORMATIONS } from '../sim/formations';
import type { BattleEvent, BattleOptions, Projectile, Squad, TacticDef, TacticId, Unit, Zone } from '../sim/types';
import { BTN_BG, BTN_ON, TEAM_COLOR, TEAM_CSS, button } from '../ui/widgets';

const STEP_MS = 1000 / SIM.TICK_RATE;
const MAX_STEPS_PER_FRAME = 8;
const SPEEDS = [1, 2, 4];
const TEAM_NAME = ['파랑', '빨강'];
const MAX_ZOOM = 3;
/** 쓰러진 병사가 남아 있는 시간(ms) */
const CORPSE_MS = 4000;

const TACTIC_COLOR: Record<TacticId, number> = {
  fire: 0xff8a2a,
  water: 0x4fc3f7,
  rocks: 0xc8b89a,
  ambush: 0x9fe870,
  charge: 0xffe680,
  wall: 0xffd54a,
};

interface Fx {
  kind: 'cone' | 'ring' | 'line';
  x: number;
  y: number;
  r: number;
  ang: number;
  x2: number;
  y2: number;
  color: number;
  life: number;
  max: number;
}

interface GeneralView {
  img: Phaser.GameObjects.Image;
  name: Phaser.GameObjects.Text;
}

interface Portrait {
  squad: Squad;
  bg: Phaser.GameObjects.Rectangle;
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
}

/** 가로·세로 화면별 버튼·막대 위치 */
interface UiLayout {
  W: number;
  H: number;
  portrait: boolean;
  /** 전장 카메라가 그리는 화면 영역 */
  view: { x: number; y: number; w: number; h: number };
  bar: { x: number; y: number; w: number };
  labelL: [number, number];
  labelR: [number, number];
  hud: [number, number];
  mute: [number, number];
  log: { x: number; y: number; originX: number; lines: number };
  fit: [number, number];
  hint: [number, number];
  /** 초상화: 첫 칸 위치, 크기, 다음 칸까지 (가로는 세로로 쌓고, 세로는 가로로 늘어선다) */
  port: { x: number; y: number; size: number; dx: number; dy: number; scale: number };
  bottom: number;
  pause: [number, number];
  speed: [number, number];
  energy: { x: number; y: number; w: number; h: number; lx: number; ly: number; tx: number; ty: number };
  tac: { x: number; y: number; w: number; h: number; cols: number; gx: number; gy: number; font: number };
  panel: { x: number; y: number; w: number };
  cutin: { y: number; toL: number; toR: number };
  btn: number;
}

function computeLayout(W: number, H: number): UiLayout {
  if (H > W) {
    // 세로 (720×1280~1560): 남는 높이는 전장에 준다
    const extra = H - 1280;
    const vh = 420 + extra;
    const ty = H - 330; // 전법 첫 줄 가운데
    const ey = ty - 110; // 군략 줄
    const py = ey - 186; // 초상화 줄
    return {
      W, H, portrait: true,
      view: { x: 0, y: 92, w: W, h: vh },
      bar: { x: 210, y: 12, w: 300 },
      labelL: [204, 19],
      labelR: [516, 19],
      hud: [8, 40],
      mute: [W - 8, 58],
      log: { x: 8, y: 92 + vh + 8, originX: 0, lines: 3 },
      fit: [8, 104],
      hint: [W / 2, 92 + vh - 34],
      port: { x: 18, y: py, size: 120, dx: 138, dy: 0, scale: 3.6 },
      bottom: 92 + vh,
      pause: [18, ey],
      speed: [168, ey],
      energy: { x: 360, y: ey - 11, w: 270, h: 22, lx: 300, ly: ey, tx: 644, ty: ey },
      tac: { x: 18, y: ty, w: 220, h: 120, cols: 3, gx: 13, gy: 14, font: 24 },
      panel: { x: W / 2, y: H / 2, w: 690 },
      cutin: { y: 150, toL: 230, toR: 490 },
      btn: 20,
    };
  }
  // 가로 (1280×720)
  return {
    W, H, portrait: false,
    view: { x: 0, y: 0, w: W, h: 640 },
    bar: { x: 490, y: 11, w: 300 },
    labelL: [482, 18],
    labelR: [798, 18],
    hud: [8, 6],
    mute: [W - 8, 22],
    log: { x: W - 8, y: 46, originX: 1, lines: 7 },
    fit: [8, 60],
    hint: [W / 2, 600],
    port: { x: 8, y: 96, size: 58, dx: 0, dy: 66, scale: 2 },
    bottom: 640,
    pause: [8, 680],
    speed: [98, 680],
    energy: { x: 222, y: 672, w: 150, h: 16, lx: 184, ly: 668, tx: 184, ty: 690 },
    tac: { x: 384, y: 680, w: 140, h: 64, cols: 6, gx: 8, gy: 0, font: 16 },
    panel: { x: W / 2, y: 320, w: 660 },
    cutin: { y: 118, toL: 300, toR: 980 },
    btn: 16,
  };
}

interface TacticButton {
  def: TacticDef;
  bg: Phaser.GameObjects.Rectangle;
  text: Phaser.GameObjects.Text;
}

export class BattleScene extends Phaser.Scene {
  private mode: BattleMode = 'play';
  private battle!: Battle;
  private options!: BattleOptions;
  private ais: (AiCommander | null)[] = [null, null];
  private speedIndex = 0;
  private paused = false;
  private acc = 0;
  private finished = false;

  private world!: Phaser.GameObjects.Layer;
  private ui!: Phaser.GameObjects.Layer;
  private uiCam!: Phaser.Cameras.Scene2D.Camera;

  private blitter!: Phaser.GameObjects.Blitter;
  private bobs: (Phaser.GameObjects.Bob | null)[] = [];
  private framePrefix: string[] = [];
  private deathAt: number[] = [];
  private squadSlot: number[] = [];
  private generals: GeneralView[] = [];
  private portraits: Portrait[] = [];

  private zoneGfx!: Phaser.GameObjects.Graphics;
  private ringGfx!: Phaser.GameObjects.Graphics;
  private fxGfx!: Phaser.GameObjects.Graphics;
  private shotGfx!: Phaser.GameObjects.Graphics;
  private barGfx!: Phaser.GameObjects.Graphics;
  private uiGfx!: Phaser.GameObjects.Graphics;
  private aimGfx!: Phaser.GameObjects.Graphics;
  private fx: Fx[] = [];
  private logLines: string[] = [];
  private zoneEmitters = new Map<Zone, Phaser.GameObjects.Particles.ParticleEmitter>();
  private watchedShots = new Set<Projectile>();

  private hud!: Phaser.GameObjects.Text;
  private logText!: Phaser.GameObjects.Text;
  private topLabels!: [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  private energyText!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  private speedButton!: Phaser.GameObjects.Text;
  private pauseButton!: Phaser.GameObjects.Text;
  private muteButton!: Phaser.GameObjects.Text;
  private fitButton!: Phaser.GameObjects.Text;
  private tacticButtons: TacticButton[] = [];
  private panel?: Phaser.GameObjects.Container;
  /** 지금 떠 있는 창 (화면을 돌리면 다시 그린다) */
  private panelArgs?: [string[], [string, () => void][]];
  private L!: UiLayout;
  private minZoom = 1;

  private cutins: { squad: Squad; skill: string }[] = [];
  private cutinBusy = false;

  /** 지금 위치를 고르는 중인 전법 */
  private aiming: TacticId | null = null;
  private aimX = 640;
  private aimY = 320;
  /** 끌어서 이동 / 두 손가락 확대 */
  private drag = { active: false, moved: false, x: 0, y: 0, pinch: 0 };

  private stepsThisSecond = 0;
  private stepsPerSecond = 0;
  private stepMsSum = 0;
  private stepMsAvg = 0;
  private secondTimer = 0;
  private hudTimer = 0;

  constructor() {
    super('battle');
  }

  init(data: { mode?: BattleMode }): void {
    this.mode = data.mode ?? 'play';
  }

  create(): void {
    this.tacticButtons = [];
    this.generals = [];
    this.portraits = [];
    this.fx = [];
    this.logLines = [];
    this.cutins = [];
    this.cutinBusy = false;
    this.zoneEmitters = new Map();
    this.watchedShots = new Set();
    this.aiming = null;
    this.paused = false;
    this.finished = false;
    this.acc = 0;
    this.speedIndex = 0;
    this.panel = undefined;
    this.panelArgs = undefined;
    this.L = computeLayout(this.scale.width, this.scale.height);

    if (this.mode === 'replay' && game.last) {
      this.options = game.last.options;
    } else {
      if (!game.enemy || game.picks.length !== 5) {
        this.scene.start('lineup');
        return;
      }
      this.options = battleOptions();
    }
    this.battle = new Battle(this.options);
    if (this.mode === 'replay' && game.last) this.battle.preload(game.last.log);
    this.ais = [
      this.mode === 'spectate' ? new AiCommander(0, this.options.seed) : null,
      this.mode === 'replay' ? null : new AiCommander(1, this.options.seed),
    ];

    buildAtlases(this);
    this.setupCameras();
    this.drawGround();

    this.zoneGfx = this.w(this.add.graphics().setDepth(1));
    this.ringGfx = this.w(this.add.graphics().setDepth(2));
    this.blitter = this.w(this.add.blitter(0, 0, 'soldiers').setDepth(3));
    this.shotGfx = this.w(this.add.graphics().setDepth(5));
    this.fxGfx = this.w(this.add.graphics().setDepth(7));
    this.barGfx = this.w(this.add.graphics().setDepth(8));
    this.aimGfx = this.w(this.add.graphics().setDepth(12));

    this.makeUnits();
    this.makeUi();
    this.setupInput();

    sound.playMusic('battle');
    if (this.mode === 'replay') this.showHint('▶ 리플레이: 지난 전투의 명령을 그대로 다시 재생합니다', 3000);
    if (this.mode === 'spectate') this.showHint('관전 모드: 양쪽 모두 AI가 지휘합니다', 3000);
    if (this.mode === 'play') {
      const stage = this.campaignStage;
      this.showHint(stage ? `특수 규칙: ${stage.ruleText}` : '두 손가락·휠로 확대, 끌어서 이동 · 초상화를 누르면 그 무장에게 이동', 5000);
    }
    this.updateHud();
  }

  /** 전장 레이어에 넣기 */
  private w<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.world.add(o);
    return o;
  }

  /** UI 레이어에 넣기 */
  private u<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.ui.add(o);
    return o;
  }

  private setupCameras(): void {
    this.world = this.add.layer();
    this.ui = this.add.layer().setDepth(100);
    this.uiCam = this.cameras.add(0, 0, this.L.W, this.L.H);
    this.cameras.main.ignore(this.ui);
    this.uiCam.ignore(this.world);
    this.applyCameras();
    this.cameras.main.centerOn(SIM.FIELD_W / 2, SIM.FIELD_H / 2);
  }

  /** 전장 카메라를 지금 배치(가로/세로)에 맞춘다 */
  private applyCameras(): void {
    const v = this.L.view;
    const main = this.cameras.main;
    main.setViewport(v.x, v.y, v.w, v.h);
    this.minZoom = Math.min(v.w / SIM.FIELD_W, v.h / SIM.FIELD_H);
    // 전장이 화면보다 작게 보일 때 가운데에 오도록 경계를 넓혀 둔다
    const padX = Math.max(0, (v.w / this.minZoom - SIM.FIELD_W) / 2);
    const padY = Math.max(0, (v.h / this.minZoom - SIM.FIELD_H) / 2);
    main.setBounds(-padX, -padY, SIM.FIELD_W + padX * 2, SIM.FIELD_H + padY * 2);
    main.setBackgroundColor('#1a1d21');
    main.setZoom(Math.max(this.minZoom, Math.min(main.zoom, 3)));
    if (main.zoom < this.minZoom * 1.01) main.setZoom(this.minZoom);
    this.uiCam.setSize(this.L.W, this.L.H);
  }

  /** 폰을 돌렸을 때: 전투는 그대로 두고 카메라와 버튼만 다시 배치한다 */
  relayout(): void {
    if (!this.battle) return;
    this.L = computeLayout(this.scale.width, this.scale.height);
    this.applyCameras();
    this.cameras.main.setZoom(this.minZoom).centerOn(SIM.FIELD_W / 2, SIM.FIELD_H / 2);
    this.ui.removeAll(true);
    this.tacticButtons = [];
    this.portraits = [];
    this.cutins = [];
    this.cutinBusy = false;
    this.panel = undefined;
    this.makeUi();
    this.logText.setText(this.logLines.slice(-this.L.log.lines).join('\n')).setVisible(this.logLines.length > 0);
    if (this.panelArgs) this.showPanel(...this.panelArgs);
    this.updateHud();
  }

  /** 캠페인 스테이지 (자유 대전·리플레이는 없음) */
  private get campaignStage() {
    return game.mode === 'campaign' && this.mode === 'play' ? game.stage : null;
  }

  /** 전장 바닥: 풀밭 + 흙길 얼룩 (씨앗마다 조금씩 다르게) */
  private drawGround(): void {
    const g = this.w(this.add.graphics().setDepth(0));
    g.fillStyle(0x34452e).fillRect(0, 0, SIM.FIELD_W, SIM.FIELD_H);
    const rnd = new Phaser.Math.RandomDataGenerator([String(this.options.seed)]);
    for (let i = 0; i < 26; i++) {
      g.fillStyle(rnd.pick([0x3a4c33, 0x2f3f29, 0x3d4a2f]), 1);
      g.fillEllipse(rnd.between(0, 1280), rnd.between(0, 640), rnd.between(80, 220), rnd.between(40, 110));
    }
    for (let i = 0; i < 10; i++) {
      g.fillStyle(0x5a5236, 0.35);
      g.fillEllipse(rnd.between(300, 980), rnd.between(40, 600), rnd.between(60, 160), rnd.between(20, 50));
    }
    for (let i = 0; i < 260; i++) {
      g.fillStyle(rnd.pick([0x4a6040, 0x283723, 0x54683f]), 1);
      g.fillRect(rnd.between(0, 1280), rnd.between(0, 640), 2, rnd.between(2, 3));
    }
  }

  private makeUnits(): void {
    const b = this.battle;
    const slotCount = [0, 0];
    this.squadSlot = b.squads.map((sq) => slotCount[sq.team]++);
    this.deathAt = b.units.map(() => 0);
    this.framePrefix = b.units.map((u) => `${u.team}-${this.squadSlot[u.squadId]}-${u.troop}-`);
    this.bobs = b.units.map((u) => {
      if (u.isGeneral) return null;
      return this.blitter.create(u.x - 6, u.y - 10, soldierFrame(u.team, this.squadSlot[u.squadId], u.troop, 'walk0', u.team === 0 ? 'r' : 'l'));
    });
    for (const sq of b.squads) {
      const g = b.units[sq.generalUnitId];
      const img = this.w(
        this.add.image(g.x, g.y, 'generals', generalFrame(sq.general.id, sq.team, this.squadSlot[sq.id], 'walk0', sq.team === 0 ? 'r' : 'l')).setDepth(6),
      );
      const name = this.w(
        this.add
          .text(g.x, g.y - 30, `${sq.isCommander ? '★' : ''}${sq.name}`, {
            fontFamily: 'sans-serif',
            fontSize: '13px',
            fontStyle: 'bold',
            color: TEAM_CSS[sq.team],
            stroke: '#000000',
            strokeThickness: 3,
          })
          .setOrigin(0.5, 1)
          .setDepth(9),
      );
      this.generals.push({ img, name });
    }
  }

  // ───────────────────────── UI ─────────────────────────

  private makeUi(): void {
    const L = this.L;
    this.uiGfx = this.u(this.add.graphics());
    this.u(this.add.rectangle(0, L.bottom, L.W, L.H - L.bottom, 0x1d1f22).setOrigin(0));
    if (L.portrait) this.u(this.add.rectangle(0, 0, L.W, L.view.y, 0x1d1f22).setOrigin(0));
    this.uiGfx.setDepth(1);

    this.hud = this.u(
      this.add.text(L.hud[0], L.hud[1], '', {
        fontFamily: 'monospace',
        fontSize: L.portrait ? '14px' : '12px',
        color: '#e8e8e8',
        backgroundColor: 'rgba(0,0,0,0.5)',
        padding: { x: 6, y: 4 },
      }),
    );
    const lf = L.portrait ? '17px' : '15px';
    this.topLabels = [
      this.u(this.add.text(L.labelL[0], L.labelL[1], '', { fontFamily: 'sans-serif', fontSize: lf, fontStyle: 'bold', color: TEAM_CSS[0], stroke: '#000', strokeThickness: 3 }).setOrigin(1, 0.5)),
      this.u(this.add.text(L.labelR[0], L.labelR[1], '', { fontFamily: 'sans-serif', fontSize: lf, fontStyle: 'bold', color: TEAM_CSS[1], stroke: '#000', strokeThickness: 3 }).setOrigin(0, 0.5)),
    ];
    this.muteButton = this.u(
      button(this, L.mute[0], L.mute[1], sound.muted ? '소리 꺼짐' : '소리 켜짐', () => {
        sound.unlock();
        this.muteButton.setText(sound.toggleMute() ? '소리 꺼짐' : '소리 켜짐');
      }, { size: L.portrait ? 16 : 14, originX: 1, padY: 6 }),
    );
    this.logText = this.u(
      this.add
        .text(L.log.x, L.log.y, '', {
          fontFamily: 'sans-serif',
          fontSize: L.portrait ? '16px' : '13px',
          color: '#e8e8e8',
          backgroundColor: 'rgba(0,0,0,0.5)',
          padding: { x: 8, y: 5 },
          align: L.log.originX ? 'right' : 'left',
          lineSpacing: 2,
        })
        .setOrigin(L.log.originX, 0)
        .setVisible(false),
    );
    this.fitButton = this.u(button(this, L.fit[0], L.fit[1], '⤢ 전체 보기', () => this.fitView(), { size: L.portrait ? 16 : 14, padY: 6 }).setVisible(false));
    this.hint = this.u(
      this.add
        .text(L.hint[0], L.hint[1], '', {
          fontFamily: 'sans-serif',
          fontSize: L.portrait ? '18px' : '16px',
          color: '#fff',
          backgroundColor: 'rgba(0,0,0,0.75)',
          padding: { x: 12, y: 6 },
          align: 'center',
          wordWrap: { width: L.W - 40, useAdvancedWrap: true },
        })
        .setOrigin(0.5)
        .setVisible(false),
    );

    // 내 부대 초상화 (누르면 카메라 이동)
    const P = L.port;
    this.battle.squads
      .filter((sq) => sq.team === 0)
      .forEach((sq, i) => {
        const x = P.x + i * P.dx, y = P.y + i * P.dy;
        const bg = this.u(this.add.rectangle(x, y, P.size, P.size, 0x000000, 0.55).setOrigin(0).setStrokeStyle(2, sq.isCommander ? 0xffd54a : 0x4a90ff));
        bg.setInteractive({ useHandCursor: true });
        bg.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
          e.stopPropagation();
          this.focus(sq);
        });
        const img = this.u(this.add.image(x + P.size / 2, y + P.size * 0.43, 'generals', generalFrame(sq.general.id, 0, this.squadSlot[sq.id], 'walk0', 'r')).setScale(P.scale));
        if (L.portrait) {
          this.u(this.add.text(x + P.size / 2, y - 4, sq.name, { fontFamily: 'sans-serif', fontSize: '15px', fontStyle: 'bold', color: TEAM_CSS[0] }).setOrigin(0.5, 1));
        }
        this.portraits.push({ squad: sq, bg, img, x, y });
      });

    // 아래: 일시정지 · 배속 · 군략 · 전법
    this.pauseButton = this.u(button(this, L.pause[0], L.pause[1], this.paused ? '계속' : '일시정지', () => this.togglePause(), { size: L.btn }));
    this.speedButton = this.u(
      button(this, L.speed[0], L.speed[1], `배속 x${SPEEDS[this.speedIndex]}`, () => {
        this.speedIndex = (this.speedIndex + 1) % SPEEDS.length;
        this.speedButton.setText(`배속 x${SPEEDS[this.speedIndex]}`);
      }, { size: L.btn }),
    );
    const E = L.energy;
    this.u(this.add.text(E.lx, E.ly, '군략', { fontFamily: 'sans-serif', fontSize: L.portrait ? '18px' : '14px', color: '#aab' }).setOrigin(0, 0.5));
    this.energyText = this.u(this.add.text(E.tx, E.ty, '', { fontFamily: 'monospace', fontSize: L.portrait ? '20px' : '15px', color: '#ffe680' }).setOrigin(0, 0.5));

    const T = L.tac;
    const stage = this.campaignStage;
    TACTICS.forEach((def, i) => {
      const col = i % T.cols, row = Math.floor(i / T.cols);
      const x = T.x + col * (T.w + T.gx), y = T.y + row * (T.h + T.gy);
      const locked = !!stage && !this.battle.allowed(0, def.id);
      const bg = this.u(this.add.rectangle(x, y, T.w, T.h, 0x3a3f47).setOrigin(0, 0.5).setStrokeStyle(2, TACTIC_COLOR[def.id], locked ? 0.3 : 0.8));
      const text = this.u(
        this.add
          .text(x + T.w / 2, y, locked ? `${def.name}\n🔒 아직 못 배움` : `${def.key} ${def.name}\n군략 ${def.cost}`, {
            fontFamily: 'sans-serif',
            fontSize: `${T.font}px`,
            color: '#fff',
            align: 'center',
            lineSpacing: 2,
          })
          .setOrigin(0.5),
      );
      if (this.mode === 'play') {
        bg.setInteractive({ useHandCursor: true });
        bg.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
          e.stopPropagation();
          sound.unlock();
          this.pressTactic(def.id);
        });
      }
      this.tacticButtons.push({ def, bg, text });
    });
  }

  private setupInput(): void {
    this.input.addPointer(1); // 두 손가락
    const cam = this.cameras.main;
    const inField = (p: Phaser.Input.Pointer) => {
      const v = this.L.view;
      return p.x >= v.x && p.x < v.x + v.w && p.y >= v.y && p.y < v.y + v.h;
    };

    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      sound.unlock();
      if (over.length > 0 || !inField(p)) return;
      this.drag = { active: true, moved: false, x: p.x, y: p.y, pinch: 0 };
    });

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const wp = cam.getWorldPoint(p.x, p.y);
      this.aimX = Phaser.Math.Clamp(wp.x, 0, SIM.FIELD_W);
      this.aimY = Phaser.Math.Clamp(wp.y, 0, SIM.FIELD_H - 4);
      const p1 = this.input.pointer1, p2 = this.input.pointer2;
      if (p1.isDown && p2.isDown) {
        // 두 손가락 확대
        const d = Phaser.Math.Distance.Between(p1.x, p1.y, p2.x, p2.y);
        if (this.drag.pinch > 0) this.zoomAt(cam.zoom * (d / this.drag.pinch), (p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
        this.drag.pinch = d;
        this.drag.moved = true;
        return;
      }
      if (!this.drag.active || !p.isDown) return;
      const dx = p.x - this.drag.x, dy = p.y - this.drag.y;
      if (!this.drag.moved && Math.abs(dx) + Math.abs(dy) < 10) return;
      this.drag.moved = true;
      cam.scrollX -= dx / cam.zoom;
      cam.scrollY -= dy / cam.zoom;
      this.drag.x = p.x;
      this.drag.y = p.y;
    });

    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      const wasTap = this.drag.active && !this.drag.moved;
      this.drag.active = false;
      this.drag.pinch = 0;
      if (!wasTap || !this.aiming || !inField(p)) return;
      if (p.rightButtonReleased()) return this.cancelAim();
      const wp = cam.getWorldPoint(p.x, p.y);
      this.cast(this.aiming, wp.x, wp.y);
    });

    this.input.on('wheel', (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      if (!inField(p)) return;
      this.zoomAt(cam.zoom * Math.pow(1.0015, -dy), p.x, p.y);
    });

    const kb = this.input.keyboard;
    if (kb) {
      kb.on('keydown-SPACE', () => this.togglePause());
      kb.on('keydown-ESC', () => this.cancelAim());
      kb.on('keydown-F', () => this.fitView());
      ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX'].forEach((k, i) =>
        kb.on(`keydown-${k}`, () => {
          sound.unlock();
          if (this.mode === 'play') this.pressTactic(TACTICS[i].id);
        }),
      );
    }
    this.input.mouse?.disableContextMenu();
  }

  // ───────────────────────── 카메라 ─────────────────────────

  /** (sx, sy) 화면 지점을 기준으로 확대·축소 */
  private zoomAt(z: number, sx: number, sy: number): void {
    const cam = this.cameras.main;
    const before = cam.getWorldPoint(sx, sy);
    cam.setZoom(Phaser.Math.Clamp(z, this.minZoom, MAX_ZOOM));
    cam.preRender();
    const after = cam.getWorldPoint(sx, sy);
    cam.scrollX += before.x - after.x;
    cam.scrollY += before.y - after.y;
  }

  private focus(sq: Squad): void {
    const b = this.battle;
    const c = b.squadCenter(sq);
    if (!c) return;
    const cam = this.cameras.main;
    cam.zoomTo(Math.max(cam.zoom, this.minZoom * 2), 350, 'Sine.easeInOut', true);
    cam.pan(c.x, c.y, 350, 'Sine.easeInOut', true);
  }

  private fitView(): void {
    const cam = this.cameras.main;
    cam.zoomTo(this.minZoom, 300, 'Sine.easeInOut', true);
    cam.pan(SIM.FIELD_W / 2, SIM.FIELD_H / 2, 300, 'Sine.easeInOut', true);
  }

  // ───────────────────────── 전법 조작 ─────────────────────────

  private pressTactic(id: TacticId): void {
    if (this.finished) return;
    const def = TACTIC_BY_ID[id];
    if (this.aiming === id) return this.cancelAim();
    if (!this.battle.allowed(0, id)) {
      this.showHint(`「${def.name}」은(는) 아직 배우지 않았습니다. 캠페인을 진행하면 병법서를 얻습니다.`, 2000);
      return;
    }
    if (this.battle.energy[0] < def.cost) {
      this.showHint(`군략이 모자랍니다 (${Math.floor(this.battle.energy[0])} / ${def.cost})`, 1200);
      return;
    }
    sound.click();
    if (!def.targeted) {
      this.cast(id, 0, 0);
      return;
    }
    this.aiming = id;
    this.showHint(`전장을 눌러 「${def.name}」 위치를 정하세요 (버튼을 다시 누르면 취소)`, 0);
  }

  private cast(id: TacticId, x: number, y: number): void {
    if (this.battle.queue(0, id, x, y)) {
      this.aiming = null;
      this.hint.setVisible(false);
    } else {
      this.showHint('지금은 쓸 수 없습니다', 1000);
    }
  }

  private cancelAim(): void {
    this.aiming = null;
    this.hint.setVisible(false);
  }

  private hintTimer?: Phaser.Time.TimerEvent;
  private showHint(text: string, ms: number): void {
    this.hint.setText(text).setVisible(true);
    this.hintTimer?.remove();
    if (ms > 0) this.hintTimer = this.time.delayedCall(ms, () => this.hint.setVisible(false));
  }

  private togglePause(): void {
    if (this.finished) return;
    this.paused = !this.paused;
    this.pauseButton.setText(this.paused ? '계속' : '일시정지');
    if (this.paused) {
      this.showPanel(['일시정지', '', '전법 위치를 고르는 중에도 멈춰 둘 수 있습니다.'], [
        ['계속', () => this.togglePause()],
        ['처음부터', () => this.scene.restart({ mode: this.mode })],
        this.campaignStage ? ['지도로', () => this.scene.start('campaign')] : ['편성으로', () => this.scene.start('lineup')],
      ]);
    } else {
      this.panel?.destroy();
      this.panel = undefined;
      this.panelArgs = undefined;
    }
  }

  // ───────────────────────── 매 프레임 ─────────────────────────

  update(time: number, delta: number): void {
    const b = this.battle;
    if (!b) return;

    if (!this.paused && b.winner === -1) {
      this.acc += Math.min(delta, 250) * SPEEDS[this.speedIndex];
      let steps = 0;
      while (this.acc >= STEP_MS && steps < MAX_STEPS_PER_FRAME && b.winner === -1) {
        for (const ai of this.ais) ai?.update(b);
        b.step();
        this.acc -= STEP_MS;
        steps++;
        this.stepsThisSecond++;
        this.stepMsSum += b.lastStepMs;
      }
      if (steps === MAX_STEPS_PER_FRAME) this.acc = 0;
      for (const e of b.takeEvents()) this.onEvent(e);
      if (b.winner !== -1 && !this.finished) this.finish();
    }

    const alpha = b.winner === -1 && !this.paused ? Math.min(1, this.acc / STEP_MS) : 1;
    const lx = (o: { px: number; x: number }) => o.px + (o.x - o.px) * alpha;
    const ly = (o: { py: number; y: number }) => o.py + (o.y - o.py) * alpha;

    this.drawSoldiers(time, lx, ly);
    this.drawGenerals(lx, ly);
    this.drawZones();
    this.drawShots(lx, ly);
    this.drawFx(delta);
    this.drawUi();
    this.drawAim();
    this.fitButton.setVisible(this.cameras.main.zoom > this.minZoom * 1.05);

    this.secondTimer += delta;
    if (this.secondTimer >= 1000) {
      this.stepsPerSecond = Math.round((this.stepsThisSecond * 1000) / this.secondTimer);
      this.stepMsAvg = this.stepsThisSecond ? this.stepMsSum / this.stepsThisSecond : 0;
      this.stepsThisSecond = 0;
      this.stepMsSum = 0;
      this.secondTimer = 0;
    }
    this.hudTimer += delta;
    if (this.hudTimer >= 250) {
      this.hudTimer = 0;
      this.updateHud();
    }
  }

  /** 지금 동작: 공격 직후면 공격, 움직였으면 걷기(두 장 번갈아), 아니면 서 있기 */
  private poseOf(u: Unit, frame: number): Pose {
    if (u.cooldown > u.attackTicks - 4 && this.battle.tick > 20 && u.targetId >= 0) return 'attack';
    if (u.x !== u.px || u.y !== u.py) return (frame + u.id) % 2 === 0 ? 'walk0' : 'walk1';
    return 'walk0';
  }

  private dirOf(u: Unit): Dir {
    const dx = u.x - u.px;
    if (Math.abs(dx) > 0.05) return dx > 0 ? 'r' : 'l';
    if (u.targetId >= 0) {
      const t = this.battle.units[u.targetId];
      if (Math.abs(t.x - u.x) > 1) return t.x > u.x ? 'r' : 'l';
    }
    return u.team === 0 ? 'r' : 'l';
  }

  private drawSoldiers(time: number, lx: (o: Unit) => number, ly: (o: Unit) => number): void {
    const b = this.battle;
    const walkFrame = Math.floor(time / 160);
    let attacking = 0;
    for (const u of b.units) {
      const bob = this.bobs[u.id];
      if (!bob) continue;
      if (!u.alive) {
        if (!bob.visible) continue;
        if (u.fled) {
          bob.setVisible(false);
          continue;
        }
        if (!this.deathAt[u.id]) {
          this.deathAt[u.id] = time;
          bob.setFrame(this.framePrefix[u.id] + 'dead-' + this.dirOf(u));
          bob.setAlpha(0.9);
        }
        const age = time - this.deathAt[u.id];
        if (age > CORPSE_MS) bob.setVisible(false);
        else if (age > CORPSE_MS - 1200) bob.setAlpha(0.9 * ((CORPSE_MS - age) / 1200));
        continue;
      }
      const pose = this.poseOf(u, walkFrame);
      if (pose === 'attack' && u.cooldown >= u.attackTicks && !u.ranged) attacking++;
      bob.setFrame(this.framePrefix[u.id] + pose + '-' + this.dirOf(u));
      bob.x = lx(u) - 6;
      bob.y = ly(u) - 10;
      if (b.squads[u.squadId].routed && bob.alpha > 0.5) bob.setAlpha(0.5);
    }
    // 아래쪽에 있는 병사가 앞에 보이게 (y 순서 정렬). 쓰러진 병사는 맨 뒤
    const list = this.blitter.children.list as Phaser.GameObjects.Bob[];
    list.sort((a, c) => (a.alpha < 0.95 ? -1000 : 0) + a.y - ((c.alpha < 0.95 ? -1000 : 0) + c.y));
    if (!this.paused) sound.combat(attacking);
  }

  private drawGenerals(lx: (o: Unit) => number, ly: (o: Unit) => number): void {
    const b = this.battle;
    const walkFrame = Math.floor(this.time.now / 200);
    // 확대해도 이름 글자는 화면에서 같은 크기로 보이게
    // 세로 화면은 전장이 작게 보이므로 글자를 조금 키운다
    const inv = (this.L.portrait ? 1.5 : 1) / this.cameras.main.zoom;
    this.barGfx.clear();
    this.ringGfx.clear();
    b.squads.forEach((sq, i) => {
      const u = b.units[sq.generalUnitId];
      const view = this.generals[i];
      if (!u.alive) {
        if (view.name.visible) {
          view.name.setVisible(false);
          if (u.fled) view.img.setVisible(false);
          else view.img.setFrame(generalFrame(sq.general.id, sq.team, this.squadSlot[sq.id], 'dead', this.dirOf(u))).setAlpha(0.8);
        }
        return;
      }
      const x = lx(u), y = ly(u);
      view.img.setFrame(generalFrame(sq.general.id, sq.team, this.squadSlot[sq.id], this.poseOf(u, walkFrame), this.dirOf(u)));
      view.img.setPosition(x, y - 6).setAlpha(sq.routed ? 0.55 : 1);
      view.name.setPosition(x, y - 26).setAlpha(sq.routed ? 0.6 : 1).setScale(inv);
      // 발밑 고리: 팀 색 (총대장은 금색)
      this.ringGfx.fillStyle(TEAM_COLOR[sq.team], 0.35).fillEllipse(x, y + 5, 26, 9);
      this.ringGfx.lineStyle(2, sq.isCommander ? 0xffd54a : TEAM_COLOR[sq.team], 0.9).strokeEllipse(x, y + 5, 26, 9);
      // 체력·사기 막대
      const w = 34, bx = x - w / 2, by = y - 24;
      this.barGfx.fillStyle(0x000000, 0.6).fillRect(bx - 1, by - 1, w + 2, 8);
      this.barGfx.fillStyle(0x5ad15a).fillRect(bx, by, (w * Math.max(0, u.hp)) / u.maxHp, 3);
      this.barGfx.fillStyle(sq.morale > 30 ? 0xffd54a : 0xff7a3a).fillRect(bx, by + 3, (w * sq.morale) / 100, 3);
      if (sq.atkBuffUntil > b.tick || u.dmgTakenUntil > b.tick || sq.chargeUntil > b.tick) {
        this.ringGfx.lineStyle(2, 0xffe680, 0.8).strokeCircle(x, y - 4, 16);
      }
    });
  }

  private drawZones(): void {
    const b = this.battle;
    const g = this.zoneGfx;
    g.clear();
    for (const z of b.zones) {
      if (z.kind === 'shield') {
        g.fillStyle(TEAM_COLOR[z.team], 0.1).fillCircle(z.x, z.y, z.r);
        g.lineStyle(2, 0xffd54a, 0.7).strokeCircle(z.x, z.y, z.r);
      } else if (z.kind === 'fire') {
        g.fillStyle(0x3a1a08, 0.35).fillCircle(z.x, z.y, z.r); // 그을린 땅
      } else if (z.kind === 'trap' && (z.team === 0 || this.mode !== 'play')) {
        g.lineStyle(2, 0x9fe870, 0.35).strokeCircle(z.x, z.y, z.r);
        g.fillStyle(0x9fe870, 0.05).fillCircle(z.x, z.y, z.r);
      }
    }
    // 불·방패 파티클: 바닥 효과가 생기면 시작, 사라지면 멈춘다
    for (const z of b.zones) {
      if (this.zoneEmitters.has(z) || (z.kind !== 'fire' && z.kind !== 'shield')) continue;
      const fire = z.kind === 'fire';
      const em = this.w(
        this.add.particles(z.x, z.y, fire ? 'puff' : 'dot', {
          speedY: fire ? { min: -55, max: -20 } : { min: -25, max: -8 },
          speedX: { min: -10, max: 10 },
          lifespan: fire ? 600 : 900,
          scale: fire ? { start: 1.1, end: 0 } : { start: 1, end: 0 },
          alpha: { start: 0.9, end: 0 },
          tint: fire ? [0xffe060, 0xff9a20, 0xff4a10] : [0xffe680, 0xffffff],
          blendMode: 'ADD',
          frequency: fire ? 28 : 90,
          quantity: fire ? 2 : 1,
          emitZone: { type: 'random', source: new Phaser.Geom.Circle(0, 0, z.r * 0.9) } as Phaser.Types.GameObjects.Particles.EmitZoneData,
        }).setDepth(fire ? 10 : 4),
      );
      em.timeScale = SPEEDS[this.speedIndex];
      this.zoneEmitters.set(z, em);
    }
    for (const [z, em] of this.zoneEmitters) {
      if (b.zones.includes(z)) continue;
      em.stop();
      this.time.delayedCall(1000, () => em.destroy());
      this.zoneEmitters.delete(z);
    }
  }

  private drawShots(lx: (o: Projectile) => number, ly: (o: Projectile) => number): void {
    const g = this.shotGfx;
    g.clear();
    let arrows = 0;
    for (const p of this.battle.projectiles) {
      const x = lx(p), y = ly(p);
      if ((p.kind === 'rock' || p.kind === 'fire') && !this.watchedShots.has(p)) this.watchedShots.add(p);
      if (p.kind === 'arrow') {
        arrows++;
        const dx = p.x - p.px, dy = p.y - p.py;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        g.lineStyle(1.5, 0xe8dcc0, 1);
        g.lineBetween(x - (dx / d) * 8, y - (dy / d) * 8, x, y);
        g.fillStyle(0xd4dae4).fillRect(x - 1, y - 1, 2, 2);
      } else if (p.kind === 'fire') {
        g.fillStyle(0xff5a10, 0.5).fillCircle(x, y, 5);
        g.fillStyle(0xffd060, 1).fillCircle(x, y, 2.5);
      } else if (p.kind === 'rock') {
        g.fillStyle(0x000000, 0.3).fillEllipse(p.tx, p.ty, 16, 6);
        g.fillStyle(0x9a8f80, 1).fillCircle(x, y, 7);
        g.fillStyle(0xb8ad9c, 1).fillCircle(x - 2, y - 2, 3);
        g.lineStyle(1, 0x4a4038, 1).strokeCircle(x, y, 7);
      } else {
        g.fillStyle(0xc77dff, 0.5).fillCircle(x, y, 5);
        g.fillStyle(0xf0d8ff, 1).fillCircle(x, y, 2);
      }
    }
    // 바위·불화살이 떨어진 자리: 먼지·불꽃
    for (const p of this.watchedShots) {
      if (p.alive) continue;
      this.watchedShots.delete(p);
      if (p.kind === 'rock') {
        this.burst(p.x, p.y, 'puff', [0xb8ad9c, 0x8a8070, 0x6a6050], 14, 90, 600, 1.4);
        sound.rockHit();
      } else {
        this.burst(p.x, p.y, 'dot', [0xffd060, 0xff7a20], 8, 60, 400, 1);
      }
    }
    if (!this.paused) sound.arrows(arrows);
  }

  /** 한 번 터지는 파티클 */
  private burst(x: number, y: number, tex: string, tint: number[], count: number, speed: number, life: number, scale = 1): void {
    const em = this.w(
      this.add.particles(x, y, tex, {
        speed: { min: speed * 0.3, max: speed },
        angle: { min: 0, max: 360 },
        lifespan: life,
        scale: { start: scale, end: 0 },
        alpha: { start: 1, end: 0 },
        tint,
        emitting: false,
      }).setDepth(10),
    );
    em.timeScale = SPEEDS[this.speedIndex];
    em.explode(count);
    this.time.delayedCall(life / SPEEDS[this.speedIndex] + 200, () => em.destroy());
  }

  private drawUi(): void {
    const b = this.battle;
    const L = this.L;
    const g = this.uiGfx;
    g.clear();

    // 위쪽 가운데: 싸우는 병사 비율
    const { x, y, w } = L.bar;
    const h = 14;
    const a0 = b.activeSoldiers(0), a1 = b.activeSoldiers(1);
    const total = a0 + a1;
    const blueW = total ? (w * a0) / total : w / 2;
    g.fillStyle(0x000000, 0.55).fillRect(x - 3, y - 3, w + 6, h + 6);
    g.fillStyle(TEAM_COLOR[0]).fillRect(x, y, blueW, h);
    g.fillStyle(TEAM_COLOR[1]).fillRect(x + blueW, y, w - blueW, h);
    g.fillStyle(0xffffff).fillRect(x + blueW - 1, y - 2, 2, h + 4);
    const cmd = (t: number) => b.squads.find((s) => s.team === t && s.isCommander)!.name;
    this.topLabels[0].setText(`★${cmd(0)}  ${a0}`);
    this.topLabels[1].setText(`${a1}  ★${cmd(1)}`);

    // 초상화: 체력·사기 막대, 쓰러지거나 붕괴하면 X
    const P = L.port;
    for (const p of this.portraits) {
      const sq = p.squad;
      const u = b.units[sq.generalUnitId];
      const out = !u.alive || sq.routed;
      p.img.setAlpha(out ? 0.35 : 1);
      const px = p.x + 2, bw = P.size - 4, by = p.y + P.size - 10, bh = L.portrait ? 4 : 3;
      g.fillStyle(0x000000, 0.7).fillRect(px, by, bw, bh * 2 + 1);
      if (!out) {
        g.fillStyle(0x5ad15a).fillRect(px, by, (bw * u.hp) / u.maxHp, bh);
        g.fillStyle(sq.morale > 30 ? 0xffd54a : 0xff7a3a).fillRect(px, by + bh, (bw * sq.morale) / 100, bh);
      } else {
        g.lineStyle(3, 0xff5a4e, 0.9)
          .lineBetween(p.x + 6, p.y + 6, p.x + P.size - 6, p.y + P.size - 12)
          .lineBetween(p.x + P.size - 6, p.y + 6, p.x + 6, p.y + P.size - 12);
      }
    }

    // 군략 막대 + 전법 버튼 상태
    const e = b.energy[0];
    const E = L.energy;
    g.fillStyle(0x000000, 0.6).fillRect(E.x, E.y, E.w, E.h);
    g.fillStyle(0xffd54a).fillRect(E.x, E.y, (E.w * e) / Battle.ENERGY_MAX, E.h);
    for (const t of TACTICS) g.fillStyle(0x000000, 0.5).fillRect(E.x + (E.w * t.cost) / Battle.ENERGY_MAX, E.y, 1, E.h);
    this.energyText.setText(`${Math.floor(e)}`);
    for (const tb of this.tacticButtons) {
      const allowed = b.allowed(0, tb.def.id);
      const ok = this.mode === 'play' && allowed && e >= tb.def.cost && !this.finished;
      tb.bg.setAlpha(ok ? 1 : allowed ? 0.45 : 0.25);
      tb.text.setAlpha(ok ? 1 : 0.5);
      tb.bg.setFillStyle(this.aiming === tb.def.id ? 0x6a5a20 : ok ? 0x3a4250 : 0x3a3f47);
    }
  }

  private drawAim(): void {
    const g = this.aimGfx;
    g.clear();
    if (!this.aiming) return;
    const def = TACTIC_BY_ID[this.aiming];
    const c = TACTIC_COLOR[def.id];
    g.fillStyle(c, 0.15).fillCircle(this.aimX, this.aimY, def.radius);
    g.lineStyle(2, c, 0.9).strokeCircle(this.aimX, this.aimY, def.radius);
    g.lineStyle(1, c, 0.9).lineBetween(this.aimX - 8, this.aimY, this.aimX + 8, this.aimY);
    g.lineBetween(this.aimX, this.aimY - 8, this.aimX, this.aimY + 8);
  }

  // ───────────────────────── 사건 연출 ─────────────────────────

  private onEvent(e: BattleEvent): void {
    const hidden = this.mode === 'play' && e.kind === 'tactic' && e.tactic === 'ambush' && e.team === 1 && !e.text.includes('발동');
    const sec = Math.floor(e.tick / SIM.TICK_RATE);
    const time = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    this.logLines.push(`${time} ${hidden ? '적군이 무언가를 꾸미고 있다…' : e.text}`);
    if (this.logLines.length > 8) this.logLines.shift();
    this.logText.setText(this.logLines.slice(-this.L.log.lines).join('\n')).setVisible(true);
    if (hidden) return;

    const color = TEAM_COLOR[e.team];
    if (e.kind === 'tactic') {
      const tc = TACTIC_COLOR[e.tactic ?? 'fire'];
      const triggered = e.text.includes('발동');
      if (e.tactic === 'charge') {
        this.floatText(640, 300, e.team === 0 ? '전군 돌격!' : '적군 전군 돌격!', TEAM_CSS[e.team], 40);
        if (e.team === 0) this.uiCam.flash(250, 255, 230, 140);
        else this.uiCam.flash(250, 255, 140, 120);
        sound.tactic('charge');
        return;
      }
      this.addFx({ kind: 'ring', x: e.x, y: e.y, r: e.r ?? 80, ang: 0, color: tc });
      this.floatText(e.x, e.y - (e.r ?? 60) - 10, triggered ? '매복 발동!' : e.text.replace(/^.+?「/, '「'), e.team === 0 ? '#ffffff' : TEAM_CSS[1], 22);
      if (e.tactic === 'water') {
        this.burst(e.x, e.y, 'puff', [0x4fc3f7, 0x9fe6ff, 0xffffff], 50, 170, 700, 1.5);
        sound.tactic('water');
      } else if (e.tactic === 'fire') {
        this.burst(e.x, e.y, 'puff', [0xffe060, 0xff8a20], 30, 120, 500, 1.4);
        sound.tactic('fire');
      } else if (e.tactic === 'wall') {
        this.burst(e.x, e.y, 'dot', [0xffe680, 0xffffff], 30, 140, 600, 1.3);
        sound.tactic('wall');
      } else if (e.tactic === 'rocks') {
        sound.tactic('rocks');
      } else if (e.tactic === 'ambush') {
        if (triggered) {
          this.ambushPop(e);
          sound.ambushTrigger();
        } else {
          sound.tactic('ambush');
        }
      }
    } else if (e.kind === 'skill') {
      if (e.shape === 'cone') this.addFx({ kind: 'cone', x: e.x, y: e.y, r: e.r ?? 70, ang: e.ang ?? 0, color });
      if (e.shape === 'circle') this.addFx({ kind: 'ring', x: e.x2 ?? e.x, y: e.y2 ?? e.y, r: e.r ?? 80, ang: 0, color });
      if (e.shape === 'line') this.addFx({ kind: 'line', x: e.x, y: e.y, x2: e.x2, y2: e.y2, r: 0, ang: 0, color });
      if (e.shape === 'none') this.addFx({ kind: 'ring', x: e.x, y: e.y, r: 140, ang: 0, color: 0xffe680 });
      this.burst(e.x, e.y - 6, 'dot', [color, 0xffffff], 16, 110, 450, 1.2);
      this.floatText(e.x, e.y - 40, e.text.replace(/^.+?「/, '「'), TEAM_CSS[e.team], 16);
      const sq = this.battle.squads.find((s) => s.team === e.team && e.text.startsWith(s.name + ' '));
      if (sq) this.queueCutin(sq, e.text.replace(/^.+?「(.+)」.*$/, '$1'));
      sound.skill();
    } else if (e.kind === 'down') {
      this.floatText(e.x, e.y - 34, e.text, '#ffffff', 24);
      this.addFx({ kind: 'ring', x: e.x, y: e.y, r: 70, ang: 0, color: 0xffffff });
      this.burst(e.x, e.y, 'puff', [0xffffff, 0xd8d8d8, 0xa0a0a0], 30, 130, 800, 1.6);
      this.cameras.main.shake(250, 0.006);
      sound.gong();
    } else {
      this.floatText(e.x, e.y - 10, e.text, '#bbbbbb', 18);
      sound.rout();
    }
  }

  /** 매복 발동: 숨어 있던 복병이 튀어나왔다 사라진다 */
  private ambushPop(e: BattleEvent): void {
    const r = e.r ?? 80;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const x = e.x + Math.cos(a) * r * 0.85, y = e.y + Math.sin(a) * r * 0.85;
      const frame = soldierFrame(e.team, 0, 'infantry', 'attack', Math.cos(a) > 0 ? 'l' : 'r');
      const img = this.w(this.add.image(x, y, 'soldiers', frame).setDepth(9).setScale(0));
      this.tweens.add({
        targets: img,
        scale: 1.6,
        duration: 150,
        yoyo: false,
        onComplete: () => this.tweens.add({ targets: img, alpha: 0, delay: 700, duration: 400, onComplete: () => img.destroy() }),
      });
    }
    this.burst(e.x, e.y, 'dot', [0x9fe870, 0x5a9a40, 0xe8f0a0], 40, 150, 600, 1.4);
  }

  /** 기술 컷인: 위쪽에 무장 얼굴과 기술 이름이 잠깐 지나간다 */
  private queueCutin(sq: Squad, skill: string): void {
    if (this.cutins.length >= 2) return;
    this.cutins.push({ squad: sq, skill });
    if (!this.cutinBusy) this.nextCutin();
  }

  private nextCutin(): void {
    const c = this.cutins.shift();
    if (!c) {
      this.cutinBusy = false;
      return;
    }
    this.cutinBusy = true;
    const team = c.squad.team;
    const y = this.L.cutin.y;
    const fromX = team === 0 ? -260 : this.L.W + 260;
    const toX = team === 0 ? this.L.cutin.toL : this.L.cutin.toR;
    const bg = this.add.rectangle(0, 0, 420, 66, team === 0 ? 0x10284a : 0x4a1410, 0.9).setStrokeStyle(2, TEAM_COLOR[team]);
    const img = this.add.image(team === 0 ? -170 : 170, -4, 'generals', generalFrame(c.squad.general.id, team, this.squadSlot[c.squad.id], 'attack', team === 0 ? 'r' : 'l')).setScale(2.4);
    const t1 = this.add
      .text(team === 0 ? -120 : 120, -14, c.squad.name, { fontFamily: 'sans-serif', fontSize: '18px', fontStyle: 'bold', color: TEAM_CSS[team] })
      .setOrigin(team === 0 ? 0 : 1, 0.5);
    const t2 = this.add
      .text(team === 0 ? -120 : 120, 12, `「${c.skill}」`, { fontFamily: 'sans-serif', fontSize: '22px', fontStyle: 'bold', color: '#ffe680', stroke: '#000', strokeThickness: 3 })
      .setOrigin(team === 0 ? 0 : 1, 0.5);
    const box = this.u(this.add.container(fromX, y, [bg, img, t1, t2]));
    const sp = SPEEDS[this.speedIndex];
    this.tweens.add({
      targets: box,
      x: toX,
      duration: 180 / sp,
      ease: 'Cubic.easeOut',
      onComplete: () =>
        this.tweens.add({
          targets: box,
          alpha: 0,
          delay: 650 / sp,
          duration: 200 / sp,
          onComplete: () => {
            box.destroy();
            this.nextCutin();
          },
        }),
    });
  }

  private addFx(f: Omit<Fx, 'life' | 'max' | 'x2' | 'y2'> & { x2?: number; y2?: number }): void {
    this.fx.push({ x2: f.x, y2: f.y, ...f, life: 600, max: 600 } as Fx);
  }

  private drawFx(delta: number): void {
    const g = this.fxGfx;
    g.clear();
    for (const f of this.fx) {
      if (!this.paused) f.life -= delta * SPEEDS[this.speedIndex];
      const t = Math.max(0, f.life / f.max);
      if (f.kind === 'cone') {
        g.fillStyle(0xffffff, 0.35 * t);
        g.slice(f.x, f.y, f.r, f.ang - 1.05, f.ang + 1.05, false).fillPath();
        g.lineStyle(2, f.color, 0.9 * t);
        g.slice(f.x, f.y, f.r, f.ang - 1.05, f.ang + 1.05, false).strokePath();
      } else if (f.kind === 'ring') {
        g.lineStyle(3, f.color, 0.9 * t).strokeCircle(f.x, f.y, f.r * (1 - 0.6 * t));
      } else {
        g.lineStyle(5, 0xffffff, 0.8 * t).lineBetween(f.x, f.y, f.x2, f.y2);
      }
    }
    this.fx = this.fx.filter((f) => f.life > 0);
  }

  private floatText(x: number, y: number, text: string, color: string, size: number): void {
    const t = this.w(
      this.add
        .text(x, y, text, { fontFamily: 'sans-serif', fontSize: `${size}px`, fontStyle: 'bold', color, stroke: '#000000', strokeThickness: 4 })
        .setOrigin(0.5)
        .setDepth(11)
        .setScale((this.L.portrait ? 1.5 : 1) / this.cameras.main.zoom),
    );
    this.tweens.add({
      targets: t,
      y: y - 36 / this.cameras.main.zoom,
      alpha: 0,
      duration: 1600 / SPEEDS[this.speedIndex],
      ease: 'Cubic.easeIn',
      onComplete: () => t.destroy(),
    });
  }

  // ───────────────────────── 표시 ─────────────────────────

  private updateHud(): void {
    const b = this.battle;
    const fps = this.game.loop.actualFps;
    const sec = Math.floor(b.tick / SIM.TICK_RATE);
    const time = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    const [f0, f1] = this.options.armies.map((a) => FORMATIONS[a.formation].name);
    const modeLabel = this.mode === 'replay' ? ' ▶리플레이' : this.mode === 'spectate' ? ' 관전' : '';
    const limit = b.rules.timeLimitSec;
    const left = limit ? Math.max(0, limit - sec) : 0;
    const limitText = limit ? `  남은 시간 ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : '';
    this.hud.setText(
      `FPS ${fps.toFixed(0)}${fps >= 30 ? "✔" : "✘"} 계산 ${this.stepsPerSecond}회/초 ${this.stepMsAvg.toFixed(1)}ms\n${time}  ${f0} 대 ${f1}${modeLabel}${limitText}`,
    );
  }

  private showPanel(lines: string[], actions: [string, () => void][]): void {
    this.panel?.destroy();
    this.panelArgs = [lines, actions];
    const L = this.L;
    const fs = L.portrait ? 20 : 17;
    const text = this.add
      .text(0, 0, lines.join('\n'), {
        fontFamily: 'sans-serif',
        fontSize: `${fs}px`,
        color: '#ffffff',
        align: 'center',
        lineSpacing: 6,
        wordWrap: { width: L.panel.w - 40, useAdvancedWrap: true },
      })
      .setOrigin(0.5, 0);
    // 버튼: 가로는 한 줄, 세로는 두 줄
    const perRow = L.portrait ? 2 : actions.length;
    const bw = L.portrait ? 300 : 150, bh = L.portrait ? 64 : 50, gap = 12;
    const rows = Math.ceil(actions.length / perRow);
    const h = text.height + 70 + rows * (bh + gap);
    text.setY(-h / 2 + 24);
    const bg = this.add.rectangle(0, 0, L.panel.w, h, 0x000000, 0.9).setStrokeStyle(2, 0xffffff, 0.3);
    const items: Phaser.GameObjects.GameObject[] = [bg, text];
    actions.forEach(([name, fn], i) => {
      const row = Math.floor(i / perRow), col = i % perRow;
      const inRow = Math.min(perRow, actions.length - row * perRow);
      const total = inRow * bw + (inRow - 1) * gap;
      items.push(
        button(this, -total / 2 + col * (bw + gap) + bw / 2, h / 2 - 20 - (rows - row - 0.5) * (bh + gap), name, () => {
          sound.click();
          this.panelArgs = undefined;
          fn();
        }, { originX: 0.5, size: L.portrait ? 22 : 17, padX: L.portrait ? 30 : 14, bg: i === 0 ? BTN_ON : BTN_BG }),
      );
    });
    this.panel = this.u(this.add.container(L.panel.x, L.panel.y, items).setDepth(30));
  }

  private finish(): void {
    const b = this.battle;
    this.finished = true;
    this.aiming = null;
    this.hint.setVisible(false);
    const hash = b.hash();
    const sec = (b.tick / SIM.TICK_RATE).toFixed(1);
    const won = b.winner === 0;
    const title = b.winner === 2 ? '무승부' : this.mode === 'play' ? (won ? '승리!' : '패배…') : `${TEAM_NAME[b.winner]} 승리`;
    if (b.winner === 2 || (this.mode === 'play' && !won)) sound.defeat();
    else sound.victory();
    sound.playMusic('menu');

    let check = '';
    if (this.mode === 'replay' && game.last) {
      check = game.last.hash === hash ? '✔ 원래 전투와 결과 코드가 같습니다 (리플레이 정상)' : '✘ 원래 전투와 결과가 다릅니다!';
    } else {
      game.last = { options: this.options, log: [...b.commandLog], hash };
    }

    const used = [0, 1].map((t) => b.commandLog.filter((c) => c.team === t).length);
    const story = b.history.slice(this.L.portrait ? -3 : -4).map((e) => {
      const s = Math.floor(e.tick / SIM.TICK_RATE);
      return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} ${e.text}`;
    });
    const lines = [
      `【 ${title} 】`,
      b.winReason,
      `남은 병사 아군 ${b.activeSoldiers(0)} / 적 ${b.activeSoldiers(1)} · ${sec}초 · 전법 ${used[0]}회 / 적 ${used[1]}회`,
      '',
      ...story,
    ];

    // 캠페인: 경험치·보상 반영 → 결과 창에 표시
    const stage = this.campaignStage;
    if (stage) {
      const deployed = this.options.armies[0].generals;
      // 등용 조건: 대상 무장을 쓰러뜨리지 않고 승리
      const target = stage.capture ? b.squads.find((sq) => sq.team === 1 && sq.general.id === stage.capture!.general) : undefined;
      const captured = won && !!target && b.units[target.generalUnitId].hp > 0;
      const r = applyResult(stage, deployed, won, captured);
      game.report = r;
      lines.push('');
      lines.push(`경험치 +${r.exp[0]?.gain ?? 0} (출전 무장마다)`);
      const ups = r.exp.filter((e) => e.to > e.from).map((e) => `${e.name} Lv${e.from}→${e.to}`);
      if (ups.length) lines.push(`레벨 업! ${ups.join(', ')}`);
      if (r.tactics.length) lines.push(`새 병법서: ${r.tactics.map((t) => `「${TACTIC_BY_ID[t].name}」`).join(' ')}`);
      if (r.formations.length) lines.push(`새 진형: ${r.formations.map((f) => `「${FORMATIONS[f].name}」`).join(' ')}`);
      if (r.generals.length) lines.push(`무장 합류: ${r.generals.map((g) => generalById(g).name).join(', ')}${r.captured ? ' (등용 성공!)' : ''}`);
      if (stage.capture && won && !captured) lines.push(`등용 실패: ${stage.capture.text}`);
      lines.push('자동 저장되었습니다');
      const actions: [string, () => void][] = won
        ? [
            ['계속 ▶', () => this.afterWin(stage.id, r.captured)],
            ['리플레이', () => this.scene.restart({ mode: 'replay' })],
          ]
        : [
            ['다시 도전', () => this.scene.restart({ mode: 'play' })],
            ['배치 바꾸기', () => this.scene.start('deploy')],
            ['편성 바꾸기', () => this.scene.start('lineup')],
            ['지도로', () => this.scene.start('campaign')],
          ];
      this.time.delayedCall(600, () => this.showPanel(lines, actions));
      return;
    }

    lines.push('', `결과 코드 ${hash}`, ...(check ? [check] : []));
    const retry: [string, () => void] = [
      this.mode === 'spectate' ? '다시 관전' : '다시 싸우기',
      () => this.scene.restart({ mode: this.mode === 'spectate' ? 'spectate' : 'play' }),
    ];
    this.time.delayedCall(600, () =>
      this.showPanel(lines, [
        retry,
        ['배치 바꾸기', () => this.scene.start('deploy')],
        ['리플레이', () => this.scene.restart({ mode: 'replay' })],
        ['편성으로', () => this.scene.start('lineup')],
      ]),
    );
  }

  /** 캠페인 승리 후: 등용 이야기 → 전투 후 이야기 → 지도 */
  private afterWin(stageId: string, captured: boolean): void {
    if (captured) this.scene.start('story', { stageId, which: 'capture', next: 'campaign' });
    else if (!hasSeen(`${stageId}:post`)) this.scene.start('story', { stageId, which: 'post', next: 'campaign' });
    else this.scene.start('campaign');
  }
}
