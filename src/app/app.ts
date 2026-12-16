import { Component, ElementRef, afterRenderEffect, computed, inject, signal, viewChild } from '@angular/core';
import confetti from 'canvas-confetti';
import { TIER_NAMES, TIER_ORDER, Tier } from './domain/draw';
import { DrawStore } from './draw.store';
import { Sound } from './sound';
import { Summary } from './summary';
import { Wheel } from './wheel';

/** Khớp với 1216.mp4: vòng dừng ngay trước khi file nhạc (18,8 giây) kết thúc. */
const SPIN_MS = 18400;
/** Từ số người này, tên trên vòng nhỏ dần nên hiện thêm tên lớn bên dưới. */
const TICKER_FROM = 60;

@Component({
  selector: 'app-stage',
  imports: [Summary, Wheel],
  templateUrl: './app.html',
  host: { '(document:keydown)': 'onKey($event)' },
})
export class App {
  protected readonly store = inject(DrawStore);
  protected readonly sound = inject(Sound);
  protected readonly tiers = TIER_ORDER;
  protected readonly tierNames = TIER_NAMES;

  protected readonly spinning = signal(false);
  protected readonly passing = signal('');
  protected readonly confirmingReset = signal(false);
  protected readonly showSummary = signal(false);

  /** Vòng quay luôn hiện đủ mọi người, kể cả người đã đánh dấu vắng ở màn cấu hình. */
  protected readonly names = computed(() => this.store.roster().map((p) => p.name));
  protected readonly showTicker = computed(() => this.names().length >= TICKER_FROM);
  protected readonly winnersByTier = computed(() => {
    const of = (tier: Tier) => this.store.winners().filter((w) => w.tier === tier);
    return { 1: of(1), 2: of(2), 3: of(3) };
  });
  protected readonly revealed = computed(() => (this.spinning() ? undefined : this.store.pending()));
  /** Đã trao hết giải. */
  protected readonly finished = computed(() => this.store.ready() && !this.store.tier());
  protected readonly canSpin = computed(
    () => this.store.ready() && !this.spinning() && !this.store.pending() && !!this.store.prize() && this.store.candidates().length > 0,
  );

  private readonly wheel = viewChild.required(Wheel);
  private readonly winnerList = viewChild.required<ElementRef<HTMLElement>>('winnerList');

  constructor() {
    void this.store.load();
    // Danh sách dài thì cuộn tới người vừa trúng.
    afterRenderEffect(() => {
      const latest = this.store.winners().at(-1);
      if (!latest) return;
      // Chỉ cuộn trong bảng, không dùng scrollIntoView vì sẽ kéo theo cả trang trên màn hẹp.
      const list = this.winnerList().nativeElement;
      const row = list.querySelector(`[data-id="${latest.personId}"]`);
      if (row) list.scrollTop += row.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom + 12;
    });
  }

  protected async spin(): Promise<void> {
    if (!this.canSpin() || this.confirmingReset() || this.showSummary()) return;
    this.spinning.set(true);
    try {
      const index = this.store.draw();
      if (index === null) return;
      this.sound.playSpin();
      await this.wheel().spinTo(index, SPIN_MS);
      this.celebrate();
    } finally {
      this.spinning.set(false);
      this.passing.set('');
    }
  }

  protected onPassed(name: string): void {
    this.passing.set(name);
  }

  protected confirm(): void {
    this.store.settle('confirmed');
    if (!this.finished()) return;
    this.showSummary.set(true);
    this.sound.fanfare();
    this.celebrate();
  }

  protected reset(): void {
    this.sound.stopSpin();
    this.store.reset();
    this.confirmingReset.set(false);
    this.showSummary.set(false);
    this.passing.set('');
  }

  protected toggleFullscreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen();
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) void this.spin();
    } else if (event.code === 'KeyF') this.toggleFullscreen();
    else if (event.code === 'KeyM') this.sound.toggle();
    else if (event.code === 'Escape') this.confirmingReset.set(false);
  }

  private celebrate(): void {
    for (const x of [0.15, 0.5, 0.85])
      void confetti({ particleCount: 140, spread: 90, startVelocity: 55, origin: { x, y: 0.7 }, zIndex: 20, colors: ['#ffe63c', '#f4963f', '#0bd8fd', '#0276ef', '#ffffff'] });
  }
}
