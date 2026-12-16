import { Injectable, signal } from '@angular/core';

/** Khoảng cách tối thiểu giữa hai tiếng tích (ms), để nghe rõ từng tiếng thay vì rè liên tục. */
const TICK_GAP = 100;

/** Âm thanh tổng hợp bằng Web Audio, không cần file. */
@Injectable({ providedIn: 'root' })
export class Sound {
  readonly muted = signal(localStorage.getItem('lucky-draw.muted') === '1');
  private context?: AudioContext;
  /** Thời điểm phát tiếng tích gần nhất, có thể đã hẹn trước trong tương lai gần. */
  private lastTick = 0;

  toggle(): void {
    this.muted.update((m) => !m);
    localStorage.setItem('lucky-draw.muted', this.muted() ? '1' : '0');
  }

  tick(): void {
    // Lúc quay nhanh thì bỏ bớt tiếng và giữ nhịp đều; khi chậm lại, mỗi ô kêu đúng một tiếng.
    const now = performance.now();
    if (this.lastTick > now) return;
    this.lastTick = Math.max(now, this.lastTick + TICK_GAP);
    this.beep(700, (this.lastTick - now) / 1000, 0.05, 'triangle', 0.15);
  }

  fanfare(): void {
    [523, 659, 784, 1047].forEach((f, i) => this.beep(f, i * 0.16, i === 3 ? 0.9 : 0.22, 'triangle', 0.3));
  }

  private beep(frequency: number, delay: number, length: number, type: OscillatorType, volume: number): void {
    if (this.muted()) return;
    this.context ??= new AudioContext();
    void this.context.resume();
    const start = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + length);
    oscillator.connect(gain).connect(this.context.destination);
    oscillator.start(start);
    oscillator.stop(start + length);
  }
}
