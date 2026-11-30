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
