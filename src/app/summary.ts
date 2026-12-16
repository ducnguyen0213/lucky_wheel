import { Component, computed, inject, output } from '@angular/core';
import { TIER_NAMES, TIER_ORDER } from './domain/draw';
import { DrawStore } from './draw.store';

/** Màn tổng kết: mỗi hạng giải một bục, gồm các phần quà và người trúng. */
@Component({
  selector: 'app-summary',
  templateUrl: './summary.html',
  styleUrl: './summary.scss',
})
export class Summary {
  readonly closed = output<void>();
  private readonly store = inject(DrawStore);

  protected readonly groups = computed(() =>
    TIER_ORDER.map((tier) => ({
      tier,
      name: TIER_NAMES[tier],
      prizes: this.store
        .prizes()
        .filter((p) => p.tier === tier)
        .map((p) => ({ ...p, winners: this.store.winners().filter((w) => w.prizeId === p.id) })),
    })),
  );
}
