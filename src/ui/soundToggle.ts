import { isMuted, onMuteChange, setMuted } from '../state/sound';

/**
 * 右上角的小喇叭：点一下全站静音，再点一下恢复。状态存在浏览器里（声音管家负责），下次打开还记得。
 * 登船后才出现，在哪个视角、打开哪个物件都看得到。
 */
const SPEAKER = '<path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor" stroke="none"/>';
const WAVES = '<path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18 6.5a7.5 7.5 0 0 1 0 11"/>';
const CROSS = '<path d="M16 9.5l5 5M21 9.5l-5 5"/>';

export function mountSoundToggle(): void {
  if (document.querySelector('.sound-toggle')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sound-toggle';
  const render = (muted: boolean) => {
    btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${SPEAKER}${muted ? CROSS : WAVES}</svg>`;
    btn.setAttribute('aria-label', muted ? '打开声音' : '静音');
    btn.setAttribute('aria-pressed', String(muted));
    btn.classList.toggle('is-muted', muted);
  };
  render(isMuted());
  onMuteChange(render);
  btn.addEventListener('click', () => setMuted(!isMuted()));
  document.body.appendChild(btn);
  requestAnimationFrame(() => btn.classList.add('on'));
}
