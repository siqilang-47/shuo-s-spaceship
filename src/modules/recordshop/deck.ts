import { attachMusic } from '../../state/sound';
import { TAG, type Album } from './albums';

/**
 * 唱片机的“放歌”部分（不管画面）：现在放的是哪张、在放还是停了。
 * 声音交给全站声音管家（src/state/sound.ts）：开视频时唱片自动暂停，小蛙说话时音量自动压低。
 * 在 attachMusic 里登记的 id 是 'record'（电视墙的小蛙用 musicLevel('record') 量节拍）。
 * 离开这面墙、转到别的视角，歌照样放。
 *
 * 状态：
 *   empty    唱片机上还没有专辑
 *   silent   放了一张还没有音频的专辑（「这张还在路上」），不出声
 *   playing  在放
 *   paused   暂停了（点唱片机、点左下角按钮，或者开了电脑视频）
 *   ended    一首放完了，唱臂抬起来
 */
export type DeckStatus = 'empty' | 'silent' | 'playing' | 'paused' | 'ended';

export interface DeckState {
  album: Album | null;
  status: DeckStatus;
}

/** 飞船里那台唱片机（别的模块想知道“唱片在不在放”时用，比如电视墙里的小蛙跟着跳）；还没建好时是 null */
let current: RecordDeck | null = null;
export function currentDeck(): RecordDeck | null {
  return current;
}

/**
 * 「开始播放一首」事件（黑化剧情按它计数，PRD 4.8）：
 *   算：放上一张有音频的专辑（换新的、重新放同一张都算）、放完以后再点一下从头放
 *   不算：暂停后继续、放上没有音频的专辑、浏览器没让出声
 * 真的响起来（audio 的 playing 事件）那一刻才通知。返回取消监听的函数
 */
const trackStartListeners = new Set<(album: Album) => void>();
export function onTrackStart(fn: (album: Album) => void): () => void {
  trackStartListeners.add(fn);
  return () => trackStartListeners.delete(fn);
}

export class RecordDeck {
  private readonly audio = new Audio();
  private album: Album | null = null;
  private status: DeckStatus = 'empty';
  private readonly listeners = new Set<(s: DeckState) => void>();
  /** 这次 play 是不是「从头开始一首」（不是暂停后继续） */
  private freshStart = false;

  constructor() {
    current = this;
    this.audio.preload = 'auto';
    attachMusic('record', this.audio);
    this.audio.addEventListener('playing', () => {
      this.set('playing');
      if (this.freshStart && this.album) {
        this.freshStart = false;
        const album = this.album;
        for (const fn of trackStartListeners) {
          try {
            fn(album);
          } catch (err) {
            console.error(`${TAG} 「开始播放」的监听出错了：`, err);
          }
        }
      }
    });
    this.audio.addEventListener('pause', () => {
      // 换专辑时旧的“暂停”消息会晚一点到，那时新歌已经在放了（paused 是 false），不理它
      if (this.status === 'playing' && this.audio.paused && !this.audio.ended) this.set('paused');
    });
    this.audio.addEventListener('ended', () => this.set('ended'));
    this.audio.addEventListener('error', () => {
      if (!this.album?.audioUrl || !this.audio.getAttribute('src')) return;
      console.warn(`${TAG} 「${this.album.fullTitle}」的音频读不到或格式不支持：${this.album.audioUrl}（请用 mp3）`);
      this.set('silent');
    });
  }

  get state(): DeckState {
    return { album: this.album, status: this.status };
  }

  /** 状态一变就通知（画面、左下角小条都靠它更新）。返回取消监听的函数 */
  onChange(fn: (s: DeckState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** 把一张专辑放上唱片机：有音频就从头开始放，没有就只放上去、不出声 */
  put(album: Album): void {
    this.album = album;
    this.audio.pause();
    if (!album.audioUrl) {
      this.audio.removeAttribute('src');
      this.audio.load();
      this.set('silent');
      return;
    }
    this.audio.src = album.audioUrl;
    this.audio.currentTime = 0;
    this.freshStart = true;
    this.play();
  }

  /** 暂停 / 继续（放完了就从头再放一遍） */
  toggle(): void {
    if (this.status === 'playing') this.audio.pause();
    else if (this.status === 'paused' || this.status === 'ended') this.play();
  }

  private play(): void {
    if (this.status === 'ended') {
      this.audio.currentTime = 0;
      this.freshStart = true; // 放完再放 = 又开始一首
    }
    // 先把状态设成“在放”，画面马上有反应（唱片转起来、唱臂落下）；真放不出来再改回暂停
    this.set('playing');
    this.audio.play().catch((err) => {
      if ((err as DOMException)?.name === 'AbortError') return; // 换了一张专辑，上一次的播放被打断，正常
      console.info(`${TAG} 浏览器没让播放，点一下唱片机再试试：`, err);
      this.freshStart = false;
      if (this.status === 'playing') this.set('paused');
    });
  }

  private set(status: DeckStatus): void {
    this.status = status;
    const s = this.state;
    for (const fn of this.listeners) fn(s);
  }
}
