import { Injectable, computed, signal } from '@angular/core';
import {
  DrawResult, Participant, Prize, ResultStatus, Tier, WinnerLists, currentTier, eligible, nextPrize, normalizeName,
  pickWinner, unavailableMessage, validate, PRIORITY_NAMES, THIRD_PRIZE_NAMES, THIRD_PRIORITY_NAMES, TIER_ORDER,
} from './domain/draw';

const STORAGE_KEY = 'lucky-draw.results';
const ATTENDANCE_KEY = 'lucky-draw.attendance';
const LISTS_KEY = 'lucky-draw.winner-lists';
const EXTRA_KEY = 'lucky-draw.extra-people';
const ORDER_KEY = 'lucky-draw.tier-order';
/** Mốc của bản cấu hình trên server đã áp vào máy này. */
const SYNCED_KEY = 'lucky-draw.synced-at';
const CONFIG_URL = '/api/config';

interface SharedConfig {
  updatedAt: string;
  lists: WinnerLists;
  extras: Participant[];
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
  /** Người được thêm ngoài file danh sách gốc. */
  private readonly extraPeople = signal<Participant[]>(this.readExtras());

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
      const roster = this.withExtras(people);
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
      body: JSON.stringify({ lists: this.winnerLists(), extras: this.extraPeople(), attendance: this.attendance(), order: this.tierOrder() }),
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
      localStorage.setItem(EXTRA_KEY, JSON.stringify(config.extras));
      localStorage.setItem(ATTENDANCE_KEY, JSON.stringify(config.attendance));
      localStorage.setItem(ORDER_KEY, JSON.stringify(config.order ?? TIER_ORDER));
      localStorage.setItem(SYNCED_KEY, config.updatedAt);
      this.tierOrder.set(this.readOrder());
      this.winnerLists.set(this.readWinnerLists());
      this.extraPeople.set(this.readExtras());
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
    this.retainExtras();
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
    this.retainExtras();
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
    // Tên mặc định đã bị bỏ trước đó có thể không còn trên vòng quay.
    defaults[tier].forEach((name) => this.ensurePerson(name));
    this.retainExtras();
  }

  private save(results: DrawResult[]): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(results));
    this.results.set(results);
  }

  private ensurePerson(name: string): string {
    const trimmed = name.replace(/\s+/g, ' ').trim();
    if (!trimmed) return '';
    const existing = this.people().find((person) => normalizeName(person.name) === normalizeName(trimmed));
    if (existing) return existing.name;
    const id = Math.max(1000, ...this.people().map((person) => person.id), ...this.extraPeople().map((person) => person.id)) + 1;
    const person: Participant = { id, name: trimmed };
    const extras = [...this.extraPeople(), person];
    localStorage.setItem(EXTRA_KEY, JSON.stringify(extras));
    this.extraPeople.set(extras);
    this.people.update((list) => [...list, person]);
    return trimmed;
  }

  /** Người thêm ngoài danh sách chỉ còn trên vòng quay khi vẫn được xét một giải. */
  private retainExtras(): void {
    const lists = this.winnerLists();
    const used = new Set([...lists[1], ...lists[2], ...lists[3], ...this.priorityNames()].map(normalizeName));
    const extras = this.extraPeople().filter((person) => used.has(normalizeName(person.name)));
    if (extras.length === this.extraPeople().length) return;
    const kept = new Set(extras.map((person) => person.id));
    const removed = new Set(this.extraPeople().filter((person) => !kept.has(person.id)).map((person) => person.id));
    localStorage.setItem(EXTRA_KEY, JSON.stringify(extras));
    this.extraPeople.set(extras);
    this.people.update((list) => list.filter((person) => !removed.has(person.id)));
  }

  private withExtras(people: Participant[]): Participant[] {
    const known = new Set(people.map((person) => normalizeName(person.name)));
    const extras = this.extraPeople().filter((person) => Number.isInteger(person.id) && person.name?.trim() && !known.has(normalizeName(person.name)));
    return [...people, ...extras];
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
    return { 1: [...PRIORITY_NAMES], 2: [...PRIORITY_NAMES], 3: [...THIRD_PRIZE_NAMES], priority: [...THIRD_PRIORITY_NAMES] };
  }

  private readWinnerLists(): WinnerLists {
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
        2: names(saved['2']) ?? [...PRIORITY_NAMES],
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
