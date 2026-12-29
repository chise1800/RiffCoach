import { upperBound, type HighwayScore } from '../../services/highway/score';
import { loopPreview, type LoopRange } from '../../services/highway/repeater';
import { bounceY, chordLabel } from '../../services/highway/ribbon';
import type { Feedback } from '../../services/highway/LiveScoring';

type Group = HighwayScore['groups'][number];
type Pen = CanvasRenderingContext2D;
const onset = (group: Group) => group.tick;
const identity = (tick: number) => tick;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

function box(c: Pen, x: number, y: number, w: number, h: number, radius: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(x, y, w, h, radius);
  c.fill();
}

function dot(c: Pen, x: number, y: number, r: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, 2 * Math.PI);
  c.fill();
}

export function createRibbon(canvas: HTMLCanvasElement, score: HighwayScore, loop: LoopRange | null) {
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
  const color = (key: string) => style.getPropertyValue('--' + key).trim();
  const colors = ['red', 'yellow', 'blue', 'orange', 'green', 'purple'].map(color);
  const [red, yellow, blue, orange, green, purple] = colors;
  const roots: Record<string, string> = { C: purple, D: blue, E: green, F: yellow, G: red, A: orange, B: blue };
  const white = color('primary');
  const ink = color('base');
  const neutral = color('ribbon-open');
  const font = color('body');
  const measureLine = color('ribbon-light') + '90';
  const top = Math.round(h * 0.31);
  const floor = h - clamp(h * 0.135, 44, 62);
  const gap = (floor - top) / 6;
  const radius = Math.min(21, gap * 0.48);
  const ball = Math.max(5, radius * 0.44);
  const head = w * 0.225;
  const stringY = (lane: number) => top + (5.5 - lane) * gap;
  const mapX = (tick: number) => 18 + (w - 36) * tick / score.end;
  const mapY = (floor + h) / 2;
  const mapH = Math.round((h - floor) * 0.55);

  // Pick a stable scale for the whole track. Dense eighths need more room
  // than quarter notes, especially when a chord name has to fit between them.
  let quarter = clamp(w * 0.165, 88, 170);
  for (let i = 1; i < score.groups.length; i++) {
    const prev = score.groups[i - 1];
    const width = prev.notes.length > 1 ? 75 : 2 * radius + 6;
    quarter = Math.max(quarter, Math.min(240, width * score.division / (score.groups[i].tick - prev.tick)));
  }
  const px = quarter / score.division;
  const right = (w - head + 120) / px;
  const timeline = loop ? loopPreview(score, loop, right + score.division, (head + 100) / px) : score;
  const symbols = new Map<Group['notes'], string>();
  for (const group of score.groups) {
    if (group.notes.length > 1) symbols.set(group.notes, chordLabel(group.notes, group.chord));
  }
  const hue = (group: Group) => {
    const note = group.notes[0];
    const label = symbols.get(group.notes);
    if (label) return roots[label[0]] ?? colors[note.lane];
    return note.fret === 0 || note.dead ? neutral : colors[note.lane];
  };
  const topY = (group: Group) => {
    let lane = 0;
    for (const note of group.notes) lane = Math.max(lane, note.lane);
    return stringY(lane) - radius;
  };

  // Paint the static layers and complete song overview once at native DPI.
  const sky = bg.createLinearGradient(0, 0, w * 0.18, top * 1.4);
  sky.addColorStop(0, color('ribbon-sky'));
  sky.addColorStop(1, color('ribbon-light'));
  bg.fillStyle = sky;
  bg.fillRect(0, 0, w, h);
  for (let k = 0; k < 3; k++) {
    bg.beginPath();
    bg.moveTo(0, top);
    for (let i = 0; i <= 60; i++) {
      const y = 0.36 + k * 0.21 + 0.11 * Math.sin(i / 11 + k * 2) + 0.04 * Math.cos(i / 5 + k);
      bg.lineTo(i / 60 * w, top * y);
    }
    bg.lineTo(w, top);
    bg.fillStyle = k === 1 ? ink + '0c' : white + '19';
    bg.fill();
  }
  const wood = bg.createLinearGradient(0, top, 0, floor);
  wood.addColorStop(0, ink);
  wood.addColorStop(0.5, color('ribbon-board'));
  wood.addColorStop(1, color('surface'));
  bg.fillStyle = wood;
  bg.fillRect(0, top, w, floor - top);
  bg.fillStyle = white + '05';
  for (let y = top; y < floor; y += 3) bg.fillRect(0, y, w, 1);
  const dust = Array.from({ length: Math.round(w / 8) }, (_, i) => ({
    x: (i * 0.754877666 % 1) * w, y: (i * 0.569840291 % 1) * top, r: 0.45 + (i % 7) / 5,
  }));
  box(bg, 10, mapY - mapH / 2, w - 20, mapH, 7, ink);
  for (const group of score.groups) {
    const barWidth = clamp((w - 36) * score.division * 0.35 / score.end, 2, 10);
    const height = group.notes.length > 1 ? mapH - 8 : mapH * 0.45;
    const offset = group.notes.length > 1 ? 0 : (2.5 - group.notes[0].lane) * mapH * 0.055;
    box(bg, mapX(group.tick), mapY + offset - height / 2, barWidth, height, 1, hue(group));
  }
  if (loop) {
    const start = mapX(loop.startTick);
    const end = mapX(loop.endTick);
    bg.fillStyle = ink + 'b0';
    bg.fillRect(10, mapY - mapH / 2, start - 10, mapH);
    bg.fillRect(end, mapY - mapH / 2, w - 10 - end, mapH);
    box(bg, start, mapY - mapH / 2, end - start, mapH, 3, color('blue') + '38');
    bg.strokeStyle = color('blue');
    bg.lineWidth = 2;
    bg.stroke();
  }

  function chord(x: number, group: Group, label: string, dx: number, tint: string) {
    const y = topY(group);
    const height = stringY(Math.min(...group.notes.map(n => n.lane))) + radius - y;
    const width = clamp(dx - 6, 30, 94);
    const left = x - Math.min(width / 3, radius);
    c.save();
    box(c, left, y, width, height, 6, tint);
    c.clip();
    c.strokeStyle = ink + '24';
    c.lineWidth = 6;
    for (let row = -10; row < height + 14; row += 14) {
      c.beginPath();
      c.moveTo(left, y + row + 9);
      c.lineTo(left + width / 2, y + row);
      c.lineTo(left + width, y + row + 9);
      c.stroke();
    }
    const showFrets = width >= 56;
    c.shadowColor = ink + '88';
    c.shadowBlur = 3;
    c.shadowOffsetY = 1;
    c.fillStyle = white;
    c.font = '900 ' + Math.round(radius * 1.35) + 'px ' + font;
    c.textAlign = 'left';
    c.fillText(label, left + 6, y + height / 2, width - (showFrets ? 31 : 12));
    if (showFrets) {
      c.shadowBlur = 0;
      c.textAlign = 'center';
      c.font = 'bold 12px ' + font;
      for (const note of group.notes) {
        const cx = left + width - 13;
        dot(c, cx, stringY(note.lane), 10, ink + '70');
        c.fillStyle = white;
        c.fillText(note.dead ? '×' : String(note.fret), cx, stringY(note.lane));
      }
    }
    c.restore();
  }

  return (tick: number, _rate: number, playing: boolean, live: boolean, feedback?: Feedback) => {
    const now = performance.now();
    const xAt = (at: number) => head + (at - tick) * px;
    const left = tick - (head + 100) / px;
    const limit = tick + right;
    const { groups } = timeline;
    const first = Math.max(0, upperBound(groups, left, onset) - 1);
    const last = upperBound(groups, limit, onset);
    c.drawImage(back, 0, 0, w, h);
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    for (const mote of dust) {
      const y = (mote.y + top - (now * 0.01 * mote.r) % top) % top;
      dot(c, mote.x + 6 * Math.sin(now * 0.0007 + mote.x), y, mote.r, white + '88');
    }

    for (const times of [timeline.beats, timeline.measures]) {
      const measure = times === timeline.measures;
      for (let i = upperBound(times, left, identity); i < times.length && times[i] < limit; i++) {
        const x = Math.round(xAt(times[i]));
        c.fillStyle = measure ? measureLine : white + '23';
        c.fillRect(x, top, measure ? 2 : 1, floor - top);
        if (measure) {
          c.fillStyle = white + '32';
          c.fillRect(x, 0, 2, top);
        }
      }
    }
    for (let lane = 0; lane < 6; lane++) {
      const y = Math.round(stringY(lane));
      const thickness = 1.25 + (5 - lane) * 0.52;
      c.fillStyle = ink;
      c.fillRect(0, y, w, thickness);
      c.fillStyle = lane < 3 ? '#bba98b' : '#afb4bc';
      c.fillRect(0, y - thickness / 2, w, thickness);
      c.fillStyle = white + 'aa';
      c.fillRect(0, y - thickness / 2, w, 1);
    }
    const halo = c.createLinearGradient(head - 24, 0, head + 24, 0);
    halo.addColorStop(0, white + '00');
    halo.addColorStop(0.5, white + '32');
    halo.addColorStop(1, white + '00');
    c.fillStyle = halo;
    c.fillRect(head - 24, top, 48, floor - top);
    c.fillStyle = white + 'c0';
    c.fillRect(head - 1, 0, 2, floor);
    box(c, head - 7, floor - 2, 14, 4, 2, white);

    let ballY = top - ball - 4;
    for (let i = first; i < last; i++) {
      const group = groups[i];
      const next = groups[i + 1];
      const x = xAt(group.tick);
      const y = topY(group) - ball;
      if (group.tick <= tick || i === 0) ballY = y;
      if (!next) break;
      const width = (next.tick - group.tick) * px;
      const endY = topY(next) - ball;
      const lift = Math.min(y - 10, endY - 10, gap * 2.6, width * 0.7);
      if (tick >= group.tick && tick < next.tick) {
        ballY = bounceY(y, endY, lift, (tick - group.tick) / (next.tick - group.tick));
      }
      const count = Math.ceil(Math.hypot(width, endY - y) / 6);
      for (let j = Math.max(1, Math.floor(-x / width * count)); j < count && x + width * j / count < w; j++) {
        const phase = j / count;
        dot(c, x + width * phase, bounceY(y, endY, lift, phase), 1.45, white + 'c7');
      }
    }

    const elapsed = feedback ? now - feedback.time : Infinity;
    for (let i = first; i < last; i++) {
      const group = groups[i];
      const x = xAt(group.tick);
      const tint = hue(group);
      const label = symbols.get(group.notes);
      const dx = groups[i + 1] ? xAt(groups[i + 1].tick) - x : quarter;
      c.globalAlpha = x < head ? clamp(1 - (head - x) / (head * 0.95), 0.15, 1) : 1;
      if (label) chord(x, group, label, dx, tint);
      else {
        const note = group.notes[0];
        const y = stringY(note.lane);
        dot(c, x, y + 2, radius + 1, ink + '80');
        dot(c, x, y, radius, tint);
        c.font = '900 ' + Math.round(radius * 1.14) + 'px ' + font;
        c.fillStyle = white;
        c.shadowBlur = 3;
        c.shadowColor = ink + 'aa';
        c.fillText(note.dead ? '×' : String(note.fret), x, y, radius * 1.8);
        c.shadowBlur = 0;
      }
      if (live && feedback && elapsed < 340 && group.notes.includes(feedback.note) && x <= head + quarter) {
        c.globalAlpha = 1 - elapsed / 340;
        const pulse = feedback.grade === 'miss' ? colors[0] : white;
        dot(c, x, stringY(feedback.note.lane), radius + 2 + elapsed / 25, pulse + '24');
        c.strokeStyle = pulse;
        c.lineWidth = 3;
        c.stroke();
      }
      c.globalAlpha = 1;
    }

    c.shadowColor = ink + '99';
    c.shadowBlur = 6;
    dot(c, head, ballY, ball, white);
    c.shadowBlur = 0;
    if (playing && live && feedback && elapsed < 480) {
      const miss = feedback.grade === 'miss';
      const text = miss ? 'Miss' : feedback.grade === 'perfect' ? 'Perfect!' : 'Good!';
      const y = top * 0.58 - elapsed * 0.042;
      c.globalAlpha = Math.min(1, (480 - elapsed) / 160);
      c.font = '900 23px ' + font;
      c.fillStyle = miss ? '#892123' : ink;
      c.fillText(text, head, y);
      c.globalAlpha = 1;
    }
    box(c, mapX(tick) - 1.5, mapY - mapH / 2 - 4, 3, mapH + 8, 1.5, white);
  };
}
