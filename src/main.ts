import Phaser from 'phaser';
import { BattleScene } from './scenes/BattleScene';
import { CampaignScene } from './scenes/CampaignScene';
import { DeployScene } from './scenes/DeployScene';
import { LineupScene } from './scenes/LineupScene';
import { StoryScene } from './scenes/StoryScene';
import { TitleScene } from './scenes/TitleScene';
import { LANDSCAPE, portraitSize, watchOrientation, windowIsPortrait } from './ui/layout';

// 처음 켤 때 창 모양에 맞춰 가로(1280×720) 또는 세로(720×1280~1560)로 시작
const size = windowIsPortrait() ? portraitSize() : LANDSCAPE;

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#15171a',
  pixelArt: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: size.w,
    height: size.h,
  },
  // 처음 화면 → (캠페인 지도 → 이야기) → 편성 → 배치 → 전투
  scene: [TitleScene, CampaignScene, StoryScene, LineupScene, DeployScene, BattleScene],
});

// 폰을 돌리면 가로↔세로 화면을 바꾼다
watchOrientation(game);
