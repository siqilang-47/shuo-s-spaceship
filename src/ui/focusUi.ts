/**
 * 聚焦态的界面：左上角「返回飞船」按钮、四周变暗虚化、模块的界面层，
 * 以及平时鼠标悬停时跟着光标的物件名字。
 */
const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

export class FocusUi {
  private readonly shipUi = $('#ship-ui');
  private readonly focusUi = $('#focus-ui');
  private readonly vignette = $('.focus-vignette');
  private readonly layer = $('#module-layer');
  private readonly backBtn = $<HTMLButtonElement>('.back-button');
  private readonly hoverName = $('.hover-name');
  private readonly stageEl = $('#stage');

  onBack(handler: () => void): void {
    this.backBtn.addEventListener('click', handler);
  }

  /**
   * 进入聚焦：箭头和底部名字隐藏，出现返回按钮。
   * mode：'dim' 四周变暗虚化；'clear' 不加遮罩（驾驶舱窗，要满屏星空）
   */
  enterFocus(mode: 'dim' | 'clear'): void {
    this.hideHover();
    this.shipUi.classList.add('is-focused');
    this.focusUi.hidden = false;
    this.vignette.classList.toggle('on', mode === 'dim');
    // 下一帧再加 class，淡入动画才会生效
    requestAnimationFrame(() => this.focusUi.classList.add('on'));
  }

  /** 开始退回：返回按钮和遮罩淡出 */
  exitFocus(): void {
    this.focusUi.classList.remove('on');
    this.vignette.classList.remove('on');
  }

  /** 镜头完全退回后：箭头和底部名字重新出现 */
  showShipControls(): void {
    this.shipUi.classList.remove('is-focused');
    if (!this.focusUi.classList.contains('on')) this.focusUi.hidden = true;
  }

  /** 给模块准备一个空的界面容器 */
  createModuleRoot(): HTMLElement {
    const root = document.createElement('div');
    root.className = 'module-root';
    this.layer.appendChild(root);
    requestAnimationFrame(() => root.classList.add('on'));
    return root;
  }

  /** 模块界面淡出后删掉 */
  removeModuleRoot(root: HTMLElement): void {
    root.classList.remove('on');
    root.style.pointerEvents = 'none';
    window.setTimeout(() => root.remove(), 300);
  }

  /** 悬停：光标变手型，旁边显示名字 */
  showHover(name: string, x: number, y: number): void {
    this.stageEl.style.cursor = 'pointer';
    this.hoverName.textContent = name;
    this.hoverName.hidden = !name; // 名字为空：只变小手（隐藏彩蛋）
    this.hoverName.style.transform = `translate(${x + 16}px, ${y + 14}px)`;
  }

  hideHover(): void {
    this.stageEl.style.cursor = '';
    this.hoverName.hidden = true;
  }
}
