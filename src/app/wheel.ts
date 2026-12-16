import { Component, ElementRef, effect, input, output, viewChild } from '@angular/core';
import { indexAtPointer, spinProgress, stopRotation } from './domain/draw';

/** Hệ toạ độ vẽ 1000 x 1000; ảnh thật gấp PIXELS lần để nét trên màn LED/4K. */
const SIZE = 1000;
const PIXELS = 2;
/** Số vòng mỗi lượt quay; nhiều hơn thì các ô màu lướt quá nhanh, gây lóa mắt. */
const TURNS = 10;
const CENTER = SIZE / 2;
const RADIUS = 470;
/** Màu lấy từ banner sự kiện: [nền ô, màu chữ]. */
const COLORS = [
  ['#0a66e0', '#ffffff'],
  ['#ffc629', '#001063'],
  ['#062a86', '#ffffff'],
  ['#0bd8fd', '#001063'],
];
/** Quá số ô này thì tên trên vòng không đọc được nữa nên không vẽ. */
const MAX_LABELS = 150;

@Component({
  selector: 'app-wheel',
  template: `<canvas #canvas width="2000" height="2000" role="img" aria-label="Vòng quay may mắn"></canvas>`,
})
export class Wheel {
  readonly names = input.required<string[]>();
  /** Phát tên đang nằm dưới kim mỗi khi đổi ô. */
  readonly passed = output<string>();

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly face = document.createElement('canvas');
  private readonly frame = document.createElement('canvas');
  private rotation = 0;

  constructor() {
    this.paintFrame();
    effect(() => {
      const names = this.names();
      this.canvas();
      this.rotation = 0;
      this.paintFace(names);
      this.render();
      // Vẽ lại khi font đã tải xong.
      void document.fonts.load('700 24px Montserrat', names.join('')).then(() => {
        this.paintFace(this.names());
        this.render();
      });
    });
  }

  spinTo(index: number, duration: number): Promise<void> {
    const names = this.names();
    const from = this.rotation;
    const to = stopRotation(from, index, names.length, TURNS, (Math.random() - 0.5) * 0.7);
    let last = indexAtPointer(from, names.length);
    let start: number | undefined;
    return new Promise((resolve) => {
      const frame = (time: number) => {
        start ??= time;
        const progress = Math.min(1, (time - start) / duration);
        this.rotation = from + (to - from) * spinProgress(progress);
        this.render();
        const current = indexAtPointer(this.rotation, names.length);
        if (current !== last) {
          last = current;
          this.passed.emit(names[current]);
        }
        if (progress < 1) requestAnimationFrame(frame);
        else resolve();
      };
      requestAnimationFrame(frame);
    });
  }

  /** Vẽ sẵn mặt vòng một lần; khi quay chỉ xoay ảnh này. */
  private paintFace(names: string[]): void {
    const ctx = this.prepare(this.face);
    const count = Math.max(names.length, 1);
    const segment = (2 * Math.PI) / count;
    const labelled = names.length > 0 && names.length <= MAX_LABELS;
    const fontSize = Math.min(26, 380 * segment * 0.65);
    ctx.translate(CENTER, CENTER);
    for (let i = 0; i < count; i++) {
      // Tránh ô cuối trùng màu với ô đầu.
      const [fill, text] = i === count - 1 && i % COLORS.length === 0 ? COLORS[2] : COLORS[i % COLORS.length];
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, RADIUS, i * segment, (i + 1) * segment);
      ctx.fillStyle = fill;
      ctx.fill();
      if (labelled) {
        ctx.strokeStyle = '#ffffff59';
        ctx.lineWidth = Math.min(2, segment * 12);
        ctx.stroke();
        ctx.save();
        ctx.rotate((i + 0.5) * segment);
        ctx.fillStyle = text;
        ctx.font = `700 ${fontSize}px Montserrat, sans-serif`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(names[i], RADIUS - 18, 0, RADIUS - 110);
        ctx.restore();
      }
    }
  }

  private render(): void {
    const canvas = this.canvas().nativeElement;
    const ctx = canvas.getContext('2d')!;
    const half = canvas.width / 2;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(this.rotation);
    ctx.drawImage(this.face, -half, -half);
    ctx.restore();
    ctx.drawImage(this.frame, 0, 0);
  }

  private prepare(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
    canvas.width = canvas.height = SIZE * PIXELS;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(PIXELS, PIXELS);
    return ctx;
  }

  /** Phần đứng yên (vành, tâm, kim), vẽ một lần. */
  private paintFrame(): void {
    const ctx = this.prepare(this.frame);
    // Vành vàng ánh kim, viền sáng cyan.
    const gold = ctx.createLinearGradient(0, 0, SIZE, SIZE);
    ['#fff3b0', '#e7a10a', '#ffe63c', '#f4963f', '#ffe9a0'].forEach((color, i) => gold.addColorStop(i / 4, color));
    this.circle(ctx, RADIUS + 8);
    ctx.save();
    ctx.shadowColor = '#0bd8fd';
    ctx.shadowBlur = 24;
    ctx.lineWidth = 18;
    ctx.strokeStyle = gold;
    ctx.stroke();
    ctx.restore();

    this.circle(ctx, 72);
    ctx.fillStyle = gold;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    this.circle(ctx, 46);
    ctx.fillStyle = '#062a86';
    ctx.fill();
    ctx.fillStyle = '#ffe63c';
    ctx.font = '52px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', CENTER, CENTER + 3);

    // Kim chỉ kết quả ở đỉnh vòng.
    ctx.fillStyle = gold;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(CENTER, 92);
    ctx.lineTo(CENTER - 38, 5);
    ctx.lineTo(CENTER + 38, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  private circle(ctx: CanvasRenderingContext2D, radius: number): void {
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, radius, 0, 2 * Math.PI);
  }
}
