import { Component, computed, inject, signal } from '@angular/core';
import { Participant, normalizeName } from './domain/draw';
import { DrawStore } from './draw.store';

/** Quản lý những người hiển thị trên vòng quay. */
@Component({
  selector: 'app-roster',
  templateUrl: './roster.html',
  styleUrl: './roster.scss',
})
export class Roster {
  protected readonly store = inject(DrawStore);
  protected readonly query = signal('');
  protected readonly newName = signal('');
  protected readonly editing = signal<number | null>(null);
  protected readonly draft = signal('');
  /** Người đang chờ xác nhận xoá. */
  protected readonly removing = signal<Participant | null>(null);
  protected readonly restoring = signal(false);
  protected readonly message = signal('');

  protected readonly shown = computed(() => {
    const text = normalizeName(this.query());
    return this.store.roster().filter((person) => normalizeName(person.name).includes(text));
  });

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected add(event: Event): void {
    event.preventDefault();
    if (!this.newName().trim()) return;
    if (!this.store.addPerson(this.newName())) return this.message.set('Tên này đã có trong danh sách.');
    this.newName.set('');
    this.message.set('');
  }

  protected edit(person: Participant): void {
    this.editing.set(person.id);
    this.draft.set(person.name);
    this.message.set('');
  }

  protected rename(event: Event, id: number): void {
    event.preventDefault();
    if (!this.store.renamePerson(id, this.draft())) return this.message.set('Tên đang trống hoặc trùng người khác.');
    this.editing.set(null);
    this.message.set('');
  }

  protected remove(person: Participant): void {
    this.store.removePerson(person.id);
    this.removing.set(null);
  }

  protected restore(): void {
    this.store.restorePeople();
    this.restoring.set(false);
    this.editing.set(null);
  }
}
