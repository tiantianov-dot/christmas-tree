import type { MemoryItem } from '../config/memories';

export interface PhotoModalCallbacks {
  onRequestClose: () => void;
  onShown: () => void;
}

/**
 * Native DOM high-resolution Polaroid overlay.
 * Renders the already-cached 384px thumbnail instantaneously beneath the 1280px original
 * (with automatic retry on network hiccup), guaranteeing ZERO black frames even on slow
 * cellular networks while delivering phone-album Retina sharpness as soon as full-res decodes.
 */
export class PhotoModal {
  private readonly backdrop: HTMLDivElement;
  private readonly stage: HTMLDivElement;
  private readonly card3d: HTMLDivElement;
  private readonly thumbImgEl: HTMLImageElement;
  private readonly fullImgEl: HTMLImageElement;
  private readonly dateEl: HTMLSpanElement;
  private readonly captionEl: HTMLSpanElement;
  private readonly backDateEl: HTMLSpanElement;
  private readonly backNoteEl: HTMLParagraphElement;
  private readonly backHintEl: HTMLDivElement;
  private readonly closeHintEl: HTMLDivElement;
  private readonly callbacks: PhotoModalCallbacks;

  private activeItem: MemoryItem | null = null;
  private isOpen = false;
  private isFlipped = false;
  private showTimer: number | null = null;
  private loadGeneration = 0;

  constructor(root: HTMLElement, callbacks: PhotoModalCallbacks) {
    this.callbacks = callbacks;

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'photo-modal-backdrop';
    this.backdrop.setAttribute('aria-hidden', 'true');

    this.stage = document.createElement('div');
    this.stage.className = 'photo-modal-stage';

    this.card3d = document.createElement('div');
    this.card3d.className = 'polaroid-card-3d';

    const front = document.createElement('div');
    front.className = 'polaroid-face polaroid-face--front';

    const photoFrame = document.createElement('div');
    photoFrame.className = 'polaroid-photo-frame';

    // Instant cached thumbnail layer prevents any black flash on open
    this.thumbImgEl = document.createElement('img');
    this.thumbImgEl.className = 'polaroid-photo-img polaroid-photo-img--thumb';
    this.thumbImgEl.crossOrigin = 'anonymous';
    this.thumbImgEl.alt = '';
    this.thumbImgEl.draggable = false;

    // Full 1280px Retina original smoothly crossfades atop thumbnail
    this.fullImgEl = document.createElement('img');
    this.fullImgEl.className = 'polaroid-photo-img polaroid-photo-img--full';
    this.fullImgEl.crossOrigin = 'anonymous';
    this.fullImgEl.alt = '';
    this.fullImgEl.decoding = 'async';
    this.fullImgEl.draggable = false;

    photoFrame.append(this.thumbImgEl, this.fullImgEl);

    const chin = document.createElement('div');
    chin.className = 'polaroid-chin';

    this.dateEl = document.createElement('span');
    this.dateEl.className = 'polaroid-date';

    this.captionEl = document.createElement('span');
    this.captionEl.className = 'polaroid-caption';

    chin.append(this.dateEl, this.captionEl);
    front.append(photoFrame, chin);

    const back = document.createElement('div');
    back.className = 'polaroid-face polaroid-face--back';

    const backInner = document.createElement('div');
    backInner.className = 'polaroid-back-inner';

    const backCrest = document.createElement('div');
    backCrest.className = 'polaroid-back-crest';
    backCrest.textContent = '✦  WINTER MEMORY  ✦';

    this.backDateEl = document.createElement('span');
    this.backDateEl.className = 'polaroid-back-date';

    this.backNoteEl = document.createElement('p');
    this.backNoteEl.className = 'polaroid-back-note';

    const backSign = document.createElement('div');
    backSign.className = 'polaroid-back-sign';
    backSign.textContent = 'Merry Christmas';

    backInner.append(backCrest, this.backDateEl, this.backNoteEl, backSign);
    back.appendChild(backInner);

    this.card3d.append(front, back);
    this.stage.appendChild(this.card3d);

    const footerHints = document.createElement('div');
    footerHints.className = 'photo-modal-hints';

    this.backHintEl = document.createElement('div');
    this.backHintEl.className = 'photo-modal-flip-hint';
    this.backHintEl.textContent = '轻点照片 · 翻转查看背面留言';

    this.closeHintEl = document.createElement('div');
    this.closeHintEl.className = 'photo-modal-close-hint';
    this.closeHintEl.textContent = '点击空白处返回圣诞树';

    footerHints.append(this.backHintEl, this.closeHintEl);

    this.backdrop.append(this.stage, footerHints);
    root.appendChild(this.backdrop);

    this.backdrop.addEventListener('click', this.handleBackdropClick);
    this.card3d.addEventListener('click', this.handleCardClick);
    window.addEventListener('keydown', this.handleKeyDown);
  }

  public prepareBackdrop(item: MemoryItem): void {
    this.clearShowTimer();
    this.activeItem = item;
    this.isFlipped = false;
    this.isOpen = false;
    const gen = ++this.loadGeneration;

    // 1. Immediately paint already-cached thumbnail underneath (0ms, never black!)
    this.thumbImgEl.src = item.thumbSrc ?? item.src;
    this.thumbImgEl.alt = item.caption;

    // 2. Load 1280px original cleanly with automatic retry and fade it in once decoded
    this.fullImgEl.classList.remove('is-loaded');
    this.fullImgEl.alt = item.caption;
    this.loadFullImageWithRetry(item.src, gen, 0);

    this.dateEl.textContent = item.date;
    this.captionEl.textContent = item.caption;

    const hasBackNote = Boolean(item.backNote && item.backNote.trim().length > 0);
    this.backDateEl.textContent = item.date;
    this.backNoteEl.textContent = item.backNote ?? '';

    this.card3d.classList.remove('is-flipped');
    this.card3d.classList.toggle('is-flippable', hasBackNote);
    this.backHintEl.style.display = hasBackNote ? 'block' : 'none';
    this.backHintEl.textContent = '轻点照片 · 翻转查看背面留言';

    this.backdrop.classList.add('is-dimming');
    this.backdrop.classList.remove('is-visible');
    this.backdrop.setAttribute('aria-hidden', 'false');
  }

  private loadFullImageWithRetry(src: string, gen: number, attempt: number): void {
    if (gen !== this.loadGeneration) return;
    const url = attempt === 0 ? src : `${src}${src.includes('?') ? '&' : '?'}m=${attempt}_${Date.now()}`;

    const loader = new Image();
    loader.crossOrigin = 'anonymous';
    loader.decoding = 'async';
    loader.onload = () => {
      if (gen !== this.loadGeneration) return;
      const finish = () => {
        if (gen !== this.loadGeneration) return;
        this.fullImgEl.src = url;
        this.fullImgEl.classList.add('is-loaded');
      };
      if (typeof loader.decode === 'function') {
        void loader.decode().then(finish, finish);
      } else {
        finish();
      }
    };
    loader.onerror = () => {
      if (gen !== this.loadGeneration || attempt >= 3) return;
      window.setTimeout(() => this.loadFullImageWithRetry(src, gen, attempt + 1), 400 * (attempt + 1));
    };
    loader.src = url;
  }

  public revealOverCard(): void {
    this.isOpen = true;
    this.backdrop.classList.add('is-visible');
    this.clearShowTimer();
    this.showTimer = window.setTimeout(() => {
      if (this.isOpen) {
        this.callbacks.onShown();
      }
    }, 200);
  }

  public hide(): void {
    this.clearShowTimer();
    this.isOpen = false;
    this.isFlipped = false;
    this.backdrop.classList.remove('is-visible', 'is-dimming');
    this.backdrop.setAttribute('aria-hidden', 'true');
  }

  private readonly handleBackdropClick = (e: MouseEvent): void => {
    if (!this.isOpen) return;
    if (this.card3d.contains(e.target as Node)) return;
    this.callbacks.onRequestClose();
  };

  private readonly handleCardClick = (e: MouseEvent): void => {
    e.stopPropagation();
    if (!this.isOpen || !this.activeItem) return;
    const hasBackNote = Boolean(
      this.activeItem.backNote && this.activeItem.backNote.trim().length > 0
    );
    if (!hasBackNote) return;

    this.isFlipped = !this.isFlipped;
    this.card3d.classList.toggle('is-flipped', this.isFlipped);
    this.backHintEl.textContent = this.isFlipped
      ? '轻点卡片 · 转回正面照片'
      : '轻点照片 · 翻转查看背面留言';
  };

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && this.isOpen) {
      this.callbacks.onRequestClose();
    }
  };

  private clearShowTimer(): void {
    if (this.showTimer !== null) {
      window.clearTimeout(this.showTimer);
      this.showTimer = null;
    }
  }

  public dispose(): void {
    this.loadGeneration++;
    this.clearShowTimer();
    this.backdrop.removeEventListener('click', this.handleBackdropClick);
    this.card3d.removeEventListener('click', this.handleCardClick);
    window.removeEventListener('keydown', this.handleKeyDown);
    this.backdrop.remove();
  }
}
