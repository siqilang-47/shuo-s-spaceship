/**
 * 浏览器规定：用户点一下之前，网页不能出声。
 * 开场「点击任意处」时调用 unlockAudio()，之后所有声音都能正常播放。
 */
let ctx: AudioContext | null = null;

export function unlockAudio(): void {
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ctx ??= new Ctor();
    void ctx.resume();

    // 播一段极短的静音，Safari 需要这一步才算真正解锁
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch (err) {
    console.warn('[声音] 音频解锁失败，之后的声音可能放不出来：', err);
  }
}

/** 之后需要自己处理声音的模块可以用这个 */
export function getAudioContext(): AudioContext | null {
  return ctx;
}

// ------------------------------------------------------------ 同一时间只放一个声音

/**
 * 会出声的东西（电脑视频、以后的黑胶唱片机、小蛙语音……）开始放之前互相打个招呼，
 * 避免两个声音叠在一起：
 *
 *   const stop = registerPlayer('computer-video', () => video.pause()); // 打开时登记“怎么让我停下”
 *   pauseOthers('computer-video');                                     // 我要开始放了，其他人先停
 *   stop();                                                            // 关掉时取消登记
 */
const players = new Map<string, () => void>();

/** 登记一个会出声的东西，以及让它暂停的方法。返回“取消登记”的函数 */
export function registerPlayer(id: string, pause: () => void): () => void {
  players.set(id, pause);
  return () => {
    if (players.get(id) === pause) players.delete(id);
  };
}

/** 让除了 id 以外所有登记过的声音都暂停 */
export function pauseOthers(id: string): void {
  for (const [other, pause] of players) {
    if (other === id) continue;
    try {
      pause();
    } catch (err) {
      console.warn(`[声音] 暂停「${other}」时出错：`, err);
    }
  }
}
