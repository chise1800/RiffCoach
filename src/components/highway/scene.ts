import { standardTuning } from '../../services/audio/noteUtils';
import type { Feedback } from '../../services/highway/LiveScoring';
import { upperBound, type HighwayScore } from '../../services/highway/score';
import { loopPreview, type LoopRange } from '../../services/highway/repeater';

type Pen = CanvasRenderingContext2D;
const horizon = 5.5; // quarter notes
const scaleAt = (distance: number) => 1 / (1 + distance * 0.49);
const identity = (tick: number) => tick;
const onset = (group: HighwayScore['groups'][number]) => group.tick;

function line(c: Pen, x: number, y: number, x2: number, y2: number, color: string, width: number) {
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x2, y2);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

function glow(c: Pen, x: number, y: number, w: number, h: number, color: string) {
  c.save();
  c.translate(x, y);
  c.scale(w, h);
  const light = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  light.addColorStop(0, color);
  light.addColorStop(1, 'transparent');
  c.fillStyle = light;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}

// Cache the lights, speaker cabinets, road and neck at native resolution.
export function createScene(canvas: HTMLCanvasElement, timeline: HighwayScore, loop: LoopRange | null) {
  const score = loop ? loopPreview(timeline, loop, horizon * timeline.division) : timeline;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const ratio = window.devicePixelRatio || 1;
  const back = document.createElement('canvas');
  canvas.width = back.width = Math.round(w * ratio);
  canvas.height = back.height = Math.round(h * ratio);
  const c = canvas.getContext('2d')!;
  const bg = back.getContext('2d')!;
  c.scale(ratio, ratio);
  bg.scale(ratio, ratio);
  const style = getComputedStyle(canvas);
  const token = (name: string) => style.getPropertyValue('--' + name).trim();
  const colors = ['red', 'yellow', 'blue', 'orange', 'green', 'purple'].map(token);
  const [red, gold, blue, orange, green, purple] = colors;
  const white = token('primary');
  const base = token('base');
  const font = token('display');
  const cx = w / 2;
  const edge = Math.max(27, w * 0.064);
  const neck = w - 2 * edge;
  const fretWidth = neck / score.frets;
  const spacing = Math.min(24, h * 0.049);
  const bottom = h - 36;
  const hit = bottom - 5 * spacing;
  const vp = -h * 0.16;
  const far = scaleAt(horizon);
  const yAt = (s: number, lane = 0) => vp + (hit + lane * spacing - vp) * s;
  const xAt = (s: number, fret: number) => cx + (fret * fretWidth - neck / 2) * s;
  const sky = yAt(far);

  for (const side of [-1, 1]) {
    const light = side < 0 ? blue : purple;
    bg.save();
    bg.translate(cx, 0);
    bg.scale(side, 1);
    glow(bg, cx * 0.53, sky, cx, h * 0.55, light + '65');
    const size = Math.min(w * 0.13, h * 0.21);
    const x = cx - size * 0.62;
    const y = hit * 0.37;
    bg.fillStyle = base + 'e6';
    bg.fillRect(x - size / 2, y, size, size * 2);
    bg.strokeStyle = light + '44';
    bg.strokeRect(x - size / 2, y, size, size * 2);
    for (let i = 0; i < 2; i++) {
      const cy = y + size * (i + 0.5);
      const cone = bg.createRadialGradient(x, cy - 2, 0, x, cy, size * 0.45);
      cone.addColorStop(0, light + '42');
      cone.addColorStop(0.31, base);
      cone.addColorStop(0.36, light + '55');
      cone.addColorStop(0.41, base);
      cone.addColorStop(0.78, light + '30');
      cone.addColorStop(0.84, base);
      cone.addColorStop(0.94, light + '66');
      cone.addColorStop(1, base);
      bg.fillStyle = cone;
      bg.beginPath();
      bg.arc(x, cy, size * 0.45, 0, Math.PI * 2);
      bg.fill();
    }
    for (let i = 2; i < size * 2; i += 3) {
      line(bg, x - size / 2, y + i, x + size / 2, y + i, base + '60', 1);
    }
    for (let i = 0; i < 4; i++) {
      const source = cx * (0.48 + i * 0.135);
      const top = sky * 0.55 + i * 3;
      const beam = bg.createLinearGradient(0, top, 0, hit * 0.84);
      beam.addColorStop(0, white + '99');
      beam.addColorStop(0.15, light + '88');
      beam.addColorStop(1, 'transparent');
      bg.fillStyle = beam;
      bg.filter = 'blur(3px)';
      bg.beginPath();
      bg.moveTo(source, top);
      bg.lineTo(source - cx * 0.72, hit * 0.85);
      bg.lineTo(source - cx * 0.28, hit * 0.85);
      bg.fill();
      bg.filter = 'none';
      glow(bg, source, top, 24, 12, light);
      glow(bg, source, top, 9, 5, white);
    }
    bg.restore();
  }

  const road = bg.createLinearGradient(0, sky, 0, hit);
  road.addColorStop(0, blue + '40');
  road.addColorStop(0.23, base + 'ef');
  road.addColorStop(0.84, token('elevated'));
  road.addColorStop(1, blue + '26');
  bg.fillStyle = road;
  bg.beginPath();
  bg.moveTo(edge, hit);
  bg.lineTo(xAt(far, 0), sky);
  bg.lineTo(xAt(far, score.frets), sky);
  bg.lineTo(w - edge, hit);
  bg.fill();
  for (let i = 0; i <= score.frets; i++) {
    line(bg, xAt(far, i), sky, xAt(1, i), hit, white + '38', 1);
  }
  for (let i = 0; i < 27; i++) {
    const s = scaleAt(i / 5);
    const y = yAt(s);
    for (const side of [-1, 1]) {
      const x = cx + side * neck / 2 * s;
      line(bg, x, y, x + side * 17 * s, y, white + (i % 5 ? '45' : 'ce'), 1.5 * s);
    }
  }
  for (const side of [-1, 1]) {
    const rails = side < 0 ? [blue, gold, red] : [purple, green, orange];
    rails.forEach((color, i) => {
      const offset = side * (neck / 2 + 4 + i * 5);
      line(bg, cx + offset * far, sky, cx + offset, hit, color + '95', 1.5);
    });
  }
  glow(bg, cx, sky, w * 0.44, h * 0.18, blue + 'a0');
  glow(bg, cx, sky, w * 0.22, h * 0.035, white + 'da');
  const board = bg.createLinearGradient(0, hit - 7, 0, h);
  board.addColorStop(0, token('elevated'));
  board.addColorStop(1, base);
  bg.fillStyle = board;
  bg.fillRect(0, hit - 7, w, h - hit + 7);
  line(bg, 0, hit - 7, w, hit - 7, white + '9f', 1);
  for (let i = 0; i <= score.frets; i++) {
    const x = xAt(1, i);
    line(bg, x, hit - 6, x, bottom + 7, blue + '30', 5);
    line(bg, x, hit - 6, x, bottom + 7, white + 'a0', i === 0 ? 3 : 1.3);
    if (!i) continue;
    const marker = [0, 3, 5, 7, 9].includes(i % 12);
    bg.textAlign = 'center';
    bg.font = '600 ' + Math.min(15, fretWidth * 0.84) + 'px ' + font;
    bg.fillStyle = marker ? gold : token('secondary');
    bg.fillText(String(i), x - fretWidth / 2, h - 8);
    if (marker) {
      bg.beginPath();
      bg.arc(x - fretWidth / 2, hit + 2.5 * spacing, 3, 0, Math.PI * 2);
      bg.fillStyle = white + '5e';
      bg.fill();
    }
  }
  colors.forEach((color, lane) => {
    const y = hit + lane * spacing;
    const weight = 3.4 - lane * 0.35;
    line(bg, edge, y, w - edge, y, color + '38', weight + 4);
    line(bg, edge, y, w - edge, y, color, weight);
    line(bg, edge, y - weight / 4, w - edge, y - weight / 4, white + '5a', 0.7);
    bg.font = '600 13px ' + font;
    bg.fillStyle = white;
    bg.fillText(standardTuning[lane].label, edge / 2, y + 4);
    bg.fillStyle = color;
    bg.fillText(String(6 - lane), w - edge / 2, y + 4);
  });

  function block(x: number, y: number, width: number, height: number, color: string, label: string) {
    const left = x - width / 2;
    const top = y - height / 2;
    const depth = height * 0.22;
    c.fillStyle = color;
    c.shadowBlur = height * ratio * 0.56;
    c.shadowColor = color;
    c.beginPath();
    c.roundRect(left, top, width, height + depth, height * 0.15);
    c.fill();
    c.shadowBlur = 0;
    const bevel = c.createLinearGradient(0, top, 0, top + height + depth);
    bevel.addColorStop(0, white + 'ce');
    bevel.addColorStop(0.2, white + '32');
    bevel.addColorStop(0.76, 'transparent');
    bevel.addColorStop(0.82, base + '96');
    bevel.addColorStop(1, base + 'ca');
    c.fillStyle = bevel;
    c.fill();
    if (label === '0') {
      c.fillStyle = base + 'cd';
      c.fillRect(x - height, top, height * 2, height);
    }
    c.fillStyle = label === '0' ? white : base;
    c.font = '700 ' + height * 0.9 + 'px ' + font;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(label, x, y, width - 2);
  }

  function burst(x: number, y: number, color: string, age: number) {
    c.globalAlpha = 1 - age;
    line(c, edge, y, w - edge, y, color, 6);
    line(c, edge, y, w - edge, y, white, 2);
    glow(c, x, y, 56, 32, color);
    glow(c, x, y, 29, 16, white);
    for (let i = 0; i < 13; i++) {
      const angle = 0.15 + i * 0.236;
      const r = 9 + (32 + (i * 17) % 31) * age;
      const dx = Math.cos(angle);
      const dy = -Math.sin(angle);
      line(c, x + dx * r, y + dy * r, x + dx * (r + 6), y + dy * (r + 6), i % 3 ? color : white, 1.6);
    }
    c.globalAlpha = 1;
  }

  function reaction({ grade, note, time, offsetMs }: Feedback) {
    const elapsed = performance.now() - time;
    const age = Math.min(1, elapsed / 240);
    const x = note.fret ? xAt(1, note.fret - 0.5) : cx;
    const y = hit + note.lane * spacing;
    const color = colors[note.lane];
    if (grade === 'miss') {
      c.globalAlpha = (1 - age) * 0.82;
      line(c, edge, y, w - edge, y, base, spacing * 0.8);
      line(c, edge, y, w - edge, y, red, 3);
      glow(c, x, y, note.fret ? fretWidth : cx, spacing * 1.25, red);
    } else if (age < 1) {
      burst(x, y, color, age);
    }
    const tint = grade === 'miss' ? token('danger') : grade === 'perfect' ? gold : green;
    const label = grade === 'miss' ? 'МИМО' : grade === 'perfect' ? 'PERFECT!' :
      Math.abs(offsetMs) <= 120 ? 'GOOD!' : offsetMs < 0 ? 'GOOD! · РАНО' : 'GOOD! · ПОЗДНО';
    const top = hit - 44 - 11 * age;
    c.globalAlpha = Math.max(0, Math.min(1, (480 - elapsed) / 180));
    c.font = '700 20px ' + font;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const width = c.measureText(label).width + 36;
    c.fillStyle = base + 'ec';
    c.fillRect(cx - width / 2, top - 16, width, 34);
    line(c, cx - width / 2, top + 18, cx + width / 2, top + 18, tint, 2);
    c.shadowColor = tint;
    c.shadowBlur = 8 * ratio;
    c.fillStyle = tint;
    c.fillText(label, cx, top);
    c.shadowBlur = 0;
    c.globalAlpha = 1;
  }

  return (tick: number, ticksPerMs: number, playing: boolean, live: boolean, feedback?: Feedback) => {
    c.clearRect(0, 0, w, h);
    c.drawImage(back, 0, 0, w, h);
    const limit = tick + horizon * score.division;
    for (const times of [score.beats, score.measures]) {
      const bar = times === score.measures;
      for (let i = upperBound(times, tick, identity); i < times.length && times[i] < limit; i++) {
        const s = scaleAt((times[i] - tick) / score.division);
        const y = yAt(s);
        line(c, xAt(s, 0), y, xAt(s, score.frets), y, bar ? gold + 'b0' : white + '58', bar ? 2 : 1);
      }
    }

    // Far to near so nearer chords occlude the next ones. Keep only a short hit tail.
    for (let i = upperBound(score.groups, limit, onset) - 1; i >= 0; i--) {
      const group = score.groups[i];
      const delta = group.tick - tick;
      const age = -delta / (ticksPerMs * 190);
      if (age > 1) break;
      const distance = Math.max(0, delta / score.division);
      const s = scaleAt(distance);
      const height = spacing * s;
      const width = Math.min(fretWidth * 0.85, spacing * 2.1) * s;
      const opacity = Math.min(1, (horizon - distance) * 1.6) * (1 - Math.max(0, age));
      c.globalAlpha = opacity;
      const blocks = group.notes.map(note => ({
        x: note.fret ? xAt(s, note.fret - 0.5) : cx,
        y: yAt(s, note.lane),
        size: note.fret ? width : neck * s,
        note,
      }));
      if (blocks.length > 1) {
        const left = Math.min(...blocks.map(b => b.x - b.size / 2)) - 5 * s;
        const right = Math.max(...blocks.map(b => b.x + b.size / 2)) + 5 * s;
        const top = Math.min(...blocks.map(b => b.y)) - height * 0.78;
        const bottom = Math.max(...blocks.map(b => b.y)) + height * 0.95;
        c.fillStyle = blue + '27';
        c.strokeStyle = white + 'af';
        c.lineWidth = 1.5 * s;
        c.shadowBlur = 7 * ratio;
        c.shadowColor = blue;
        c.fillRect(left, top, right - left, bottom - top);
        c.strokeRect(left, top, right - left, bottom - top);
        c.shadowBlur = 0;
      }
      for (const { x, y, size, note } of blocks) {
        const color = colors[note.lane];
        if (playing && !live && age >= 0) burst(x, y, color, age);
        c.globalAlpha = opacity;
        if (note.fret && distance < 1.25) {
          const target = xAt(1, note.fret - 0.5);
          const targetY = hit + spacing * note.lane;
          c.globalAlpha *= 1 - distance / 1.25;
          line(c, x, y, target, targetY, color + '8a', 2);
          glow(c, target, targetY, fretWidth * 0.63, spacing, color);
          c.globalAlpha = opacity;
        }
        block(x, y, size, height, color, note.dead ? '×' : String(note.fret));
      }
      c.globalAlpha = 1;
    }
    if (playing && live && feedback) reaction(feedback);
  };
}
