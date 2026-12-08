import type { AppState } from '../core/StateMachine';

export interface OverlayCallbacks {
  onStartTap: (clientX: number, clientY: number) => void;
  onToggleMute: () => void;
}

export class OverlayUI {
  private readonly root: HTMLElement;
  private readonly idleLayer: HTMLDivElement;
  private readonly rippleLayer: HTMLDivElement;
  private readonly footerLayer: HTMLDivElement;
  private readonly gestureHint: HTMLDivElement;
  private readonly muteButton: HTMLButtonElement;
  private readonly callbacks: OverlayCallbacks;

  private started = false;
  private hintDismissed = false;

  constructor(root: HTMLElement, callbacks: OverlayCallbacks) {
    this.root = root;
    this.callbacks = callbacks;

    // 1. Tap light-ripple layer
    this.rippleLayer = document.createElement('div');
    this.rippleLayer.className = 'tap-ripple-layer';

    // 2. IDLE screen full-viewport trigger + breathing champagne halo
    this.idleLayer = document.createElement('div');
    this.idleLayer.className = 'idle-layer';
    this.idleLayer.id = 'idle-trigger';
    this.idleLayer.setAttribute('role', 'button');
    this.idleLayer.setAttribute('tabindex', '0');
    this.idleLayer.setAttribute('aria-label', '轻点屏幕，点亮你的圣诞夜');

    const idleCenter = document.createElement('div');
    idleCenter.className = 'idle-center';

    const haloWrap = document.createElement('div');
    haloWrap.className = 'idle-halo-wrap';
    haloWrap.innerHTML = `
      <span class="idle-halo-ring idle-halo-ring--outer"></span>
      <span class="idle-halo-ring idle-halo-ring--inner"></span>
      <span class="idle-halo-core">
        <svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true">
          <path d="M16 2 L18.4 13.6 L30 16 L18.4 18.4 L16 30 L13.6 18.4 L2 16 L13.6 13.6 Z" fill="currentColor" />
        </svg>
      </span>
    `;

    const promptText = document.createElement('p');
    promptText.className = 'idle-prompt';
    promptText.textContent = '轻点屏幕，点亮你的圣诞夜';

    const subPrompt = document.createElement('p');
    subPrompt.className = 'idle-subprompt';
    subPrompt.textContent = 'TAP TO LIGHT UP THE WINTER NIGHT';

    idleCenter.append(haloWrap, promptText, subPrompt);
    this.idleLayer.appendChild(idleCenter);

    // 3. Minimalist top-right audio button (hidden in IDLE, fades in once lit)
    this.muteButton = document.createElement('button');
    this.muteButton.type = 'button';
    this.muteButton.id = 'audio-toggle-btn';
    this.muteButton.className = 'audio-toggle-btn';
    this.muteButton.setAttribute('aria-label', '切换背景音乐静音');
    this.renderMuteIcon(false);

    // 4. Bottom editorial title & one-time gesture hint
    this.footerLayer = document.createElement('div');
    this.footerLayer.className = 'footer-layer';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'hero-title-wrap';

    const titleEl = document.createElement('h1');
    titleEl.className = 'hero-title';
    titleEl.textContent = 'Merry Christmas';

    const ornamentLine = document.createElement('div');
    ornamentLine.className = 'hero-subtitle-line';
    ornamentLine.innerHTML = `<span class="hairline"></span><span class="hero-year">2026 · WINTER MEMORIES</span><span class="hairline"></span>`;

    titleWrap.append(titleEl, ornamentLine);

    this.gestureHint = document.createElement('div');
    this.gestureHint.className = 'gesture-hint';
    this.gestureHint.textContent = '滑动 360° 旋转 · 轻点照片放大';

    this.footerLayer.append(this.gestureHint, titleWrap);

    this.root.append(this.rippleLayer, this.idleLayer, this.muteButton, this.footerLayer);

    // Synchronous touch/click listeners for guaranteed iOS WeChat audio unlock
    this.idleLayer.addEventListener('touchend', this.handleTouchStartTrigger, { passive: false });
    this.idleLayer.addEventListener('click', this.handleClickStartTrigger);
    this.idleLayer.addEventListener('keydown', this.handleKeyStartTrigger);
    this.muteButton.addEventListener('click', this.handleMuteClick);
  }

  public setState(state: AppState): void {
    this.idleLayer.classList.toggle('is-hidden', state !== 'IDLE');
    this.muteButton.classList.toggle('is-visible', state !== 'IDLE');
    this.muteButton.classList.toggle('is-dimmed', state === 'PHOTO_FOCUSED');

    const showTitle = state === 'IGNITING' || state === 'EXPLORING';
    this.footerLayer.classList.toggle('is-visible', showTitle);

    const showHint = state === 'EXPLORING' && !this.hintDismissed;
    this.gestureHint.classList.toggle('is-visible', showHint);
  }

  public dismissGestureHintPermanently(): void {
    if (this.hintDismissed) return;
    this.hintDismissed = true;
    this.gestureHint.classList.remove('is-visible');
    this.gestureHint.classList.add('is-dismissed');
  }

  public setMuted(muted: boolean): void {
    this.muteButton.classList.toggle('is-muted', muted);
    this.renderMuteIcon(muted);
  }

  public spawnTapRipple(x: number, y: number): void {
    const wave = document.createElement('span');
    wave.className = 'tap-ripple-ring';
    wave.style.left = `${x}px`;
    wave.style.top = `${y}px`;
    this.rippleLayer.appendChild(wave);
    window.setTimeout(() => wave.remove(), 1100);
  }

  private renderMuteIcon(muted: boolean): void {
    if (muted) {
      this.muteButton.innerHTML = `
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M11 5L6 9H3v6h3l5 4V5z"></path>
          <line x1="22" y1="9" x2="16" y2="15"></line>
          <line x1="16" y1="9" x2="22" y2="15"></line>
        </svg>
      `;
    } else {
      this.muteButton.innerHTML = `
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M11 5L6 9H3v6h3l5 4V5z"></path>
          <path d="M15.5 8.5a5 5 0 0 1 0 7"></path>
          <path d="M18.8 5.8a8.8 8.8 0 0 1 0 12.4"></path>
        </svg>
      `;
    }
  }

  private triggerStart(x: number, y: number): void {
    if (this.started) return;
    this.started = true;
    this.spawnTapRipple(x, y);
    this.callbacks.onStartTap(x, y);
  }

  private readonly handleTouchStartTrigger = (e: TouchEvent): void => {
    if (this.started) return;
    e.preventDefault();
    const touch = e.changedTouches[0];
    const x = touch ? touch.clientX : window.innerWidth * 0.5;
    const y = touch ? touch.clientY : window.innerHeight * 0.5;
    this.triggerStart(x, y);
  };

  private readonly handleClickStartTrigger = (e: MouseEvent): void => {
    if (this.started) return;
    this.triggerStart(e.clientX || window.innerWidth * 0.5, e.clientY || window.innerHeight * 0.5);
  };

  private readonly handleKeyStartTrigger = (e: KeyboardEvent): void => {
    if (this.started) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.triggerStart(window.innerWidth * 0.5, window.innerHeight * 0.5);
    }
  };

  private readonly handleMuteClick = (e: MouseEvent): void => {
    e.stopPropagation();
    this.callbacks.onToggleMute();
  };

  public dispose(): void {
    this.idleLayer.removeEventListener('touchend', this.handleTouchStartTrigger);
    this.idleLayer.removeEventListener('click', this.handleClickStartTrigger);
    this.idleLayer.removeEventListener('keydown', this.handleKeyStartTrigger);
    this.muteButton.removeEventListener('click', this.handleMuteClick);
    this.rippleLayer.remove();
    this.idleLayer.remove();
    this.muteButton.remove();
    this.footerLayer.remove();
  }
}
