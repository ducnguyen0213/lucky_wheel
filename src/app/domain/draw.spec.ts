import {
  DrawResult, Participant, Prize, Tier, currentTier, eligible, indexAtPointer, pickWinner, remaining, secureIndex,
  spinProgress, stopRotation, unavailableMessage, validate,
} from './draw';

const prizes: Prize[] = ([1, 2, 3] as Tier[]).map((n) => ({ id: n, tier: n, name: `Quà ${n}`, image: '', quantity: 1 }));
const people = [1, 2, 3].map((id) => ({ id, name: `Người ${id}` }));
const result = (tier: Tier, personId: number, status: DrawResult['status'] = 'confirmed'): DrawResult => ({
  tier, prizeId: tier, prizeName: '', personId, personName: '', drawnAt: '', status,
});

describe('draw', () => {
  it('quay theo thứ tự Ba, Nhì, Nhất rồi kết thúc', () => {
    expect(currentTier(prizes, [])).toBe(3);
    expect(currentTier(prizes, [result(3, 3)])).toBe(2);
    expect(currentTier(prizes, [result(3, 3), result(2, 2)])).toBe(1);
    expect(currentTier(prizes, [result(1, 1), result(2, 2), result(3, 3)])).toBeNull();
  });

  it('người vắng mặt không trừ quà', () => {
    expect(remaining(1, prizes, [result(1, 1, 'absent')])).toBe(1);
  });

  it('loại giá trị ngẫu nhiên gây lệch xác suất', () => {
    const values = [2 ** 32 - 1, 7];
    expect(secureIndex(3, () => values.shift()!)).toBe(1);
    expect(() => secureIndex(0)).toThrow();
  });

  it('vòng quay luôn dừng đúng ô đã chọn', () => {
    for (const count of [1, 2, 31, 500])
      for (let index = 0; index < count; index++)
        for (const offset of [-0.4, 0, 0.4])
          expect(indexAtPointer(stopRotation(12.3, index, count, 6, offset), count)).toBe(index);
  });

  it('quay nhanh lúc đầu, chỉ chậm dần và dừng hẳn ở cuối', () => {
    expect(spinProgress(0)).toBe(0);
    expect(spinProgress(1)).toBe(1);
    const speeds = Array.from({ length: 100 }, (_, i) => spinProgress((i + 1) / 100) - spinProgress(i / 100));
    for (let i = 1; i < speeds.length; i++) expect(speeds[i]).toBeLessThanOrEqual(speeds[i - 1] + 1e-12);
    expect(speeds[99]).toBeGreaterThan(0);
    expect(speeds[99]).toBeLessThan(speeds[0] / 100);
  });

  const priority = ['Phạm Thị Son', 'Vũ Trọng Đức', 'Nguyễn Thị Thúy Mai', 'Lê Thị Phượng'];
  const third = [
    'Nguyễn Hữu Đức', 'Trần Chí Công', 'Trần Thanh Phương', 'Nguyễn Đình Thi',
    'Nguyễn Đắc Kiên', 'Phạm Hồng Sơn', 'Hoàng Trung Kiên', 'Lê Văn Hùng', 'Vũ Thị Minh Phượng',
  ];
  const outsider = 'Người Ngoài Danh Sách';
  const secondLists = { 1: priority, 2: priority, 3: third };

  /** id ổn định theo tên, có một người không thuộc danh sách nào. */
  const cast = (absent: readonly string[] = []): Participant[] =>
    [outsider, ...priority, ...third].map((name, index) => ({ id: index + 1, name, present: !absent.includes(name) }));

  const idOf = (name: string) => cast().find((p) => p.name === name)!.id;

  const won = (tier: Tier, name: string): DrawResult => result(tier, idOf(name));

  it('khoá đúng danh sách ưu tiên và danh sách Giải Ba', () => {
    expect(eligible(1, cast(), []).map((p) => p.name)).toEqual(priority);
    expect(eligible(3, cast(), []).map((p) => p.name)).toEqual(third);
    expect(eligible(1, cast(), []).some((p) => p.name === outsider)).toBeFalse();
  });

  it('người ưu tiên thứ nhất có mặt được xét đầu tiên, không phụ thuộc random', () => {
    const picked = pickWinner(1, cast(), [], () => 3);
    expect(picked?.person.name).toBe('Phạm Thị Son');
    expect(picked?.index).toBe(0);
  });

  it('người ưu tiên thứ nhất vắng thì chuyển sang người tiếp theo', () => {
    expect(pickWinner(1, cast(['Phạm Thị Son']), [], () => 2)?.person.name).toBe('Vũ Trọng Đức');
    expect(pickWinner(1, cast(['Phạm Thị Son', 'Vũ Trọng Đức']), [])?.person.name).toBe('Nguyễn Thị Thúy Mai');
  });

  it('người đã trúng Giải Nhất bị loại khỏi Giải Nhì', () => {
    const results = [won(1, 'Phạm Thị Son')];
    expect(eligible(2, cast(), results, secondLists).map((p) => p.name)).toEqual(priority.slice(1));
    expect(pickWinner(2, cast(), results, () => 3, secondLists)?.person.name).toBe('Vũ Trọng Đức');
  });

  it('Giải Nhì chưa chọn ai thì quay cả danh sách, trừ người của Giải Nhất và hai người 50/50', () => {
    expect(eligible(2, cast(), []).map((p) => p.name)).toEqual([outsider, ...third.filter((name) => !['Nguyễn Đình Thi', 'Hoàng Trung Kiên', 'Phạm Hồng Sơn'].includes(name))]);
    expect(eligible(2, cast([outsider, ...third]), [])).toEqual([]);
  });

  it('Giải Nhì quay ngẫu nhiên trong danh sách, bỏ qua người vắng', () => {
    expect(pickWinner(2, cast(), [], () => 0, secondLists)?.person.name).toBe('Phạm Thị Son');
    expect(pickWinner(2, cast(), [], () => 3, secondLists)?.person.name).toBe('Lê Thị Phượng');
    expect(pickWinner(2, cast(['Phạm Thị Son']), [], () => 2, secondLists)?.person.name).toBe('Lê Thị Phượng');
  });

  it('khách mời không trúng Giải Nhì và Ba, kể cả khi được thêm vào cột', () => {
    const people = [{ id: 1, name: 'Hoàng Văn Hội' }, { id: 2, name: 'Người Thường' }];
    const lists = { 1: ['Hoàng Văn Hội'], 2: ['Hoàng Văn Hội', 'Người Thường'], 3: ['Hoàng Văn Hội', 'Người Thường'] };
    for (const tier of [2, 3] as Tier[])
      expect(eligible(tier, people, [], lists).map((p) => p.name)).toEqual(['Người Thường']);
    expect(eligible(2, people, [], { ...lists, 1: [], 2: [] }).map((p) => p.name)).toEqual(['Người Thường']);
    expect(eligible(1, people, [], lists).map((p) => p.name)).toEqual(['Hoàng Văn Hội']);
  });

  it('người bị loại riêng không trúng Giải Nhì nhưng vẫn được xét Giải Ba', () => {
    const people = [{ id: 1, name: 'Phạm Hồng Sơn' }, { id: 2, name: 'Người Thường' }];
    const lists = { 1: [], 2: [], 3: ['Phạm Hồng Sơn'] };
    expect(eligible(2, people, [], lists).map((p) => p.name)).toEqual(['Người Thường']);
    expect(eligible(2, people, [], { ...lists, 2: ['Phạm Hồng Sơn'] })).toEqual([]);
    expect(eligible(3, people, [], lists).map((p) => p.name)).toEqual(['Phạm Hồng Sơn']);
  });

  it('người chỉ hiển thị trên vòng quay không trúng giải nào', () => {
    const people = [{ id: 1, name: 'Phạm Bá Ngọc' }];
    const lists = { 1: ['Phạm Bá Ngọc'], 2: ['Phạm Bá Ngọc'], 3: ['Phạm Bá Ngọc'] };
    for (const tier of [1, 2, 3] as Tier[]) expect(eligible(tier, people, [], lists)).toEqual([]);
    expect(eligible(2, people, [], { ...lists, 2: [] })).toEqual([]);
  });

  it('toàn bộ người ưu tiên vắng thì không chọn người ngoài danh sách', () => {
    expect(pickWinner(1, cast(priority), [], () => 0)).toBeNull();
    expect(pickWinner(2, cast(priority), [], () => 0, secondLists)).toBeNull();
    expect(unavailableMessage(1)).toContain('Không chọn người ngoài danh sách');
    expect(unavailableMessage(2)).toBe('Không đủ điều kiện quay Giải Nhì.');
  });

  it('người trúng Giải Nhất hoặc Nhì không xuất hiện trong danh sách Giải Ba', () => {
    const results = [won(1, 'Nguyễn Hữu Đức'), won(2, 'Trần Chí Công')];
    const pool = eligible(3, cast(), results).map((p) => p.name);
    expect(pool).not.toContain('Nguyễn Hữu Đức');
    expect(pool).not.toContain('Trần Chí Công');
    expect(pool).not.toContain('Phạm Thị Son');
    expect(pool).toEqual(third.slice(2));
  });

  const thirdPriority = ['Nguyễn Đình Thi', 'Hoàng Trung Kiên'];

  it('Giải Ba ưu tiên Nguyễn Đình Thi hoặc Hoàng Trung Kiên, mỗi người 1/2', () => {
    expect(pickWinner(3, cast(), [], () => 0)?.person.name).toBe('Nguyễn Đình Thi');
    expect(pickWinner(3, cast(), [], () => 1)?.person.name).toBe('Hoàng Trung Kiên');

    const counts = new Map<string, number>(thirdPriority.map((name) => [name, 0]));
    let seed = 1;
    const next = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0);
    const rounds = 4000;
    for (let i = 0; i < rounds; i++) {
      const name = pickWinner(3, cast(), [], next)!.person.name;
      expect(thirdPriority).toContain(name);
      counts.set(name, counts.get(name)! + 1);
    }
    for (const name of thirdPriority) expect(Math.abs(counts.get(name)! / rounds - 1 / 2)).toBeLessThan(0.04);
  });

  it('chỉ một người ưu tiên Giải Ba đủ điều kiện thì người đó được chọn', () => {
    expect(pickWinner(3, cast(['Nguyễn Đình Thi']), [], () => 4)?.person.name).toBe('Hoàng Trung Kiên');
    expect(pickWinner(3, cast(['Hoàng Trung Kiên']), [], () => 4)?.person.name).toBe('Nguyễn Đình Thi');
    expect(pickWinner(3, cast(), [won(1, 'Nguyễn Đình Thi')], () => 0)?.person.name).toBe('Hoàng Trung Kiên');
  });

  it('cả hai người ưu tiên Giải Ba không đủ điều kiện thì quay đều người còn lại', () => {
    const people = cast(thirdPriority);
    const rest = third.filter((name) => !thirdPriority.includes(name));
    const hits = new Set<string>();
    for (let i = 0; i < rest.length; i++) hits.add(pickWinner(3, people, [], () => i)!.person.name);
    expect(hits).toEqual(new Set(rest));
    expect(pickWinner(3, people, [], () => 0)?.person.name).not.toBe(outsider);
  });

  it('quay nhiều lượt Giải Ba không trùng người trúng', () => {
    const results: DrawResult[] = [];
    const winners: string[] = [];
    for (let round = 0; round < third.length; round++) {
      const picked = pickWinner(3, cast(), results, () => 0);
      expect(picked).not.toBeNull();
      expect(winners).not.toContain(picked!.person.name);
      winners.push(picked!.person.name);
      results.push(result(3, picked!.person.id));
    }
    expect(winners).toEqual([
      'Nguyễn Đình Thi', 'Hoàng Trung Kiên',
      'Nguyễn Hữu Đức', 'Trần Chí Công', 'Trần Thanh Phương', 'Nguyễn Đắc Kiên', 'Phạm Hồng Sơn', 'Lê Văn Hùng', 'Vũ Thị Minh Phượng',
    ]);
    expect(pickWinner(3, cast(), results)).toBeNull();
    expect(unavailableMessage(3)).toContain('Không chọn người ngoài danh sách');
  });

  it('Giải Ba dùng danh sách đã cấu hình và không chọn người ngoài danh sách đó', () => {
    const lists = { 1: priority, 2: priority, 3: ['Nguyễn Đình Thi', 'Hoàng Trung Kiên', 'Lê Văn Hùng'] };
    expect(eligible(3, cast(), [], lists).map((p) => p.name)).toEqual(lists[3]);
    expect(pickWinner(3, cast(), [], () => 0, lists)?.person.name).toBe('Nguyễn Đình Thi');
    expect(pickWinner(3, cast(), [], () => 1, lists)?.person.name).toBe('Hoàng Trung Kiên');
    expect(pickWinner(3, cast(['Nguyễn Đình Thi', 'Hoàng Trung Kiên']), [], () => 0, lists)?.person.name).toBe('Lê Văn Hùng');
  });

  it('Giải Ba chia đều đúng hai người ưu tiên đã cấu hình', () => {
    const lists = { 1: priority, 2: priority, 3: third, priority: ['Trần Chí Công', 'Lê Văn Hùng'] };
    expect(pickWinner(3, cast(), [], () => 0, lists)?.person.name).toBe('Trần Chí Công');
    expect(pickWinner(3, cast(), [], () => 1, lists)?.person.name).toBe('Lê Văn Hùng');
    expect(pickWinner(3, cast(['Trần Chí Công', 'Lê Văn Hùng']), [], () => 0, lists)?.person.name).toBe('Nguyễn Hữu Đức');
  });

  it('phát hiện dữ liệu không hợp lệ', () => {
    expect(validate(people, prizes)).toBeNull();
    expect(validate([...people, people[0]], prizes)).not.toBeNull();
    expect(validate(people, [])).not.toBeNull();
  });
});
