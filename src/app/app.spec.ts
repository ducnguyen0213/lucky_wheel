import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { DrawStore } from './draw.store';

/** Quay và xác nhận Giải Ba, Giải Nhì để tới lượt Giải Nhất. */
function skipToFirstPrize(store: DrawStore): void {
  // Giải Nhì quay ngẫu nhiên, nên cho một người ngoài danh sách Giải Nhất để kết quả test ổn định.
  while (store.winnerLists()[2].length) store.removeWinner(2, 0);
  store.addWinner(2, 'Lê Hải Long');
  for (let i = 0; i < 2; i++) {
    store.draw();
    store.settle('confirmed');
  }
}

describe('DrawStore', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });
  afterAll(() => localStorage.clear());

  it('lưu kết quả ngay khi quay nhưng chưa lộ ra trước khi xác nhận', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const store = TestBed.inject(DrawStore);
    await store.load();
    const total = store.candidates().length;

    const index = store.draw()!;
    const winner = store.roster()[index];
    expect(store.pending()?.personId).toBe(winner.id);
    expect(localStorage.getItem('lucky-draw.results')).toContain('pending');
    expect(store.winners().length).toBe(0);
    expect(store.tier()).toBe(3);
    expect(store.draw()).toBeNull();

    store.settle('confirmed');
    expect(store.tier()).toBe(2);
    expect(total).toBeGreaterThan(0);
    expect(store.candidates().some((p) => p.id === winner.id)).toBeFalse();
  });

  it('Giải Nhất lấy người ưu tiên có mặt và bỏ qua người vắng', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const store = TestBed.inject(DrawStore);
    await store.load();

    skipToFirstPrize(store);
    store.draw();
    expect(store.pending()?.personName).toBe('Phạm Thị Son');
    store.settle('absent');
    expect(store.roster().find((p) => p.name === 'Phạm Thị Son')?.present).toBeFalse();

    store.draw();
    expect(store.pending()?.personName).toBe('Vũ Trọng Đức');
  });

  it('dừng ở Giải Nhì khi cả danh sách ưu tiên vắng mặt', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const store = TestBed.inject(DrawStore);
    await store.load();
    for (const name of ['Phạm Thị Son', 'Vũ Trọng Đức', 'Nguyễn Thị Thúy Mai', 'Lê Thị Phượng']) {
      store.setPresent(store.roster().find((p) => p.name === name)!.id, false);
    }
    for (const name of ['Phạm Thị Son', 'Vũ Trọng Đức']) store.addWinner(2, name);
    store.draw();
    store.settle('confirmed');

    expect(store.tier()).toBe(2);
    expect(store.draw()).toBeNull();
    expect(store.pending()).toBeUndefined();
    expect(store.unavailable()).toContain('Không đủ điều kiện quay Giải Nhì');
    expect(store.candidates().length).toBe(0);
  });

  it('quay lại từ đầu xoá kết quả và trạng thái có mặt', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const store = TestBed.inject(DrawStore);
    await store.load();
    const son = store.roster().find((p) => p.name === 'Phạm Thị Son')!;
    store.setPresent(son.id, false);
    store.draw();
    store.settle('confirmed');

    store.reset();

    expect(store.results()).toEqual([]);
    expect(store.winners()).toEqual([]);
    expect(localStorage.getItem('lucky-draw.results')).toBe('[]');
    expect(localStorage.getItem('lucky-draw.attendance')).toBeNull();
    expect(store.roster().find((p) => p.id === son.id)?.present).toBeTrue();
    expect(store.tier()).toBe(3);
    skipToFirstPrize(store);
    expect(store.roster().find((p) => p.id === son.id)?.present).toBeTrue();
  });

  it('thêm người vào Giải Nhất thì người đó được xét khi những người trước không đủ điều kiện', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const store = TestBed.inject(DrawStore);
    await store.load();
    store.addWinner(1, 'Hoàng Văn Hội');
    for (const name of ['Phạm Thị Son', 'Vũ Trọng Đức', 'Nguyễn Thị Thúy Mai', 'Lê Thị Phượng']) {
      store.setPresent(store.roster().find((p) => p.name === name)!.id, false);
    }
    store.draw();
    store.settle('confirmed');
    store.addWinner(2, 'Lê Hải Long');

    store.draw();
    store.settle('confirmed');
    store.draw();
    expect(store.pending()?.personName).toBe('Hoàng Văn Hội');
    expect(localStorage.getItem('lucky-draw.winner-lists')).toContain('Hoàng Văn Hội');

    store.removeWinner(1, store.winnerLists()[1].length - 1);
    expect(store.winnerLists()[1]).not.toContain('Hoàng Văn Hội');
  });

  it('thêm, sửa, xoá người trên vòng quay và giữ lại sau khi tải lại', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const store = TestBed.inject(DrawStore);
    await store.load();
    const total = store.roster().length;

    expect(store.addPerson('  Người   Thêm ')).toBeTrue();
    expect(store.addPerson('người thêm')).toBeFalse();
    const son = store.roster().find((p) => p.name === 'Phạm Thị Son')!;
    expect(store.renamePerson(son.id, 'Lê Hải Long')).toBeFalse();
    expect(store.renamePerson(son.id, 'Phạm Thị Sơn')).toBeTrue();
    expect(store.winnerLists()[1][0]).toBe('Phạm Thị Sơn');
    store.removePerson(son.id);
    await store.load();

    expect(store.roster().length).toBe(total);
    expect(store.roster().some((p) => p.name === 'Người Thêm')).toBeTrue();
    expect(store.roster().some((p) => p.id === son.id)).toBeFalse();
    expect(store.winnerLists()[1]).not.toContain('Phạm Thị Sơn');

    store.restorePeople();
    expect(store.roster().length).toBe(total);
    expect(store.roster().some((p) => p.name === 'Phạm Thị Son')).toBeTrue();
  });

  it('đổi được thứ tự quay giải và giữ lại sau khi tải lại', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const store = TestBed.inject(DrawStore);
    await store.load();
    store.moveTier(1, -1);
    store.moveTier(1, -1);

    expect(store.tierOrder()).toEqual([1, 3, 2]);
    expect(store.tier()).toBe(1);
    expect(localStorage.getItem('lucky-draw.tier-order')).toBe('[1,3,2]');
  });

  it('đổi được hai người chia 50/50 của Giải Ba', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const store = TestBed.inject(DrawStore);
    await store.load();
    expect(store.winnerLists().priority).toEqual(['Nguyễn Đình Thi', 'Hoàng Trung Kiên']);
    store.removeThirdPriority(0);
    store.addThirdPriority('Hoàng Văn Hội');
    expect(store.winnerLists().priority).toEqual(['Hoàng Trung Kiên', 'Hoàng Văn Hội']);
    store.addThirdPriority('Lê Hải Long');
    expect(store.winnerLists().priority).toEqual(['Hoàng Trung Kiên', 'Hoàng Văn Hội']);
  });

  it('cấu hình Giải Ba thay danh sách người được xét', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const store = TestBed.inject(DrawStore);
    await store.load();
    expect(store.winnerLists()[3]).toContain('Nguyễn Đình Thi');
    while (store.winnerLists()[3].length) store.removeWinner(3, 0);
    store.addWinner(3, 'Hoàng Văn Hội');

    store.draw();
    expect(store.pending()?.personName).toBe('Hoàng Văn Hội');
  });

  it('thêm được người ngoài danh sách gốc và người đó có trên vòng quay', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const store = TestBed.inject(DrawStore);
    await store.load();
    const before = store.roster().length;
    store.addWinner(1, 'Người Mới Ngoài Danh Sách');

    expect(store.roster().length).toBe(before + 1);
    expect(store.roster().some((p) => p.name === 'Người Mới Ngoài Danh Sách')).toBeTrue();
    for (const name of ['Phạm Thị Son', 'Vũ Trọng Đức', 'Nguyễn Thị Thúy Mai', 'Lê Thị Phượng']) {
      store.setPresent(store.roster().find((p) => p.name === name)!.id, false);
    }
    store.addWinner(2, 'Lê Hải Long');
    skipToFirstPrize(store);
    store.draw();
    expect(store.pending()?.personName).toBe('Người Mới Ngoài Danh Sách');
  });
});
