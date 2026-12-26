// All geometry uses the visible video frame as a unit square. Letterboxing is outside the canvas.
const fraction = (n) => Math.round(Math.max(0, Math.min(1, n)) * 10000) / 10000;

function paint(canvas, strokes) {
  const { width, height } = canvas;
  const ctx = canvas.getContext('2d');
  const line = Math.max(2, Math.min(width, height) * 0.011);
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const { tool, points } of strokes) {
    const [[x, y]] = points;
    ctx.beginPath();
    if (points.length === 1) {
      ctx.arc(x * width, y * height, line * 3.2, 0, Math.PI * 2);
      ctx.moveTo(x * width, y * height);
      ctx.lineTo(x * width, y * height);
    } else if (tool === 'box') {
      const [endX, endY] = points[1];
      ctx.rect(x * width, y * height, (endX - x) * width, (endY - y) * height);
    } else {
      for (const [px, py] of points) ctx.lineTo(px * width, py * height);
    }
    // White edging keeps the red outline legible over dark or saturated footage.
    ctx.lineWidth = line * 1.6;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.lineWidth = line;
    ctx.strokeStyle = '#ff2949';
    ctx.stroke();
  }
}

function resolution(canvas, video) {
  const scale = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
}

export function drawingLayer(video, canvas, { start, finish, signal }) {
  const monitor = canvas.parentElement;
  let active;
  function fit() {
    if (!video.videoWidth) return;
    const scale = Math.min(monitor.clientWidth / video.videoWidth, monitor.clientHeight / video.videoHeight);
    canvas.style.width = video.videoWidth * scale + 'px';
    canvas.style.height = video.videoHeight * scale + 'px';
  }
  const observer = new ResizeObserver(fit);
  observer.observe(monitor);
  signal.addEventListener('abort', () => observer.disconnect());
  function render(strokes) {
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    paint(canvas, strokes);
  }
  function point(event) {
    const r = canvas.getBoundingClientRect();
    return [fraction((event.clientX - r.left) / r.width), fraction((event.clientY - r.top) / r.height)];
  }
  canvas.onpointerdown = (event) => {
    if (active || !event.isPrimary || event.button !== 0) return;
    const draft = start();
    if (!draft) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    active = { ...draft, tool: 'pencil', id: event.pointerId, points: [point(event)] };
    render([...active.strokes, active]);
  };
  function extend(event) {
    const next = point(event);
    const { points } = active;
    const [x, y] = points.at(-1);
    const threshold = points.length === 1 ? 4 : 1.5;
    if (Math.hypot((next[0] - x) * canvas.clientWidth, (next[1] - y) * canvas.clientHeight) < threshold)
      return;
    if (points.length < 1200) points.push(next);
  }
  canvas.onpointermove = (event) => {
    if (event.pointerId !== active?.id) return;
    extend(event);
    render([...active.strokes, active]);
  };
  canvas.onpointerup = (event) => {
    if (event.pointerId !== active?.id) return;
    extend(event);
    const { tool, points, atMs } = active;
    active = null;
    finish(atMs, { tool, points });
  };
  canvas.onpointercancel = canvas.onlostpointercapture = (event) => {
    if (event.pointerId !== active?.id) return;
    render(active.strokes);
    active = null;
  };
  return {
    get drawing() {
      return Boolean(active);
    },
    init() {
      resolution(canvas, video);
      fit();
    },
    show(strokes = []) {
      active = null;
      render(strokes);
    },
  };
}

function region({ tool, points }) {
  const xs = points.map(([x]) => x),
    ys = points.map(([, y]) => y);
  return {
    tool: points.length === 1 ? 'point' : tool,
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

// The user may already be looking at a different scene, or have reopened a saved draft.
// Decode the original frame independently. Never paint on the source video.
export async function markedFrame(url, { atMs, strokes }, signal) {
  signal.throwIfAborted();
  const source = document.createElement('video');
  source.preload = 'auto';
  source.muted = true;
  source.playsInline = true;
  const canvas = document.createElement('canvas');
  let timer, fail;
  try {
    await new Promise((resolve, reject) => {
      fail = () => reject(Error('Could not read the marked frame. Reopen this video and try again.'));
      timer = setTimeout(fail, 15000);
      source.onerror = fail;
      source.onloadedmetadata = () => {
        if (atMs) source.currentTime = atMs / 1000;
      };
      source.onseeked = source.onloadeddata = () => {
        if (!source.seeking && source.readyState >= 2) resolve();
      };
      signal.addEventListener('abort', fail, { once: true });
      source.src = url;
    });
    resolution(canvas, source);
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
    paint(canvas, strokes);
    const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.93));
    if (!blob) throw Error('Could not save the marked frame. Please try again.');
    const file = new File([blob], 'Marked frame ' + atMs + 'ms.jpg', { type: blob.type });
    return { atMs, regions: strokes.map(region), file };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', fail);
    source.onloadedmetadata = source.onseeked = source.onloadeddata = source.onerror = null;
    source.removeAttribute('src');
    source.load();
  }
}
