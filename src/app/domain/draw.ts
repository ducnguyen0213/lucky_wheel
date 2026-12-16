/** Logic quay thưởng thuần TypeScript, không phụ thuộc Angular. */

export type Tier = 1 | 2 | 3;

/** Thứ tự quay mặc định: Ba → Nhì → Nhất. Đổi được ở màn cấu hình. */
export const TIER_ORDER: readonly Tier[] = [3, 2, 1];
export const TIER_NAMES: Record<Tier, string> = { 1: 'Giải Nhất', 2: 'Giải Nhì', 3: 'Giải Ba' };

export interface Participant {
  id: number;
  name: string;
  active?: boolean;
  /** false = vắng mặt, không được xét giải. Bỏ trống nghĩa là có mặt. */
  present?: boolean;
}

/** Danh sách mặc định của Giải Nhất, xét theo thứ tự. */
export const PRIORITY_NAMES = ['Phạm Thị Son', 'Vũ Trọng Đức', 'Nguyễn Thị Thúy Mai', 'Lê Thị Phượng'] as const;

/** Giải Ba: đúng những người này, không thêm người ngoài danh sách. */
export const THIRD_PRIZE_NAMES = [
  'Nguyễn Hữu Đức', 'Trần Chí Công', 'Trần Thanh Phương', 'Nguyễn Đình Thi',
  'Nguyễn Đắc Kiên', 'Phạm Hồng Sơn', 'Hoàng Trung Kiên', 'Lê Văn Hùng', 'Vũ Thị Minh Phượng'
] as const;

/** Hai người này được xét trước. Cả hai đủ điều kiện thì mỗi người xác suất 1/2. */
export const THIRD_PRIORITY_NAMES = ['Nguyễn Đình Thi', 'Hoàng Trung Kiên'] as const;

/** Khách mời: vẫn hiện trên vòng quay nhưng không được trúng Giải Nhì và Giải Ba, kể cả khi được thêm vào cột giải. */
export const GUEST_NAMES = [
  'Lê Khắc Thuyết', 'Bùi Anh Tuấn', 'Phạm Văn Dinh', 'Lê Văn Thuỷ', 'Phạm Văn Giáp', 'Phạm Đức Nghiệm',
  'Nguyễn Thế Tĩnh', 'Nguyễn Minh Nghĩa', 'Hoàng Văn Hội', 'Lê Xuân Lâm', 'Hy Thanh Tùng', 'Trần Văn Dũng',
  'Phạm Thị Mai Hương',
] as const;

/** Những người này không được trúng Giải Nhì. Các giải khác không bị ảnh hưởng. */
export const SECOND_EXCLUDED_NAMES = [
  'Nguyễn Thị Uyên', 'Phạm Hồng Diễm', 'Lê Thị Mỹ Lệ', 'Nguyễn Thị Thu Thùy', 'Nguyễn Thị Thu Trang',
  'Nguyễn Thị Thùy Linh', 'Nguyễn Thị Kim Dung', 'Trần Xuân Lộc', 'Đỗ Mạnh Thắng', 'Phạm Hồng Sơn',
] as const;

/** Chỉ hiển thị trên vòng quay, không được trúng giải nào. */
export const WHEEL_ONLY_NAMES = [
  'Nguyễn Anh Tuấn', 'Đặng Văn Bình', 'Nguyễn Đắc Yên', 'Nguyễn Anh Dương', 'Trình Hữu Công Minh',
  'Phạm Đức Hải', 'Trần Mã Lai', 'Đồng Thị Anh', 'Phạm Công Vinh', 'Lê Đức Tuấn',
  'Lưu Hữu Hòa', 'Nguyễn Cao Thắng', 'Nguyễn Hồng Giang', 'Vũ Thế Linh', 'Phạm Văn Long',
  'Lê Minh Tuấn', 'Khổng Bùi Trung', 'Bùi Tiến Dũng', 'Phạm Bá Ngọc',
] as const;

/** Danh sách người được xét từng hạng. Chỉ Giải Nhất xét theo thứ tự. */
export interface WinnerLists {
  1: readonly string[];
  2: readonly string[];
  3: readonly string[];
  /** Giải Ba: những người này được xét trước và chia đều. Thiếu thì dùng danh sách mặc định. */
  priority?: readonly string[];
}

export function namesForTier(tier: Tier, lists?: WinnerLists): readonly string[] {
  if (tier === 3) return lists?.[3] ?? THIRD_PRIZE_NAMES;
  if (tier === 2) return lists?.[2] ?? [];
  return lists?.[1] ?? PRIORITY_NAMES;
}

export function normalizeName(name: string): string {
  return name.normalize('NFC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('vi');
}

export function unavailableMessage(tier: Tier): string {
  if (tier === 1) return 'Toàn bộ danh sách ưu tiên Giải Nhất không đủ điều kiện. Không chọn người ngoài danh sách.';
  if (tier === 2) return 'Không đủ điều kiện quay Giải Nhì.';
  return 'Không đủ điều kiện quay Giải Ba. Không chọn người ngoài danh sách.';
}

export interface Prize {
  id: number;
  tier: Tier;
  name: string;
  image: string;
  /** Ảnh đã tách nền, dùng ở màn tổng kết. */
  cutout?: string;
  quantity: number;
}

/** pending: đã chọn và lưu, chờ người tổ chức xác nhận. */
export type ResultStatus = 'pending' | 'confirmed' | 'absent';

export interface DrawResult {
  tier: Tier;
  prizeId: number;
  prizeName: string;
  personId: number;
  personName: string;
  drawnAt: string;
  status: ResultStatus;
}

const randomUint32 = () => crypto.getRandomValues(new Uint32Array(1))[0];

/** Số nguyên ngẫu nhiên trong [0, n), không lệch xác suất (rejection sampling). */
export function secureIndex(n: number, next: () => number = randomUint32): number {
  if (!Number.isInteger(n) || n < 1) throw new Error('Danh sách quay đang trống');
  const limit = Math.floor(2 ** 32 / n) * n;
  let value = next();
  while (value >= limit) value = next();
  return value % n;
}

/**
 * Người được xét ở hạng `tier`: nằm trong danh sách của hạng đó, đang có mặt,
 * và chưa trúng giải nào. Kết quả giữ đúng thứ tự trong danh sách.
 * Kết quả `absent` không chặn — trạng thái có mặt mới quyết định người đó có được xét lại hay không.
 */
export function eligible(
  tier: Tier,
  people: readonly Participant[],
  results: readonly DrawResult[],
  lists?: WinnerLists,
): Participant[] {
  const won = new Set(results.filter((r) => r.status !== 'absent').map((r) => r.personId));
  const byName = new Map<string, Participant>();
  for (const person of people) {
    const key = normalizeName(person.name);
    if (!byName.has(key)) byName.set(key, person);
  }
  let names = namesForTier(tier, lists);
  // Giải Nhì chưa chọn ai: quay cả danh sách, trừ người được xét Giải Nhất và hai người 50/50 của Giải Ba.
  if (tier === 2 && !names.length) {
    const reserved = new Set([...namesForTier(1, lists), ...(lists?.priority ?? THIRD_PRIORITY_NAMES)].map(normalizeName));
    names = people.map((person) => person.name).filter((name) => !reserved.has(normalizeName(name)));
  }
  const blocked = new Set(
    [...WHEEL_ONLY_NAMES, ...(tier === 1 ? [] : GUEST_NAMES), ...(tier === 2 ? SECOND_EXCLUDED_NAMES : [])].map(normalizeName),
  );
  return names.filter((name) => !blocked.has(normalizeName(name))).flatMap((name) => {
    const person = byName.get(normalizeName(name));
    if (!person || person.active === false || person.present === false || won.has(person.id)) return [];
    return [person];
  });
}

/**
 * Giải Nhất: người đủ điều kiện đứng đầu danh sách ưu tiên.
 * Giải Nhì: quay đều trong danh sách đã cấu hình, hoặc cả danh sách nếu chưa chọn ai.
 * Giải Ba: người trong danh sách ưu tiên nếu còn đủ điều kiện, chia đều;
 * hết những người đó thì quay đều phần còn lại của danh sách đã cấu hình.
 * Hết người thì trả null — không chọn người ngoài danh sách.
 */
export function pickWinner(
  tier: Tier,
  people: readonly Participant[],
  results: readonly DrawResult[],
  next: () => number = randomUint32,
  lists?: WinnerLists,
): { person: Participant; index: number } | null {
  const pool = eligible(tier, people, results, lists);
  if (!pool.length) return null;
  if (tier === 1) return { person: pool[0], index: 0 };
  if (tier === 2) {
    const index = secureIndex(pool.length, next);
    return { person: pool[index], index };
  }
  const preferred = new Set((lists?.priority ?? THIRD_PRIORITY_NAMES).map(normalizeName));
  const priority = pool.filter((person) => preferred.has(normalizeName(person.name)));
  const drawing = priority.length ? priority : pool;
  const person = drawing[secureIndex(drawing.length, next)];
  return { person, index: pool.indexOf(person) };
}

const awarded = (results: readonly DrawResult[], prizeId: number) =>
  results.filter((r) => r.prizeId === prizeId && r.status !== 'absent').length;

/** Phần quà tiếp theo còn số lượng trong một hạng giải. */
export function nextPrize(tier: Tier, prizes: readonly Prize[], results: readonly DrawResult[]): Prize | undefined {
  return prizes.find((p) => p.tier === tier && awarded(results, p.id) < p.quantity);
}

export function remaining(tier: Tier, prizes: readonly Prize[], results: readonly DrawResult[]): number {
  return prizes
    .filter((p) => p.tier === tier)
    .reduce((sum, p) => sum + Math.max(0, p.quantity - awarded(results, p.id)), 0);
}

export function currentTier(
  prizes: readonly Prize[],
  results: readonly DrawResult[],
  order: readonly Tier[] = TIER_ORDER,
): Tier | null {
  return order.find((tier) => remaining(tier, prizes, results) > 0) ?? null;
}

export function validate(people: readonly Participant[], prizes: readonly Prize[]): string | null {
  if (!people.length) return 'Danh sách người tham gia đang trống.';
  if (people.some((p) => !Number.isInteger(p.id) || !p.name?.trim())) return 'Mỗi người cần có id và tên.';
  if (new Set(people.map((p) => p.id)).size !== people.length) return 'Danh sách người tham gia bị trùng id.';
  if (!prizes.length) return 'Danh sách quà đang trống.';
  if (prizes.some((p) => !TIER_ORDER.includes(p.tier) || !p.name?.trim() || !Number.isInteger(p.quantity) || p.quantity < 1))
    return 'Mỗi phần quà cần có tên, hạng giải (1-3) và số lượng từ 1.';
  if (new Set(prizes.map((p) => p.id)).size !== prizes.length) return 'Danh sách quà bị trùng id.';
  return null;
}

/** Góc quay (radian) để ô `index` nằm dưới kim ở đỉnh vòng. `offset` trong (-0.5, 0.5) là độ lệch trong ô. */
export function stopRotation(from: number, index: number, count: number, turns: number, offset = 0): number {
  const full = 2 * Math.PI;
  const target = -Math.PI / 2 - (index + 0.5 + offset) * (full / count);
  return from + turns * full + ((((target - from) % full) + full) % full);
}

/** Phần thời gian đầu vòng giữ nguyên tốc độ cao nhất, sau đó giảm dần về 0. */
const FULL_SPEED = 0.25;

/** Quãng đường đã quay (0..1) theo thời gian (0..1): nhanh ngay từ đầu, rồi chậm dần đến khi dừng. */
export function spinProgress(time: number): number {
  const total = FULL_SPEED + (1 - FULL_SPEED) / 3;
  if (time >= 1) return 1;
  if (time <= FULL_SPEED) return Math.max(0, time) / total;
  const slowing = (time - FULL_SPEED) / (1 - FULL_SPEED);
  return (FULL_SPEED + ((1 - FULL_SPEED) * (1 - (1 - slowing) ** 3)) / 3) / total;
}

/** Ô đang nằm dưới kim khi vòng ở góc `rotation`. */
export function indexAtPointer(rotation: number, count: number): number {
  const full = 2 * Math.PI;
  const angle = (((-Math.PI / 2 - rotation) % full) + full) % full;
  return Math.floor(angle / (full / count)) % count;
}
