import { Injectable, computed, signal } from '@angular/core';
import {
  DrawResult, Participant, Prize, ResultStatus, Tier, WinnerLists, currentTier, eligible, nextPrize, normalizeName,
  pickWinner, unavailableMessage, validate, PRIORITY_NAMES, THIRD_PRIZE_NAMES, THIRD_PRIORITY_NAMES, TIER_ORDER,
} from './domain/draw';

const STORAGE_KEY = 'lucky-draw.results';
const ATTENDANCE_KEY = 'lucky-draw.attendance';
const LISTS_KEY = 'lucky-draw.winner-lists';
const EXTRA_KEY = 'lucky-draw.extra-people';
/** Danh sách trên vòng quay đã sửa ở màn cấu hình. Chưa sửa thì dùng file gốc. */
const PEOPLE_KEY = 'lucky-draw.people';
const ORDER_KEY = 'lucky-draw.tier-order';
/** Đã xoá 4 tên mặc định cũ của Giải Nhì khỏi cấu hình lưu trên máy. */
const SECOND_CLEARED_KEY = 'lucky-draw.second-cleared';
/** Mốc của bản cấu hình trên server đã áp vào máy này. */
const SYNCED_KEY = 'lucky-draw.synced-at';
const CONFIG_URL = '/api/config';

interface SharedConfig {
  updatedAt: string;
  lists: WinnerLists;
  people?: Participant[] | null;
  /** Bản cấu hình cũ: chỉ lưu người thêm ngoài file gốc. */
  extras?: Participant[];
  attendance: Record<number, boolean>;
  order?: Tier[];
}

@Injectable({ providedIn: 'root' })
export class DrawStore {
  readonly people = signal<Participant[]>([]);
  readonly prizes = signal<Prize[]>([]);
  readonly results = signal<DrawResult[]>([]);
  readonly error = signal<string | null>(null);
  readonly ready = signal(false);
  /** Ghi đè có mặt/vắng mặt theo id. Thiếu khoá thì dùng dữ liệu gốc, mặc định có mặt. */
  readonly attendance = signal<Record<number, boolean>>(this.readAttendance());
  /** Người được xét từng hạng. Thiếu cấu hình thì dùng danh sách mặc định. */
  readonly winnerLists = signal<WinnerLists>(this.readWinnerLists());
  /** Thứ tự quay các hạng giải. */
  readonly tierOrder = signal<readonly Tier[]>(this.readOrder());
  /** Danh sách trong file, dùng để khôi phục. */
  private filePeople: Participant[] = [];

  /** Kết quả đang chờ xác nhận. */
  readonly pending = computed(() => this.results().find((r) => r.status === 'pending'));
  /** Kết quả đã chốt; màn hình chỉ hiển thị theo danh sách này để không lộ người trúng khi đang quay. */
  readonly settled = computed(() => this.results().filter((r) => r.status !== 'pending'));
  readonly winners = computed(() => this.settled().filter((r) => r.status === 'confirmed'));
  readonly roster = computed(() =>
    this.people().map((person) => ({
      ...person,
      present: this.attendance()[person.id] ?? person.present !== false,
    })),
  );
  readonly candidates = computed(() => {
    const tier = this.tier();
    return tier ? eligible(tier, this.roster(), this.settled(), this.winnerLists()) : [];
  });
  /** Hạng đang quay hết người đủ điều kiện: thông báo, không chọn người khác. */
  readonly unavailable = computed(() => {
    if (!this.ready() || this.pending()) return null;
    const tier = this.tier();
    if (!tier || !this.prize()) return null;
    return this.candidates().length ? null : unavailableMessage(tier);
  });
  readonly tier = computed(() => this.pending()?.tier ?? currentTier(this.prizes(), this.settled(), this.tierOrder()));
  readonly prize = computed(() => {
    const pending = this.pending();
    if (pending) return this.prizes().find((p) => p.id === pending.prizeId);
    const tier = this.tier();
    return tier ? nextPrize(tier, this.prizes(), this.settled()) : undefined;
  });

  async load(): Promise<void> {
    try {
      await this.pull();
      const [people, prizes] = await Promise.all([
        this.fetchJson<Participant[]>('data/participants.json'),
        this.fetchJson<Prize[]>('data/prizes.json'),
      ]);
      this.filePeople = people;
      const roster = this.readPeople() ?? this.withExtras(people);
      const problem = validate(roster, prizes);
      if (problem) throw new Error(problem);
      this.people.set(roster);
      this.prizes.set(prizes);
      this.results.set(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]'));
      this.ready.set(true);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : String(e));
    }
  }

  /** Đẩy cấu hình của máy này lên server để máy khác nhận. */
  async publish(): Promise<void> {
    const response = await fetch(CONFIG_URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lists: this.winnerLists(), people: this.readPeople(), attendance: this.attendance(), order: this.tierOrder() }),
    });
    const body = (await response.json().catch(() => null)) as { updatedAt?: string; error?: string } | null;
    if (!response.ok || !body?.updatedAt) throw new Error(body?.error ?? `Không lưu được lên server (mã ${response.status})`);
    localStorage.setItem(SYNCED_KEY, body.updatedAt);
  }

  /**
   * Lấy cấu hình trên server. Chỉ áp khi server có bản mới, để thay đổi tại máy không bị ghi đè mỗi lần tải lại.
   * Không kết nối được thì dùng cấu hình đang có trên máy.
   */
  private async pull(): Promise<void> {
    try {
      const response = await fetch(CONFIG_URL, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
      if (!response.ok) return;
      const config = (await response.json()) as SharedConfig | null;
      if (!config?.updatedAt || config.updatedAt === localStorage.getItem(SYNCED_KEY)) return;
      localStorage.setItem(LISTS_KEY, JSON.stringify(config.lists));
      if (config.people) localStorage.setItem(PEOPLE_KEY, JSON.stringify(config.people));
      else localStorage.removeItem(PEOPLE_KEY);
      localStorage.setItem(EXTRA_KEY, JSON.stringify(config.extras ?? []));
      localStorage.setItem(ATTENDANCE_KEY, JSON.stringify(config.attendance));
      localStorage.setItem(ORDER_KEY, JSON.stringify(config.order ?? TIER_ORDER));
      localStorage.setItem(SYNCED_KEY, config.updatedAt);
      this.tierOrder.set(this.readOrder());
      this.winnerLists.set(this.readWinnerLists());
      this.attendance.set(this.readAttendance());
    } catch {
      // Mất mạng hoặc chạy ở máy dev không có /api.
    }
  }

  /**
   * Chọn người trúng và lưu ngay, trước khi vòng quay chạy.
   * Trả về vị trí của người trúng trong danh sách đầy đủ trên vòng quay.
   */
  draw(): number | null {
    const tier = this.tier();
    const prize = this.prize();
    if (!this.ready() || this.pending() || !tier || !prize) return null;
    const picked = pickWinner(tier, this.roster(), this.settled(), undefined, this.winnerLists());
    if (!picked) return null;
    const index = this.roster().findIndex((person) => person.id === picked.person.id);
    if (index < 0) return null;
    this.save([
      ...this.results(),
      {
        tier, prizeId: prize.id, prizeName: prize.name, personId: picked.person.id, personName: picked.person.name,
        drawnAt: new Date().toISOString(), status: 'pending',
      },
    ]);
    return index;
  }

  settle(status: Exclude<ResultStatus, 'pending'>): void {
    const pending = this.pending();
    this.save(this.results().map((r) => (r.status === 'pending' ? { ...r, status } : r)));
    if (status === 'absent' && pending) this.setPresent(pending.personId, false);
  }

  addWinner(tier: Tier, name: string): void {
    const canonical = this.ensurePerson(name);
    if (!canonical) return;
    const current = this.winnerLists()[tier];
    if (current.some((item) => normalizeName(item) === normalizeName(canonical))) return;
    this.saveLists({ ...this.winnerLists(), [tier]: [...current, canonical] });
  }

  removeWinner(tier: Tier, index: number): void {
    const current = this.winnerLists()[tier];
    if (index < 0 || index >= current.length) return;
    const removed = current[index];
    const lists: WinnerLists = { ...this.winnerLists(), [tier]: current.filter((_, i) => i !== index) };
    if (tier === 3) lists.priority = this.priorityNames().filter((name) => normalizeName(name) !== normalizeName(removed));
    this.saveLists(lists);
  }

  /** Thêm một người vào nhóm Giải Ba được chia đều. Nhóm này chỉ có hai người. */
  addThirdPriority(name: string): void {
    const priority = this.priorityNames();
    if (priority.length >= 2) return;
    const canonical = this.ensurePerson(name);
    if (!canonical || priority.some((item) => normalizeName(item) === normalizeName(canonical))) return;
    const list = this.winnerLists()[3];
    const next = list.some((item) => normalizeName(item) === normalizeName(canonical)) ? list : [...list, canonical];
    this.saveLists({ ...this.winnerLists(), 3: next, priority: [...priority, canonical] });
  }

  removeThirdPriority(index: number): void {
    const priority = this.priorityNames();
    if (index < 0 || index >= priority.length) return;
    this.saveLists({ ...this.winnerLists(), priority: priority.filter((_, i) => i !== index) });
  }

  moveWinner(tier: Tier, index: number, direction: -1 | 1): void {
    const current = [...this.winnerLists()[tier]];
    const target = index + direction;
    if (index < 0 || target < 0 || index >= current.length || target >= current.length) return;
    [current[index], current[target]] = [current[target], current[index]];
    this.saveLists({ ...this.winnerLists(), [tier]: current });
  }

  /** Đưa một hạng giải lên quay sớm hơn (-1) hoặc muộn hơn (1). */
  moveTier(tier: Tier, direction: -1 | 1): void {
    const order = [...this.tierOrder()];
    const index = order.indexOf(tier);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= order.length) return;
    [order[index], order[target]] = [order[target], order[index]];
    localStorage.setItem(ORDER_KEY, JSON.stringify(order));
    this.tierOrder.set(order);
  }

  setPresent(id: number, present: boolean): void {
    const attendance = { ...this.attendance(), [id]: present };
    localStorage.setItem(ATTENDANCE_KEY, JSON.stringify(attendance));
    this.attendance.set(attendance);
  }

  /** Xoá kết quả quay và trạng thái có mặt/vắng mặt, đưa sự kiện về lúc chưa bắt đầu. */
  reset(): void {
    localStorage.removeItem(ATTENDANCE_KEY);
    this.attendance.set({});
    this.save([]);
  }

  /** Đưa danh sách người của một giải về ban đầu; không đụng tới kết quả quay và trạng thái có mặt. */
  resetTier(tier: Tier): void {
    const defaults = this.defaultLists();
    const lists: WinnerLists = { ...this.winnerLists(), [tier]: defaults[tier] };
    if (tier === 3) lists.priority = defaults.priority;
    this.saveLists(lists);
  }

  /** Thêm người lên vòng quay. Trả về false nếu tên trống hoặc đã có. */
  addPerson(name: string): boolean {
    const trimmed = name.replace(/\s+/g, ' ').trim();
    if (!trimmed || this.findPerson(trimmed)) return false;
    this.ensurePerson(trimmed);
    return true;
  }

  /** Sửa tên ở vòng quay, các danh sách giải và kết quả đã quay. Trả về false nếu tên trống hoặc trùng người khác. */
  renamePerson(id: number, name: string): boolean {
    const person = this.people().find((item) => item.id === id);
    const trimmed = name.replace(/\s+/g, ' ').trim();
    const same = this.findPerson(trimmed);
    if (!person || !trimmed || (same && same.id !== id)) return false;
    this.savePeople(this.people().map((item) => (item.id === id ? { ...item, name: trimmed } : item)));
    this.rewriteLists(person.name, trimmed);
    this.save(this.results().map((r) => (r.personId === id ? { ...r, personName: trimmed } : r)));
    return true;
  }

  /** Xoá người khỏi vòng quay và các danh sách giải; kết quả đã quay được giữ. Không xoá người cuối cùng. */
  removePerson(id: number): void {
    const person = this.people().find((item) => item.id === id);
    if (!person || this.people().length <= 1 || this.pending()?.personId === id) return;
    this.savePeople(this.people().filter((item) => item.id !== id));
    this.rewriteLists(person.name, null);
  }

  /** Đưa danh sách trên vòng quay về đúng file gốc. */
  restorePeople(): void {
    localStorage.removeItem(PEOPLE_KEY);
    localStorage.removeItem(EXTRA_KEY);
    this.people.set(this.filePeople);
  }

  private findPerson(name: string): Participant | undefined {
    const key = normalizeName(name);
    return this.people().find((person) => normalizeName(person.name) === key);
  }

  private rewriteLists(from: string, to: string | null): void {
    const key = normalizeName(from);
    const rewrite = (names: readonly string[]) =>
      names.flatMap((name) => (normalizeName(name) !== key ? [name] : to ? [to] : []));
    const lists = this.winnerLists();
    this.saveLists({ 1: rewrite(lists[1]), 2: rewrite(lists[2]), 3: rewrite(lists[3]), priority: rewrite(this.priorityNames()) });
  }

  private savePeople(people: Participant[]): void {
    localStorage.setItem(PEOPLE_KEY, JSON.stringify(people));
    this.people.set(people);
  }

  private save(results: DrawResult[]): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(results));
    this.results.set(results);
  }

  private ensurePerson(name: string): string {
    const trimmed = name.replace(/\s+/g, ' ').trim();
    if (!trimmed) return '';
    const existing = this.findPerson(trimmed);
    if (existing) return existing.name;
    // Không dùng lại id của người đã xoá mà còn nằm trong kết quả hoặc trạng thái vắng mặt.
    const used = [...this.people().map((p) => p.id), ...this.results().map((r) => r.personId), ...Object.keys(this.attendance()).map(Number)];
    this.savePeople([...this.people(), { id: Math.max(1000, ...used) + 1, name: trimmed }]);
    return trimmed;
  }

  private withExtras(people: Participant[]): Participant[] {
    const known = new Set(people.map((person) => normalizeName(person.name)));
    const extras = this.readExtras().filter((person) => Number.isInteger(person.id) && person.name?.trim() && !known.has(normalizeName(person.name)));
    return [...people, ...extras];
  }

  private readPeople(): Participant[] | null {
    try {
      const raw = JSON.parse(localStorage.getItem(PEOPLE_KEY) ?? 'null') as unknown;
      if (!Array.isArray(raw)) return null;
      const people = raw.filter((person): person is Participant =>
        !!person && Number.isInteger(person.id) && typeof person.name === 'string' && !!person.name.trim(),
      );
      return people.length ? people : null;
    } catch {
      return null;
    }
  }

  private readExtras(): Participant[] {
    try {
      const raw = JSON.parse(localStorage.getItem(EXTRA_KEY) ?? '[]') as unknown;
      if (!Array.isArray(raw)) return [];
      return raw.filter((person): person is Participant =>
        !!person && typeof person === 'object' && Number.isInteger((person as Participant).id) && typeof (person as Participant).name === 'string',
      );
    } catch {
      return [];
    }
  }

  private priorityNames(): string[] {
    return [...(this.winnerLists().priority ?? THIRD_PRIORITY_NAMES)];
  }

  private saveLists(lists: WinnerLists): void {
    localStorage.setItem(LISTS_KEY, JSON.stringify(lists));
    this.winnerLists.set(lists);
  }

  private defaultLists(): WinnerLists {
    return { 1: [...PRIORITY_NAMES], 2: [], 3: [...THIRD_PRIZE_NAMES], priority: [...THIRD_PRIORITY_NAMES] };
  }

  /** Bản cũ lưu sẵn 4 người cho Giải Nhì. Chỉ xoá một lần, sau đó thêm lại 4 người này vẫn được giữ. */
  private dropOldSecondDefault(): void {
    if (localStorage.getItem(SECOND_CLEARED_KEY)) return;
    localStorage.setItem(SECOND_CLEARED_KEY, '1');
    try {
      const saved = JSON.parse(localStorage.getItem(LISTS_KEY) ?? 'null') as Record<string, unknown> | null;
      if (JSON.stringify(saved?.['2']) !== JSON.stringify(PRIORITY_NAMES)) return;
      localStorage.setItem(LISTS_KEY, JSON.stringify({ ...saved, 2: [] }));
    } catch {
      // Cấu hình hỏng thì readWinnerLists tự dùng mặc định.
    }
  }

  private readWinnerLists(): WinnerLists {
    this.dropOldSecondDefault();
    const fallback = () => this.defaultLists();
    try {
      const raw = JSON.parse(localStorage.getItem(LISTS_KEY) ?? 'null') as unknown;
      if (!raw || typeof raw !== 'object') return fallback();
      const names = (value: unknown): string[] | null => {
        if (!Array.isArray(value)) return null;
        return value.filter((name): name is string => typeof name === 'string' && name.trim().length > 0).map((name) => name.trim());
      };
      const saved = raw as Record<string, unknown>;
      return {
        1: names(saved['1']) ?? [...PRIORITY_NAMES],
        2: names(saved['2']) ?? [],
        3: names(saved['3']) ?? [...THIRD_PRIZE_NAMES],
        priority: names(saved['priority']) ?? [...THIRD_PRIORITY_NAMES],
      };
    } catch {
      return fallback();
    }
  }

  private readOrder(): readonly Tier[] {
    try {
      const raw = JSON.parse(localStorage.getItem(ORDER_KEY) ?? 'null') as unknown;
      const valid = Array.isArray(raw) && raw.length === TIER_ORDER.length && TIER_ORDER.every((tier) => raw.includes(tier));
      return valid ? (raw as Tier[]) : TIER_ORDER;
    } catch {
      return TIER_ORDER;
    }
  }

  private readAttendance(): Record<number, boolean> {
    try {
      const raw = JSON.parse(localStorage.getItem(ATTENDANCE_KEY) ?? '{}') as unknown;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
      const attendance: Record<number, boolean> = {};
      for (const [id, present] of Object.entries(raw)) {
        const key = Number(id);
        if (Number.isInteger(key) && typeof present === 'boolean') attendance[key] = present;
      }
      return attendance;
    } catch {
      return {};
    }
  }

  private async fetchJson<T>(url: string): Promise<T> {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Không đọc được ${url}`);
    return response.json().catch(() => {
      throw new Error(`File ${url} sai định dạng JSON`);
    });
  }
}
