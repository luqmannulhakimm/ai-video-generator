// Two woven sheets of light. Draw once at display resolution, animate the layers in CSS.
export function wave(canvas, phase = 0) {
  const c = canvas.getContext('2d'),
    w = 1440,
    h = 360;
  canvas.width = w * 1.5;
  canvas.height = h * 1.5;
  c.scale(1.5, 1.5);
  let seed = 901;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const sin = Math.sin,
    cos = Math.cos;
  c.globalCompositeOperation = 'lighter';
  for (let layer = 0; layer < 3; layer++) {
    const count = layer === 0 ? 174 : 120;
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const trail = new Path2D();
      for (let x = 0; x <= w; x += 3) {
        const a = x / w;
        const b = a * 8 + phase;
        const y =
          layer === 0
            ? 204 -
              113 * sin(b - 4.55 + t * 1.5) +
              95 * cos(a * 12 + t * 3.5) +
              125 * (t - 0.5) +
              40 * sin(10 * a + 5 * t)
            : layer === 1
              ? 233 + 98 * cos(b - 5.4 - 1.1 * t) + 120 * sin(a * 11.3 + 2.2 * t - 1.4) - 135 * t
              : 205 + 145 * cos(b - 4.1 + t * 2.2) + 55 * sin(a * 16 + 4 * t) + 50 * t;
        if (!x) trail.moveTo(x, y);
        else trail.lineTo(x, y);
        if (random() < 0.009) {
          c.fillStyle = 'rgba(255,140,67,' + random() * 0.7 + ')';
          c.fillRect(x, y + random() * 48 - 24, 1.2, 1.2);
        }
      }
      const intensity = (0.22 + random() * 0.7) * (0.25 + 0.65 * Math.pow(cos(t * 5 + layer), 2));
      c.lineWidth = layer === 2 ? 0.65 : 1.15;
      c.strokeStyle =
        'rgba(255,' +
        (40 + Math.round(56 * t)) +
        ',' +
        (15 + Math.floor(t * 21)) +
        ',' +
        intensity * (layer === 2 ? 0.43 : 1) +
        ')';
      c.stroke(trail);
      c.lineWidth = 11;
      c.strokeStyle = 'rgba(245,41,5,' + intensity * 0.042 + ')';
      c.stroke(trail);
    }
  }
  for (let i = 0; i < 1600; i++) {
    const x = random() * w,
      y = random() * h;
    c.fillStyle = 'rgba(255,164,90,' + random() ** 4 * 0.84 + ')';
    c.fillRect(x, y, 1.8, 1.8);
  }
}
