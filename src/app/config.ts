import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Participant, TIER_NAMES, Tier, normalizeName } from './domain/draw';
import { DrawStore } from './draw.store';

@Component({
  selector: 'app-config',
  imports: [RouterLink],
  templateUrl: './config.html',
  styleUrl: './config.scss',
})
export class Config {
  protected readonly store = inject(DrawStore);
  protected readonly tiers: Tier[] = [1, 2, 3];
  protected readonly tierNames = TIER_NAMES;
  protected readonly query = signal<Record<Tier, string>>({ 1: '', 2: '', 3: '' });
  protected readonly openTier = signal<Tier | null>(null);
  protected readonly priorityQuery = signal('');
  protected readonly priorityOpen = signal(false);

  constructor() {
    void this.store.load();
  }

  protected prize(tier: Tier) {
    return this.store.prizes().find((item) => item.tier === tier);
  }

  protected matches(tier: Tier): Participant[] {
    const people = this.available(tier);
    const text = normalizeName(this.query()[tier]);
    if (!text) return people;
    return people.filter((person) => normalizeName(person.name).includes(text));
  }

  protected canCreate(tier: Tier): boolean {
    const text = this.query()[tier].trim();
    if (!text) return false;
    const key = normalizeName(text);
    const known = this.available(tier).some((person) => normalizeName(person.name) === key);
    const taken = this.store.winnerLists()[tier].some((name) => normalizeName(name) === key);
    return !known && !taken;
  }

  protected onQuery(tier: Tier, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.query.update((current) => ({ ...current, [tier]: value }));
    this.openTier.set(tier);
  }

  protected choose(tier: Tier, name: string): void {
    this.store.addWinner(tier, name);
    this.query.update((current) => ({ ...current, [tier]: '' }));
    this.openTier.set(null);
  }

  protected add(tier: Tier, event: Event): void {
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

  protected priorityNames(): readonly string[] {
    return this.store.winnerLists().priority ?? [];
  }

  protected restNames(): string[] {
    const preferred = new Set(this.priorityNames().map(normalizeName));
    return this.store.winnerLists()[3].filter((name) => !preferred.has(normalizeName(name)));
  }

  protected restIndex(name: string): number {
    return this.store.winnerLists()[3].findIndex((item) => normalizeName(item) === normalizeName(name));
  }

  protected thirdHint(): string {
    const [first, second] = this.priorityNames();
    if (first && second) return `${first} và ${second} mỗi người 50% nếu cả hai đủ điều kiện. Nếu không, quay đều những người còn lại trong danh sách.`;
    if (first) return `${first} được chọn nếu đủ điều kiện. Nếu không, quay đều những người còn lại trong danh sách.`;
    return 'Quay đều những người trong danh sách.';
  }

  protected priorityMatches(): Participant[] {
    const people = this.priorityAvailable();
    const text = normalizeName(this.priorityQuery());
    if (!text) return people;
    return people.filter((person) => normalizeName(person.name).includes(text));
  }

  protected canCreatePriority(): boolean {
    const text = this.priorityQuery().trim();
    if (!text || this.priorityNames().length >= 2) return false;
    const key = normalizeName(text);
    const known = this.priorityAvailable().some((person) => normalizeName(person.name) === key);
    const taken = this.priorityNames().some((name) => normalizeName(name) === key);
    return !known && !taken;
  }

  protected onPriorityQuery(event: Event): void {
    this.priorityQuery.set((event.target as HTMLInputElement).value);
    this.priorityOpen.set(true);
  }

  protected choosePriority(name: string): void {
    this.store.addThirdPriority(name);
    this.priorityQuery.set('');
    this.priorityOpen.set(false);
  }

  protected addPriority(event: Event): void {
    event.preventDefault();
    const text = this.priorityQuery().trim();
    if (!text) return;
    const exact = this.priorityAvailable().find((person) => normalizeName(person.name) === normalizeName(text));
    if (exact) {
      this.choosePriority(exact.name);
      return;
    }
    const found = this.priorityMatches();
    if (found.length === 1) {
      this.choosePriority(found[0].name);
      return;
    }
    if (found.length) return;
    this.choosePriority(text);
  }

  protected closePriority(): void {
    setTimeout(() => this.priorityOpen.set(false), 150);
  }

  private priorityAvailable(): Participant[] {
    const taken = new Set(this.priorityNames().map(normalizeName));
    return this.store.roster().filter((person) => !taken.has(normalizeName(person.name)));
  }

  private available(tier: Tier): Participant[] {
    const taken = new Set(this.store.winnerLists()[tier].map(normalizeName));
    return this.store.roster().filter((person) => !taken.has(normalizeName(person.name)));
  }
}
