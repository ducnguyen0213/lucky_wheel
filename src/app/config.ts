import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Participant, TIER_NAMES, normalizeName } from './domain/draw';
import { DrawStore } from './draw.store';

@Component({
  selector: 'app-config',
  imports: [RouterLink],
  templateUrl: './config.html',
  styleUrl: './config.scss',
})
export class Config {
  protected readonly store = inject(DrawStore);
  protected readonly tiers = [1, 2] as const;
  protected readonly tierNames = TIER_NAMES;
  protected readonly query = signal<Record<1 | 2, string>>({ 1: '', 2: '' });
  protected readonly openTier = signal<1 | 2 | null>(null);

  constructor() {
    void this.store.load();
  }

  protected prize(tier: 1 | 2) {
    return this.store.prizes().find((item) => item.tier === tier);
  }

  protected matches(tier: 1 | 2): Participant[] {
    const people = this.available(tier);
    const text = normalizeName(this.query()[tier]);
    if (!text) return people;
    return people.filter((person) => normalizeName(person.name).includes(text));
  }

  protected canCreate(tier: 1 | 2): boolean {
    const text = this.query()[tier].trim();
    if (!text) return false;
    const key = normalizeName(text);
    const known = this.available(tier).some((person) => normalizeName(person.name) === key);
    const taken = this.store.winnerLists()[tier].some((name) => normalizeName(name) === key);
    return !known && !taken;
  }

  protected onQuery(tier: 1 | 2, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.query.update((current) => ({ ...current, [tier]: value }));
    this.openTier.set(tier);
  }

  protected choose(tier: 1 | 2, name: string): void {
    this.store.addWinner(tier, name);
    this.query.update((current) => ({ ...current, [tier]: '' }));
    this.openTier.set(null);
  }

  protected add(tier: 1 | 2, event: Event): void {
    event.preventDefault();
    const text = this.query()[tier].trim();
    if (!text) return;
    const exact = this.available(tier).find((person) => normalizeName(person.name) === normalizeName(text));
    if (exact) {
      this.choose(tier, exact.name);
      return;
    }
    const found = this.matches(tier);
    if (found.length === 1) {
      this.choose(tier, found[0].name);
      return;
    }
    if (found.length) return;
    this.choose(tier, text);
  }

  protected closeSoon(): void {
    setTimeout(() => this.openTier.set(null), 150);
  }

  private available(tier: 1 | 2): Participant[] {
    const taken = new Set(this.store.winnerLists()[tier].map(normalizeName));
    return this.store.roster().filter((person) => !taken.has(normalizeName(person.name)));
  }
}
