import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { DrawStore } from './draw.store';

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
    expect(store.tier()).toBe(1);
    expect(store.draw()).toBeNull();

    store.settle('confirmed');
    expect(store.tier()).toBe(2);
    expect(store.candidates().length).toBe(total - 1);
    expect(store.candidates().some((p) => p.id === winner.id)).toBeFalse();
  });

  it('Giải Nhất lấy người ưu tiên có mặt và bỏ qua người vắng', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const store = TestBed.inject(DrawStore);
    await store.load();

    store.draw();
    expect(store.pending()?.personName).toBe('Phạm Thị Son');
    store.settle('absent');
    expect(store.roster().find((p) => p.name === 'Phạm Thị Son')?.present).toBeFalse();

    store.draw();
    expect(store.pending()?.personName).toBe('Vũ Trọng Đức');
  });

  it('không quay Giải Nhất khi cả danh sách ưu tiên vắng mặt', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const store = TestBed.inject(DrawStore);
    await store.load();
    for (const name of ['Phạm Thị Son', 'Vũ Trọng Đức', 'Nguyễn Thị Thúy Mai', 'Lê Thị Phượng']) {
      store.setPresent(store.roster().find((p) => p.name === name)!.id, false);
    }

    expect(store.draw()).toBeNull();
    expect(store.pending()).toBeUndefined();
    expect(store.unavailable()).toContain('Không chọn người ngoài danh sách');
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
    expect(store.tier()).toBe(1);
    store.draw();
    expect(store.pending()?.personName).toBe('Phạm Thị Son');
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
    expect(store.pending()?.personName).toBe('Hoàng Văn Hội');
    expect(localStorage.getItem('lucky-draw.winner-lists')).toContain('Hoàng Văn Hội');

    store.removeWinner(1, store.winnerLists()[1].length - 1);
    expect(store.winnerLists()[1]).not.toContain('Hoàng Văn Hội');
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
    store.settle('confirmed');
    store.draw();
    store.settle('confirmed');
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
    store.draw();
    expect(store.pending()?.personName).toBe('Người Mới Ngoài Danh Sách');
  });
});
