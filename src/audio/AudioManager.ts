import { THEME } from '../config/theme';
import type { StateMachine } from '../core/StateMachine';

declare global {
  interface Window {
    WeixinJSBridge?: {
      invoke: (api: string, params: Record<string, unknown>, cb: () => void) => void;
    };
  }
}

export class AudioManager {
  private readonly audio: HTMLAudioElement;
  private readonly stateMachine: StateMachine;
  private readonly onMuteChange?: (muted: boolean) => void;

  private started = false;
  private userMuted = false;
  private wasPlayingBeforeHide = false;
  private partyModeActive = false;
  private fallbackStartMs: number | null = null;

  constructor(stateMachine: StateMachine, onMuteChange?: (muted: boolean) => void) {
    this.stateMachine = stateMachine;
    this.onMuteChange = onMuteChange;

    this.audio = document.createElement('audio');
    this.audio.src = THEME.timeline.bgmPath;
    // Defer 1.2MB MP3 buffering until first-screen fonts paint, then warm-preload during IDLE
    this.audio.preload = 'none';
    this.audio.loop = true;
    this.audio.setAttribute('playsinline', '');
    this.audio.setAttribute('webkit-playsinline', '');
    this.audio.crossOrigin = 'anonymous';
    this.audio.volume = 0.88;
    this.audio.style.display = 'none';
    this.audio.setAttribute('aria-hidden', 'true');
    document.body.appendChild(this.audio);

    document.addEventListener('WeixinJSBridgeReady', this.handleWeixinBridgeReady, false);
  }

  public warmPreload(): void {
    if (this.started || this.audio.preload === 'auto') return;
    this.audio.preload = 'auto';
    this.audio.load();
  }

  public get isMuted(): boolean {
    return this.userMuted;
  }

  public get isPlaying(): boolean {
    return this.started && !this.audio.paused && !this.userMuted;
  }

  public get currentTime(): number {
    if (!this.started) return 0;
    if (!Number.isNaN(this.audio.currentTime) && this.audio.currentTime > 0) {
      return this.audio.currentTime;
    }
    if (this.fallbackStartMs !== null) {
      return (performance.now() - this.fallbackStartMs) / 1000;
    }
    return 0;
  }

  /**
   * Must be invoked synchronously inside the user's click / touchend call stack
   * so iOS Safari and WeChat WebView permit unmuted audio playback reliably.
   */
  public unlockAndPlaySync(): void {
    if (this.started) return;
    this.started = true;
    this.fallbackStartMs = performance.now();
    this.audio.preload = 'auto';
    this.audio.currentTime = 0;
    this.audio.muted = this.userMuted;

    const playPromise = this.audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Retry once via WeChat bridge if available
        if (window.WeixinJSBridge) {
          window.WeixinJSBridge.invoke('getNetworkType', {}, () => {
            if (!this.userMuted) {
              void this.audio.play().catch(() => {});
            }
          });
        }
      });
    }
  }

  public toggleMute(): boolean {
    this.userMuted = !this.userMuted;
    this.audio.muted = this.userMuted;
    if (!this.userMuted && this.started && this.audio.paused) {
      void this.audio.play().catch(() => {});
    }
    this.onMuteChange?.(this.userMuted);
    return this.userMuted;
  }

  public handleVisibilityChange(hidden: boolean): void {
    if (!this.started) return;
    if (hidden) {
      this.wasPlayingBeforeHide = !this.audio.paused;
      this.audio.pause();
    } else if (this.wasPlayingBeforeHide && !this.userMuted) {
      void this.audio.play().catch(() => {});
    }
  }

  /**
   * Polls audio playback timestamp every frame to trigger the ~50.0s partyMode chorus
   * lighting transition and returns a smooth musical rhythm envelope (0..1).
   */
  public update(): { partyMode: boolean; beatEnergy: number } {
    if (!this.started) {
      return { partyMode: false, beatEnergy: 0 };
    }

    const t = this.currentTime;
    const shouldBeParty = t >= THEME.timeline.partyModeTimestampSec;

    if (shouldBeParty !== this.partyModeActive) {
      this.partyModeActive = shouldBeParty;
      this.stateMachine.emit('partyMode', { active: shouldBeParty });
    }

    let beatEnergy = 0;
    if (this.partyModeActive) {
      // Rhythmic 150 BPM holiday chorus pulse synced to playback timestamp
      const beatsPerSec = 150 / 60;
      const phase = ((t - THEME.timeline.partyModeTimestampSec) * beatsPerSec) % 1;
      const kickPulse = Math.exp(-phase * 5.2);
      const barSwell = 0.5 + 0.5 * Math.sin((t - THEME.timeline.partyModeTimestampSec) * Math.PI * 0.625);
      beatEnergy = Math.min(1, kickPulse * 0.72 + barSwell * 0.28);
    }

    return { partyMode: this.partyModeActive, beatEnergy };
  }

  private readonly handleWeixinBridgeReady = (): void => {
    if (this.started && !this.userMuted && this.audio.paused) {
      void this.audio.play().catch(() => {});
    }
  };

  public dispose(): void {
    document.removeEventListener('WeixinJSBridgeReady', this.handleWeixinBridgeReady, false);
    this.audio.pause();
    this.audio.src = '';
    this.audio.load();
    this.audio.remove();
  }
}
