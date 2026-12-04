import type * as THREE from 'three';
import type { PlacedObject } from '../../scene/shipRoom';
import type { FocusModule } from '../types';
import { TAG, readAlbums, type Album } from './albums';
import { RecordDeck } from './deck';
import { RecordShop3D } from './scene3d';
import { currentTvWall } from '../frog/tvwall';
import { NowPlaying, PlayerView, ShelfView, type TapTarget } from './ui';
import './recordshop.css';

// 别的模块（黑化剧情）要知道「开始播放一首」、唱片机现在的状态
export { currentDeck, onTrackStart } from './deck';

/**
 * recordshop 模块：飞船左墙的音乐买手店角落（PRD 4.5）。
 *   专辑柜 album-shelf     点它：镜头把专辑柜和上面的唱片机一起框进来
 *     → 鼠标移到柜子里某张专辑上，它往前探出、放大预览，头顶显示专辑名
 *     → 按住拖到唱片机上松手（手机上：点专辑，再点唱片机）就开始放：唱片转、唱臂落下、标签贴上封面
 *     → 点唱片机 = 暂停 / 继续；拖另一张上去 = 换歌；一首放完就停，唱臂抬起
 *   黑胶唱片机 record-player 点它：镜头推近唱片机，点唱片机 = 暂停 / 继续（这里不出现专辑）
 *     → 离开这面墙歌也继续放，屏幕左下角有「正在播放」小条和暂停按钮
 *   小蛙店长              住在左边电视墙的屏幕里，归 frog 模块管（src/modules/frog）；这里推近时也能点电视墙
 *   信件和信箱 mailbox     能点：晃一下、有时掉信（src/modules/mailbox，不归这里管）
 *
 * 加新专辑：封面和音频放进 public/assets/albums/，再在 public/content/albums.json 里按顺序加一条。
 * 声音统一走 src/state/sound.ts（声音管家）。
 */

interface Shop {
  albums: Album[];
  deck: RecordDeck;
  scene: RecordShop3D;
  now: NowPlaying;
  frog: TapTarget;
}

let shop: Shop | null = null;
let view: ShelfView | PlayerView | null = null;

/**
 * 飞船场景建好以后调用一次（main.ts 里）：在专辑柜上摆专辑、给唱片机装上唱片和唱臂、
 * 准备左下角的「正在播放」小条。出错只在控制台提示，飞船照常能用。
 */
export function attachRecordshop(objects: PlacedObject[], camera: THREE.Camera): void {
  try {
    const albums = readAlbums();
    const deck = new RecordDeck();
    const scene = new RecordShop3D(objects, camera, albums);
    const now = new NowPlaying(deck);
    deck.onChange(({ album, status }) => {
      scene.setSpinning(status === 'playing');
      scene.setArm(status === 'playing' || status === 'paused' ? 'play' : 'rest');
      scene.setLabel(album);
      scene.pullOut(album && status !== 'empty' ? album.index : -1);
    });
    // 推近专辑柜 / 唱片机时，旁边的电视墙也能点：交给 frog 模块的小蛙说话
    const frog: TapTarget = {
      hit: (x, y) => currentTvWall()?.hit(x, y) ?? false,
      tap: (x, y) => currentTvWall()?.tapAt(x, y),
    };
    shop = { albums, deck, scene, now, frog };
  } catch (err) {
    console.error(`${TAG} 唱片架、唱片机没能准备好，点了只会显示提示：`, err);
  }
}

const module: FocusModule = {
  open(ctx) {
    if (!shop) {
      const card = document.createElement('div');
      card.className = 'placeholder-card placeholder-center';
      card.textContent = '唱片机暂时用不了';
      ctx.container.appendChild(card);
      return;
    }
    if (shop.albums.length === 0) {
      const card = document.createElement('div');
      card.className = 'placeholder-card placeholder-center';
      card.textContent = '专辑还没放进来';
      ctx.container.appendChild(card);
      return;
    }
    view =
      ctx.objectId === 'record-player'
        ? new PlayerView(ctx.container, shop.deck, shop.scene, shop.frog)
        : new ShelfView(ctx.container, shop.albums, shop.deck, shop.scene, shop.frog);
    shop.now.setSuppressed(true);
  },
  close() {
    // 歌不停：离开这面墙也继续放。只收起推近界面，左下角的小条重新出来
    view?.destroy();
    view = null;
    shop?.now.setSuppressed(false);
  },
};

export default module;
