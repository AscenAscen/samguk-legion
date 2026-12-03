// 편성 화면: 무장 5명을 고른다. 처음 고른 무장이 총대장.
// 자유 대전: 이름 있는 무장 9명 중에서 / 캠페인: 합류한 무장 + 무명 부장 5종 (레벨·경험치 표시)

import Phaser from 'phaser';
import { buildAtlases, generalFrame } from '../art/atlas';
import { sound } from '../audio/sound';
import { exp, expToNext, level, roster } from '../game/campaign';
import { availableFormations, game, newSeed, rollEnemy } from '../game/state';
import { ENEMY_LABELS, type EnemyMode } from '../sim/armies';
import { MAX_SOLDIERS_PER_SIDE } from '../sim/config';
import { FREE_GENERALS, TROOPS, generalById } from '../sim/data';
import { autoArrange } from '../sim/formations';
import { layout } from '../ui/layout';
import { BTN_BG, BTN_ON, button, label } from '../ui/widgets';

const SQUADS = 5;
const COUNTS = [100, 125, MAX_SOLDIERS_PER_SIDE];
const RECOMMENDED = ['zhugeliang', 'guanyu', 'zhangfei', 'zhaoyun', 'zhouyu'];

interface Card {
  id: string;
  bg: Phaser.GameObjects.Rectangle;
  badge: Phaser.GameObjects.Text;
}

export class LineupScene extends Phaser.Scene {
  private cards: Card[] = [];
  private summary!: Phaser.GameObjects.Text;
  private nextBtn!: Phaser.GameObjects.Text;
  private watchBtn?: Phaser.GameObjects.Text;
  private countBtns: Phaser.GameObjects.Text[] = [];
  private enemyBtns: Phaser.GameObjects.Text[] = [];
  private ids: string[] = [];
  private required: string[] = [];

  constructor() {
    super('lineup');
  }

  private get campaign(): boolean {
    return game.mode === 'campaign' && !!game.stage;
  }

  create(): void {
    buildAtlases(this);
    sound.playMusic('menu');
    this.input.on('pointerdown', () => sound.unlock());
    this.cards = [];
    this.countBtns = [];
    this.enemyBtns = [];
    this.watchBtn = undefined;
    const { W, H, portrait } = layout(this);

    // 고를 수 있는 무장과 지난번 편성
    if (this.campaign) {
      this.ids = roster();
      this.required = game.stage!.requires ?? [];
      game.picks = game.campaignPicks.filter((id) => this.ids.includes(id));
      for (const r of this.required) {
        if (game.picks.includes(r)) continue;
        if (game.picks.length >= SQUADS) game.picks.splice(game.picks.findIndex((p) => !this.required.includes(p)), 1);
        game.picks.push(r);
      }
      if (game.picks.length === 0) game.picks = this.ids.filter((id) => !id.startsWith('generic:')).slice(0, 3).concat(['generic:archer', 'generic:spear']).slice(0, SQUADS);
    } else {
      this.ids = FREE_GENERALS.map((g) => g.id);
      this.required = [];
      game.picks = game.freePicks.filter((id) => this.ids.includes(id));
    }

    this.add.rectangle(0, 0, W, H, 0x1a1d21).setOrigin(0);
    button(this, 12, 32, this.campaign ? '◀ 지도' : '◀ 처음 화면', () => this.scene.start(this.campaign ? 'campaign' : 'title'), { size: 16 });
    this.add.text(portrait ? 150 : 150, 32, this.campaign ? `편성 — ${game.stage!.name}` : '편성 — 자유 대전', {
      fontFamily: 'sans-serif',
      fontSize: portrait ? '24px' : '28px',
      fontStyle: 'bold',
      color: '#fff',
    }).setOrigin(0, 0.5);
    this.add
      .text(portrait ? 20 : W - 20, portrait ? 74 : 32, '무장 5명을 고르세요. 처음 고른 무장이 ★총대장 (쓰러지면 패배)', {
        fontFamily: 'sans-serif',
        fontSize: '15px',
        color: '#c8ccd4',
      })
      .setOrigin(portrait ? 0 : 1, 0.5);

    // 카드 격자: 가로 5열, 세로 3열
    const cols = portrait ? 3 : 5;
    const cw = portrait ? 224 : 244, ch = portrait ? 180 : 182;
    const gx = portrait ? 10 : 7, gy = portrait ? 10 : 8;
    const x0 = (W - (cols * cw + (cols - 1) * gx)) / 2;
    const y0 = portrait ? 100 : 62;
    this.ids.forEach((id, i) => {
      const g = generalById(id);
      const col = i % cols, row = Math.floor(i / cols);
      const x = x0 + col * (cw + gx), y = y0 + row * (ch + gy);
      const bg = this.add.rectangle(x, y, cw, ch, 0x262a31).setOrigin(0).setStrokeStyle(2, 0x3a3f47).setInteractive({ useHandCursor: true });
      bg.on('pointerdown', () => {
        sound.unlock();
        sound.click();
        this.toggle(id);
      });
      const t = TROOPS[g.troop];
      const big = portrait ? 1.2 : 1; // 세로 화면은 폰에서 작아 보이므로 글자를 키운다
      this.add.text(x + 12, y + 10, g.name, { fontFamily: 'sans-serif', fontSize: `${Math.round(24 * big)}px`, fontStyle: 'bold', color: '#fff' });
      this.add.text(x + 12, y + 44, `${g.faction} · ${t.symbol} ${t.name}`, { fontFamily: 'sans-serif', fontSize: `${Math.round(14 * big)}px`, color: '#c8ccd4' });
      this.add.text(x + 12, y + 68, `무력 ${g.war} 지력 ${g.int}\n통솔 ${g.lead} 체력 ${g.vit}`, {
        fontFamily: 'monospace',
        fontSize: `${Math.round(13 * big)}px`,
        color: '#e8e8e8',
        lineSpacing: 2,
      });
      this.add.text(x + 12, y + 110, g.skill ? `「${g.skill.name}」` : '기술 없음', { fontFamily: 'sans-serif', fontSize: `${Math.round(14 * big)}px`, color: '#ffd54a' });
      if (this.campaign) {
        const lv = level(id), e = exp(id), need = expToNext(lv);
        this.add.text(x + 12, y + ch - 30, `Lv ${lv}`, { fontFamily: 'sans-serif', fontSize: '15px', fontStyle: 'bold', color: '#9fe870' });
        const bar = this.add.graphics();
        bar.fillStyle(0x000000, 0.6).fillRect(x + 60, y + ch - 24, cw - 140, 6);
        bar.fillStyle(0x9fe870).fillRect(x + 60, y + ch - 24, lv >= 10 ? cw - 140 : ((cw - 140) * e) / need, 6);
        if (this.required.includes(id)) {
          this.add.text(x + cw - 10, y + ch - 30, '필수', { fontFamily: 'sans-serif', fontSize: '13px', color: '#1a1d21', backgroundColor: '#9fe870', padding: { x: 4, y: 1 } }).setOrigin(1, 0);
        }
      }
      this.add.image(x + cw - 40, y + (portrait ? 120 : 112), 'generals', generalFrame(id, 0, 0, 'walk0', 'r')).setScale(2.6);
      const badge = this.add
        .text(x + cw - 8, y + 8, '', { fontFamily: 'sans-serif', fontSize: '16px', fontStyle: 'bold', color: '#fff', backgroundColor: BTN_ON, padding: { x: 6, y: 3 } })
        .setOrigin(1, 0)
        .setVisible(false);
      this.cards.push({ id, bg, badge });
    });

    // 아래쪽
    const rows = Math.ceil(this.ids.length / cols);
    const yb = y0 + rows * (ch + gy) + (portrait ? 30 : 16);
    if (this.campaign) {
      const st = game.stage!;
      const n = Math.min(MAX_SOLDIERS_PER_SIDE, st.playerSoldiers ?? MAX_SOLDIERS_PER_SIDE);
      this.add.text(20, yb, `아군 병사 ${n}명 · 적 병사 ${st.enemy.soldiers}명\n특수 규칙: ${st.ruleText}`, {
        fontFamily: 'sans-serif',
        fontSize: portrait ? '20px' : '15px',
        color: '#ffd54a',
        wordWrap: { width: W - 40, useAdvancedWrap: true },
        lineSpacing: 4,
      }).setOrigin(0, 0.3);
    } else {
      label(this, 20, yb, '병사 (한쪽)', 16);
      COUNTS.forEach((n, i) =>
        this.countBtns.push(
          button(this, 120 + i * 62, yb, String(n), () => {
            game.perSide = n;
            this.refresh();
          }),
        ),
      );
      const ex = portrait ? 20 : 330;
      const ey = portrait ? yb + 56 : yb;
      label(this, ex, ey, '적 편성', 16);
      (['rest', 'random'] as EnemyMode[]).forEach((m, i) =>
        this.enemyBtns.push(
          button(this, ex + 70 + i * 120, ey, ENEMY_LABELS[m], () => {
            game.enemyMode = m;
            this.refresh();
          }),
        ),
      );
    }

    this.summary = this.add.text(20, portrait ? H - 190 : H - 112, '', {
      fontFamily: 'sans-serif',
      fontSize: portrait ? '22px' : '18px',
      color: '#fff',
      wordWrap: { width: W - 40, useAdvancedWrap: true },
    });
    const by = H - 46;
    button(this, 20, by, '추천 편성', () => {
      game.picks = this.campaign ? this.recommendCampaign() : [...RECOMMENDED];
      this.refresh();
    });
    button(this, 132, by, '초기화', () => {
      game.picks = [...this.required];
      this.refresh();
    });
    if (!this.campaign) this.watchBtn = button(this, portrait ? 222 : W - 260, by, '관전', () => this.go('spectate'));
    this.nextBtn = button(this, W - 20, by, '다음: 배치 ▶', () => this.go('deploy'), { size: 22, originX: 1, padX: 18, padY: 12 });

    this.refresh();
  }

  /** 캠페인 추천: 필수 무장 → 레벨 높은 이름 있는 무장 → 무명 궁병·창병 */
  private recommendCampaign(): string[] {
    const named = this.ids.filter((id) => !id.startsWith('generic:')).sort((a, b) => level(b) - level(a) || generalById(b).lead - generalById(a).lead);
    const out = [...this.required];
    for (const id of [...named, 'generic:archer', 'generic:spear', 'generic:infantry', 'generic:cavalry', 'generic:strategist']) {
      if (out.length >= SQUADS) break;
      if (!out.includes(id)) out.push(id);
    }
    // 통솔이 가장 높은 무장을 총대장으로
    out.sort((a, b) => generalById(b).lead - generalById(a).lead);
    return out;
  }

  private toggle(id: string): void {
    const i = game.picks.indexOf(id);
    if (i >= 0) {
      if (this.required.includes(id)) {
        this.summary.setText(`${generalById(id).name}은(는) 이번 전투에 꼭 출전해야 합니다`);
        return;
      }
      game.picks.splice(i, 1);
    } else if (game.picks.length < SQUADS) game.picks.push(id);
    this.refresh();
  }

  private refresh(): void {
    for (const c of this.cards) {
      const i = game.picks.indexOf(c.id);
      c.bg.setStrokeStyle(i >= 0 ? 4 : 2, i === 0 ? 0xffd54a : i > 0 ? 0x4a90ff : 0x3a3f47);
      c.bg.setFillStyle(i >= 0 ? 0x2c3546 : 0x262a31);
      c.badge.setVisible(i >= 0).setText(i === 0 ? '★ 총대장' : `${i + 1}`);
      c.badge.setBackgroundColor(i === 0 ? '#b8860b' : BTN_ON);
    }
    this.countBtns.forEach((b, i) => b.setBackgroundColor(COUNTS[i] === game.perSide ? BTN_ON : BTN_BG));
    this.enemyBtns.forEach((b, i) => b.setBackgroundColor(['rest', 'random'][i] === game.enemyMode ? BTN_ON : BTN_BG));
    const names = game.picks.map((id, i) => `${i === 0 ? '★' : ''}${generalById(id).name}${this.campaign ? ` Lv${level(id)}` : ''}`);
    this.summary.setText(`선택 ${game.picks.length}/${SQUADS}: ${names.join(', ') || '(카드를 눌러 고르세요)'}`);
    const ready = game.picks.length === SQUADS;
    this.nextBtn.setAlpha(ready ? 1 : 0.4).setBackgroundColor(ready ? BTN_ON : BTN_BG);
    this.watchBtn?.setAlpha(ready ? 1 : 0.4);
  }

  private go(where: 'deploy' | 'spectate'): void {
    if (game.picks.length !== SQUADS) {
      this.summary.setText(`무장 ${SQUADS}명을 골라야 합니다 (지금 ${game.picks.length}명)`);
      return;
    }
    if (this.campaign) game.campaignPicks = [...game.picks];
    else game.freePicks = [...game.picks];
    game.seed = newSeed();
    // 캠페인은 배운 진형만 쓸 수 있다. 지금 진형을 아직 못 쓰면 첫 진형으로
    const forms = availableFormations();
    if (forms && !forms.includes(game.formation)) game.formation = forms[0];
    game.cells = autoArrange(game.picks, game.formation);
    rollEnemy();
    if (where === 'deploy') this.scene.start('deploy');
    else this.scene.start('battle', { mode: 'spectate' });
  }
}
