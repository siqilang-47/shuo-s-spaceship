import { attachMusic, pauseMusic } from '../../state/sound';

/**
 * 影视播放器（PRD 4.3.1）：电脑桌面上弹出的小窗口。
 * - 标题栏左上角三个圆点（红点 = 关闭），中间是标题
 * - 打开就自动播放（有声音）；底部有 播放/暂停、重播、进度条
 * - 视频交给声音管家（src/state/sound.ts）：打开时如果唱片在放，先暂停唱片；小蛙说话时视频音量自动压低
 * - 关掉窗口（或关掉整个电脑）时视频停止
 */
export interface PlayerOptions {
  src: string;
  poster?: string;
  title: string;
  /** 窗口被关掉时通知桌面 */
  onClose?: () => void;
}

const SOUND_ID = 'computer-video';
const TAG = '[电脑·影视]';

const ICON = {
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="7" y="5.5" width="3.6" height="13" rx="1" fill="currentColor" stroke="none"/><rect x="13.4" y="5.5" width="3.6" height="13" rx="1" fill="currentColor" stroke="none"/>',
  replay: '<path d="M5 12a7 7 0 1 0 2.2-5.1"/><path d="M5 4.5V9h4.5"/>',
};

export class VideoPlayer {
  readonly el: HTMLElement;
  private readonly video: HTMLVideoElement;
  private readonly playBtn: HTMLButtonElement;
  private readonly bar: HTMLInputElement;
  private readonly time: HTMLElement;
  private readonly unregister: () => void;
  private readonly abort = new AbortController();
  private seeking = false;
  private closed = false;

  constructor(parent: HTMLElement, private readonly opt: PlayerOptions) {
    this.el = div('pc-window');
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', opt.title);

    // 标题栏：红 / 黄 / 绿三个圆点 + 标题
    const titlebar = div('pc-titlebar');
    const dots = div('pc-dots');
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'pc-dot pc-dot-red';
    close.setAttribute('aria-label', '关闭窗口');
    const yellow = div('pc-dot pc-dot-yellow');
    const green = div('pc-dot pc-dot-green');
    dots.append(close, yellow, green);
    const title = div('pc-title');
    title.textContent = opt.title;
    titlebar.append(dots, title);

    // 画面
    const body = div('pc-video-wrap');
    this.video = document.createElement('video');
    this.video.className = 'pc-video';
    this.video.src = opt.src;
    if (opt.poster) this.video.poster = opt.poster;
    this.video.playsInline = true; // 手机上不要自动全屏
    this.video.preload = 'auto';
    body.appendChild(this.video);

    // 控制条
    const controls = div('pc-controls');
    this.playBtn = iconButton('播放', ICON.play);
    const replay = iconButton('重播', ICON.replay);
    this.bar = document.createElement('input');
    this.bar.type = 'range';
    this.bar.className = 'pc-progress';
    this.bar.min = '0';
    this.bar.max = '1000';
    this.bar.value = '0';
    this.bar.setAttribute('aria-label', '播放进度');
    this.time = div('pc-time');
    this.time.textContent = '0:00 / 0:00';
    controls.append(this.playBtn, replay, this.bar, this.time);

    this.el.append(titlebar, body, controls);
    parent.appendChild(this.el);

    this.unregister = attachMusic(SOUND_ID, this.video);

    const signal = this.abort.signal;
    close.addEventListener('click', () => this.close(), { signal });
    this.playBtn.addEventListener('click', () => this.toggle(), { signal });
    body.addEventListener('click', () => this.toggle(), { signal });
    replay.addEventListener(
      'click',
      () => {
        this.video.currentTime = 0;
        void this.play();
      },
      { signal },
    );
    this.bar.addEventListener('input', () => {
      this.seeking = true;
      if (this.video.duration) this.video.currentTime = (Number(this.bar.value) / 1000) * this.video.duration;
      this.updateTime();
    }, { signal });
    this.bar.addEventListener('change', () => (this.seeking = false), { signal });
    for (const type of ['play', 'pause', 'ended']) this.video.addEventListener(type, () => this.updateButton(), { signal });
    this.video.addEventListener('timeupdate', () => this.updateTime(), { signal });
    this.video.addEventListener('loadedmetadata', () => this.updateTime(), { signal });
    this.video.addEventListener(
      'error',
      () => {
        console.warn(`${TAG} 视频读不到或格式不支持：${opt.src}（请用 H.264 编码的 mp4）`);
        body.classList.add('is-error');
        body.dataset.msg = '视频暂时放不了';
      },
      { signal },
    );
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === ' ' && !(e.target instanceof HTMLInputElement)) {
          e.preventDefault();
          this.toggle();
        }
      },
      { signal },
    );

    // 打开就播（这一下是用户点图标触发的，浏览器允许带声音自动播放）
    void this.play();
  }

  get isOpen(): boolean {
    return !this.closed;
  }

  /** 停止播放并关掉窗口 */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.video.pause();
    this.video.removeAttribute('src'); // 释放视频，停止继续下载
    this.video.load();
    this.abort.abort();
    this.unregister();
    this.el.classList.add('is-closing');
    window.setTimeout(() => this.el.remove(), 180);
    this.opt.onClose?.();
  }

  private async play(): Promise<void> {
    pauseMusic(SOUND_ID); // 唱片还在放的话先停下（视频真正开始播时管家也会再确认一次）
    try {
      await this.video.play();
    } catch (err) {
      // 极少数浏览器不允许带声音自动播放：停在第一帧，点一下播放按钮就好
      console.info(`${TAG} 浏览器没让自动播放，点播放按钮即可：`, err);
    }
  }

  private toggle(): void {
    if (this.video.paused || this.video.ended) void this.play();
    else this.video.pause();
  }

  private updateButton(): void {
    const playing = !this.video.paused && !this.video.ended;
    this.playBtn.innerHTML = svg(playing ? ICON.pause : ICON.play);
    this.playBtn.setAttribute('aria-label', playing ? '暂停' : '播放');
  }

  private updateTime(): void {
    const d = this.video.duration || 0;
    const t = this.video.currentTime || 0;
    if (!this.seeking && d) this.bar.value = String(Math.round((t / d) * 1000));
    this.bar.style.setProperty('--p', `${d ? (t / d) * 100 : 0}%`);
    this.time.textContent = `${clock(t)} / ${clock(d)}`;
  }
}

function div(className: string): HTMLElement {
  const e = document.createElement('div');
  e.className = className;
  return e;
}

function svg(path: string): string {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
}

function iconButton(label: string, path: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'pc-ctrl';
  b.setAttribute('aria-label', label);
  b.innerHTML = svg(path);
  return b;
}

function clock(sec: number): string {
  if (!Number.isFinite(sec)) return '0:00';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
