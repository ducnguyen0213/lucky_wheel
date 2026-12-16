import { Injectable, signal } from '@angular/core';

/** Nhạc lúc quay lấy từ file; tiếng chúc mừng cuối chương trình tổng hợp bằng Web Audio. */
@Injectable({ providedIn: 'root' })
export class Sound {
  readonly muted = signal(localStorage.getItem('lucky-draw.muted') === '1');
  private context?: AudioContext;
  private readonly spinTrack = new Audio('1216.mp4');

  constructor() {
    this.spinTrack.preload = 'auto';
    this.spinTrack.muted = this.muted();
  }

  toggle(): void {
    this.muted.update((m) => !m);
    localStorage.setItem('lucky-draw.muted', this.muted() ? '1' : '0');
    this.spinTrack.muted = this.muted();
  }

  /** Phát từ đầu; khi tắt tiếng vẫn chạy để bật lại giữa chừng là đúng đoạn. */
  playSpin(): void {
    this.spinTrack.currentTime = 0;
    // Trình duyệt chặn hoặc không tải được file thì vẫn quay bình thường.
    void this.spinTrack.play().catch(() => {});
  }

  stopSpin(): void {
    this.spinTrack.pause();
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
