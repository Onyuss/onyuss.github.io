// On-device AI for the Retouch tools (Google MediaPipe, runs offline on the phone):
// finds faces (478 points each) and separates the person from the background.
// The result is a small "mask" picture the shader reads (red = person, green = eyes,
// blue = teeth) plus where each face, jaw and eye is, all in the photo's 0..1 space.
(function () {
  const BASE = 'js/lib/mediapipe/';
  let tasks = null; // { face, seg } once loaded
  let mpModule = null, mpFiles = null, pose = null;

  async function base() {
    if (!mpModule) {
      mpModule = await import('./lib/mediapipe/vision_bundle.mjs');
      mpFiles = await mpModule.FilesetResolver.forVisionTasks(BASE + 'wasm');
    }
    return { mp: mpModule, files: mpFiles };
  }

  async function load() {
    if (tasks) return tasks;
    const { mp, files } = await base();
    const [face, seg] = await Promise.all([
      mp.FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: 'models/face_landmarker.task', delegate: 'CPU' },
        runningMode: 'IMAGE',
        numFaces: 6,
      }),
      mp.ImageSegmenter.createFromOptions(files, {
        baseOptions: { modelAssetPath: 'models/selfie_segmenter.tflite', delegate: 'CPU' },
        runningMode: 'IMAGE',
        outputConfidenceMasks: true,
        outputCategoryMask: false,
      }),
    ]);
    tasks = { face, seg };
    return tasks;
  }

  // Face mesh point numbers (MediaPipe's standard face mesh)
  const LEFT_EYE = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
  const RIGHT_EYE = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398];
  const INNER_LIPS = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191];
  const OUTER_LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
  const CHEEKS = [50, 280];
  const LEFT_BROW = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46];
  const RIGHT_BROW = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276];
  // the lower face where a beard grows: along the jaw from ear to ear, then back over the
  // cheeks and under the nose (the moustache)
  const BEARD = [234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 323, 454,
    352, 411, 425, 391, 164, 165, 205, 187, 123];
  const LUMA = [0.2126, 0.7152, 0.0722];
  const lumAt = (d, i) => (d[i] * LUMA[0] + d[i + 1] * LUMA[1] + d[i + 2] * LUMA[2]) / 255;

  // the nose for the nose reshaping: centre (0..1), half width and half height (in photo
  // heights) and its sideways direction, from the top of the bridge (168) to under the tip (2)
  function noseOf(lm, A) {
    const P = (i) => [lm[i].x * A, lm[i].y];
    const top = P(168), bot = P(2), wl = P(129), wr = P(358);
    const len = Math.hypot(bot[0] - top[0], bot[1] - top[1]) || 0.01;
    const dn = [(bot[0] - top[0]) / len, (bot[1] - top[1]) / len];
    return { x: (top[0] + bot[0]) / 2 / A, y: (top[1] + bot[1]) / 2, h: len / 2 * 1.1,
      w: Math.hypot(wr[0] - wl[0], wr[1] - wl[1]) / 2 * 1.3, ax: dn[1], ay: -dn[0] };
  }

  function polygon(g, pts, w, h) {
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p.x * w, p.y * h) : g.moveTo(p.x * w, p.y * h)));
    g.closePath();
    g.fill();
  }

  // photo: the full-size photo canvas. Returns { faces, mask } or throws.
  async function analyze(photo) {
    const { face, seg } = await load();
    // the models work on small images; 1024px keeps eye and teeth outlines precise enough
    const small = fitImage(photo, 1024);
    const w = small.width, h = small.height;

    const mask = document.createElement('canvas');
    mask.width = w;
    mask.height = h;
    const g = mask.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);

    // red: how much each pixel is the person
    const segResult = seg.segment(small);
    const conf = segResult.confidenceMasks && segResult.confidenceMasks[0];
    let personPixels = 0;
    if (conf) {
      const cm = conf.getAsFloat32Array();
      for (let i = 0; i < cm.length; i++) if (cm[i] > 0.5) personPixels++;
      personPixels /= cm.length;
      const tmp = document.createElement('canvas');
      tmp.width = conf.width;
      tmp.height = conf.height;
      const tg = tmp.getContext('2d');
      const id = tg.createImageData(conf.width, conf.height);
      for (let i = 0; i < cm.length; i++) {
        id.data[i * 4] = Math.round(cm[i] * 255);
        id.data[i * 4 + 3] = 255;
      }
      tg.putImageData(id, 0, 0);
      g.filter = 'blur(2px)';
      g.drawImage(tmp, 0, 0, w, h);
      g.filter = 'none';
    }
    if (segResult.close) segResult.close();

    // green: eyes, blue: teeth (the inside of the lips), with soft edges
    const result = { faceLandmarks: findFaces(face, photo, small) };
    const faces = [];

    // second mask for makeup: red = lips (outer outline minus the mouth opening), green = cheeks
    const mask2 = document.createElement('canvas');
    mask2.width = w;
    mask2.height = h;
    const m2 = mask2.getContext('2d');
    m2.fillStyle = '#000';
    m2.fillRect(0, 0, w, h);
    m2.filter = `blur(${Math.max(1, Math.round(w / 400))}px)`;
    for (const lm of result.faceLandmarks || []) {
      m2.fillStyle = 'rgb(255,0,0)';
      polygon(m2, OUTER_LIPS.map((i) => lm[i]), w, h);
      m2.fillStyle = '#000';
      polygon(m2, INNER_LIPS.map((i) => lm[i]), w, h);
      // sizes from real distances, so tilted and sideways faces aren't treated as tiny
      const faceW = Math.hypot((lm[454].x - lm[234].x) * w, (lm[454].y - lm[234].y) * h);
      for (const i of CHEEKS) {
        const cx = lm[i].x * w, cy = lm[i].y * h, r = faceW * 0.21;
        const grad = m2.createRadialGradient(cx, cy, 0, cx, cy, r);
        grad.addColorStop(0, 'rgba(0,255,0,0.9)');
        grad.addColorStop(0.5, 'rgba(0,255,0,0.45)');
        grad.addColorStop(1, 'rgba(0,255,0,0)');
        m2.globalCompositeOperation = 'lighter';
        m2.fillStyle = grad;
        m2.fillRect(cx - r, cy - r, r * 2, r * 2);
        m2.globalCompositeOperation = 'source-over';
      }
    }
    m2.filter = 'none';
    g.globalCompositeOperation = 'lighter';
    g.filter = `blur(${Math.max(1, Math.round(w / 500))}px)`;
    for (const lm of result.faceLandmarks || []) {
      g.fillStyle = 'rgb(0,255,0)';
      polygon(g, LEFT_EYE.map((i) => lm[i]), w, h);
      polygon(g, RIGHT_EYE.map((i) => lm[i]), w, h);
      g.fillStyle = 'rgb(0,0,255)';
      polygon(g, INNER_LIPS.map((i) => lm[i]), w, h);

      const eye = (idx) => {
        const xs = idx.map((i) => lm[i].x), ys = idx.map((i) => lm[i].y);
        const cx = xs.reduce((a, b) => a + b) / xs.length, cy = ys.reduce((a, b) => a + b) / ys.length;
        const ex = Math.max(...xs) - Math.min(...xs), ey = (Math.max(...ys) - Math.min(...ys)) * (h / w);
        return { x: cx, y: cy, r: Math.hypot(ex, ey) * 0.85 };
      };
      // the lower face: between the cheeks (234, 454), from the nose tip (1) to the chin (152)
      const left = lm[234], right = lm[454], nose = lm[1], chin = lm[152];
      faces.push({
        jaw: {
          x: (left.x + right.x) / 2, y: (nose.y + chin.y) / 2,
          rx: Math.hypot(right.x - left.x, (right.y - left.y) * (h / w)) * 0.62,
          ry: Math.hypot((chin.x - nose.x) * (w / h), chin.y - nose.y) * 1.1,
        },
        eyes: [eye(LEFT_EYE), eye(RIGHT_EYE)],
        nose: noseOf(lm, w / h),
      });
    }
    g.globalCompositeOperation = 'source-over';
    g.filter = 'none';
    // third mask for the beard and brow tools: red = eyebrows, green = beard area (no lips)
    const mask3 = document.createElement('canvas');
    mask3.width = w;
    mask3.height = h;
    const m3 = mask3.getContext('2d');
    m3.fillStyle = '#000';
    m3.fillRect(0, 0, w, h);
    m3.filter = `blur(${Math.max(1, Math.round(w / 450))}px)`;
    for (const lm of result.faceLandmarks || []) {
      m3.fillStyle = 'rgb(255,0,0)';
      polygon(m3, LEFT_BROW.map((i) => lm[i]), w, h);
      polygon(m3, RIGHT_BROW.map((i) => lm[i]), w, h);
      m3.globalCompositeOperation = 'lighter';
      m3.fillStyle = 'rgb(0,255,0)';
      // the jaw points (the first 21) are pushed out from the nose, so the beard under the
      // chin and along the jaw is inside the area too
      const nose = lm[1];
      polygon(m3, BEARD.map((i, k) => (k < 21 ? { x: lm[i].x + (lm[i].x - nose.x) * 0.22, y: lm[i].y + (lm[i].y - nose.y) * 0.22 } : lm[i])), w, h);
      m3.globalCompositeOperation = 'source-over';
      m3.fillStyle = '#000';
      polygon(m3, OUTER_LIPS.map((i) => lm[i]), w, h);
    }
    m3.filter = 'none';

    // how light the skin is (beside the nose), and the beard and brow hairs (the pixels in
    // those areas that are clearly darker than the skin); the recolouring scales by these
    const px = small.getContext('2d').getImageData(0, 0, w, h).data;
    const mk3 = m3.getImageData(0, 0, w, h).data;
    let skinL = 0.6;
    const lms = result.faceLandmarks || [];
    if (lms.length) {
      let s = 0, n = 0;
      for (const idx of CHEEKS) {
        const cx = Math.round(lms[0][idx].x * w), cy = Math.round(lms[0][idx].y * h);
        for (let y = cy - 4; y <= cy + 4; y++) {
          for (let x = cx - 4; x <= cx + 4; x++) {
            if (x < 0 || y < 0 || x >= w || y >= h) continue;
            s += lumAt(px, (y * w + x) * 4);
            n++;
          }
        }
      }
      if (n) skinL = s / n;
    }
    let beardSum = 0, beardN = 0, browSum = 0, browN = 0;
    for (let i = 0; i < mk3.length; i += 4) {
      if (mk3[i] < 128 && mk3[i + 1] < 128) continue;
      const l = lumAt(px, i);
      if (l > skinL * 0.85) continue;
      if (mk3[i + 1] >= 128) { beardSum += l; beardN++; }
      if (mk3[i] >= 128) { browSum += l; browN++; }
    }
    const areaN = mk3.length / 4;
    // a person if at least 1% of the photo is clearly person
    return {
      faces: faces.slice(0, MAX_FACES), mask, mask2, mask3, hasPerson: personPixels > 0.01, skinL,
      lms: lms.slice(0, MAX_FACES), // every face's 478 points (0..1), for the face props
      beardMean: beardN ? beardSum / beardN : skinL * 0.4, browMean: browN ? browSum / browN : skinL * 0.4,
      // enough dark pixels in the beard area to call it a beard (stubble counts)
      hasBeard: beardN > areaN * 0.006,
    };
  }

  // Face landmarks for up to MAX_FACES faces (0..1 over the whole photo). The detector only
  // finds faces that fill a good part of the picture, so faces in group photos are missed on
  // the whole image: it also looks at overlapping tiles (2x2, then 3x3) of a bigger copy and
  // keeps every face it hasn't already found.
  const MAX_FACES = 6;
  function findFaces(face, photo, small) {
    const found = [];
    const add = (lms, ox, oy, sw, sh) => {
      for (const lm of lms || []) {
        const pts = lm.map((p) => ({ x: ox + p.x * sw, y: oy + p.y * sh, z: p.z }));
        const cx = pts[1].x, cy = pts[1].y, fw = Math.abs(pts[454].x - pts[234].x);
        if (found.some((f) => Math.hypot(f[1].x - cx, f[1].y - cy) < fw * 0.5)) continue;
        found.push(pts);
      }
    };
    add(face.detect(small).faceLandmarks, 0, 0, 1, 1);
    const big = fitImage(photo, 2048);
    if (Math.max(big.width, big.height) < 1200) return found.slice(0, MAX_FACES);
    for (const n of [2, 3]) {
      if (found.length >= MAX_FACES) break;
      const tw = 1.4 / (n + 0.4), step = (1 - tw) / (n - 1); // overlapping tiles, as parts of the photo
      for (let ty = 0; ty < n; ty++) {
        for (let tx = 0; tx < n; tx++) {
          const ox = tx * step, oy = ty * step;
          const tile = document.createElement('canvas');
          tile.width = Math.round(big.width * tw);
          tile.height = Math.round(big.height * tw);
          tile.getContext('2d').drawImage(big, ox * big.width, oy * big.height, tile.width, tile.height, 0, 0, tile.width, tile.height);
          add(face.detect(tile).faceLandmarks, ox, oy, tw, tw);
        }
      }
    }
    return found.slice(0, MAX_FACES);
  }

  // Body: finds the main person's shoulders and hips with the pose model (loaded only when a
  // body tool is first used). Returns { x, shoulderY, hipY, width } in 0..1, or null.
  async function analyzeBody(photo) {
    const { mp, files } = await base();
    if (!pose) {
      pose = await mp.PoseLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: 'models/pose_landmarker_lite.task', delegate: 'CPU' },
        runningMode: 'IMAGE',
        numPoses: 1,
      });
    }
    const small = fitImage(photo, 768);
    const res = pose.detect(small);
    const lm = res.landmarks && res.landmarks[0];
    if (!lm) return null;
    const [ls, rs, lh, rh] = [lm[11], lm[12], lm[23], lm[24]];
    if ([ls, rs, lh, rh].some((p) => (p.visibility ?? 1) < 0.3)) return null;
    return {
      x: (ls.x + rs.x + lh.x + rh.x) / 4,
      shoulderY: (ls.y + rs.y) / 2,
      hipY: Math.min(0.95, (lh.y + rh.y) / 2),
      width: Math.max(0.05, Math.abs(ls.x - rs.x)),
    };
  }

  // Hair colour: the multiclass selfie model (models/selfie_multiclass_256x256.tflite) finds
  // the hair; it is painted into the blue channel of result.mask2 (lips red, cheeks green).
  // Loaded the first time the hair tool is used.
  let hairSeg = null;
  // The hair around one head in more detail: the hair model run on a square crop of the photo
  // around the head (box: x, y, side in photo pixels). Returns a canvas of the crop's size
  // whose alpha is how much each pixel is hair.
  async function hairNear(photo, box) {
    if (!hairSeg) return null;
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    c.getContext('2d').drawImage(photo, box.x, box.y, box.side, box.side, 0, 0, 512, 512);
    const seg = hairSeg.segment(c);
    const hair = seg.confidenceMasks && seg.confidenceMasks[1];
    if (!hair) { if (seg.close) seg.close(); return null; }
    const cm = hair.getAsFloat32Array();
    const m = document.createElement('canvas');
    m.width = hair.width;
    m.height = hair.height;
    const g = m.getContext('2d');
    const id = g.createImageData(hair.width, hair.height);
    for (let i = 0; i < cm.length; i++) id.data[i * 4 + 3] = Math.round(cm[i] * 255);
    g.putImageData(id, 0, 0);
    if (seg.close) seg.close();
    return m;
  }

  async function addHair(photo, result) {
    const { mp, files } = await base();
    if (!hairSeg) {
      hairSeg = await mp.ImageSegmenter.createFromOptions(files, {
        baseOptions: { modelAssetPath: 'models/selfie_multiclass_256x256.tflite', delegate: 'CPU' },
        runningMode: 'IMAGE',
        outputConfidenceMasks: true,
        outputCategoryMask: false,
      });
    }
    const small = fitImage(photo, 1024);
    const seg = hairSeg.segment(small);
    const hair = seg.confidenceMasks && seg.confidenceMasks[1]; // 0 background, 1 hair, 2 body skin...
    let found = 0;
    if (hair) {
      const cm = hair.getAsFloat32Array();
      const tmp = document.createElement('canvas');
      tmp.width = hair.width;
      tmp.height = hair.height;
      const tg = tmp.getContext('2d');
      const id = tg.createImageData(hair.width, hair.height);
      for (let i = 0; i < cm.length; i++) {
        id.data[i * 4 + 2] = Math.round(cm[i] * 255);
        id.data[i * 4 + 3] = 255;
        if (cm[i] > 0.5) found++;
      }
      tg.putImageData(id, 0, 0);
      // the hair's own lightness, for recolouring it (shade = pixel / average)
      const shrunk = document.createElement('canvas');
      shrunk.width = hair.width;
      shrunk.height = hair.height;
      shrunk.getContext('2d').drawImage(small, 0, 0, hair.width, hair.height);
      const hp = shrunk.getContext('2d').getImageData(0, 0, hair.width, hair.height).data;
      let hs = 0, hn = 0;
      for (let i = 0; i < cm.length; i++) if (cm[i] > 0.6) { hs += lumAt(hp, i * 4); hn++; }
      result.hairMean = hn ? hs / hn : 0.2;
      const g = result.mask2.getContext('2d');
      g.globalCompositeOperation = 'lighter';
      g.filter = 'blur(1px)';
      g.drawImage(tmp, 0, 0, result.mask2.width, result.mask2.height);
      g.filter = 'none';
      g.globalCompositeOperation = 'source-over';
      found /= cm.length;
    }
    if (seg.close) seg.close();
    result.hasHair = found > 0.002;
    return result.hasHair;
  }

  // ---------- the person in every frame of a video ----------
  // A segmenter of its own (loaded once, on first use), run on a small copy of each frame.
  // The person mask is smoothed with the frame before (per `key`) so its edge doesn't
  // flicker from frame to frame.
  let vSeg = null, vSegLoading = null;
  function loadVideoSeg() {
    if (!vSegLoading) {
      vSegLoading = base().then(({ mp, files }) => mp.ImageSegmenter.createFromOptions(files, {
        baseOptions: { modelAssetPath: 'models/selfie_multiclass_256x256.tflite', delegate: 'CPU' },
        runningMode: 'IMAGE',
        outputConfidenceMasks: true,
        outputCategoryMask: false,
      })).then((s) => (vSeg = s)).catch((err) => { vSegLoading = null; throw err; });
    }
    return vSegLoading;
  }
  const segIn = document.createElement('canvas');
  const lastConf = new Map();
  // { a: Float32Array of 0..1 (how much each pixel is the person), w, h } or null
  // the model is run on every other frame; between them the last mask is reused (the person
  // hardly moves in 1/30 s, and the mask is smoothed over frames anyway)
  const confTick = new Map();
  function personConf(src, key) {
    if (!vSeg) return null;
    const tick = (confTick.get(key) || 0) + 1;
    confTick.set(key, tick);
    const kept = lastConf.get(key);
    if (tick % 2 === 0 && kept && kept._w) return { a: kept, w: kept._w, h: kept._h };
    const w0 = src.videoWidth || src.width, h0 = src.videoHeight || src.height;
    if (!w0 || !h0) return null;
    const k = 256 / Math.max(w0, h0);
    const w = Math.max(2, Math.round(w0 * k)), h = Math.max(2, Math.round(h0 * k));
    if (segIn.width !== w || segIn.height !== h) { segIn.width = w; segIn.height = h; }
    segIn.getContext('2d').drawImage(src, 0, 0, w, h);
    const r = vSeg.segment(segIn);
    // mask 0 is the background: the person is everything else
    const cm = r.confidenceMasks && r.confidenceMasks[0];
    const a = cm ? cm.getAsFloat32Array().slice() : null;
    if (r.close) r.close();
    if (!a || a.length !== w * h) return null;
    for (let i = 0; i < a.length; i++) a[i] = 1 - a[i];
    keepPeople(a, w, h);
    const prev = lastConf.get(key);
    if (prev && prev.length === a.length) for (let i = 0; i < a.length; i++) a[i] = a[i] * 0.65 + prev[i] * 0.35;
    a._w = w;
    a._h = h;
    lastConf.set(key, a);
    return { a, w, h };
  }
  // The segmenter sometimes marks bits of a dark background as "person". Patches that
  // aren't joined to a person-sized region (under a fifth of the biggest one) are taken out.
  const labels = new Int32Array(256 * 256);
  const stack = new Int32Array(256 * 256);
  function keepPeople(a, w, h) {
    const n = w * h;
    labels.fill(0, 0, n);
    const sizes = [0];
    for (let i = 0; i < n; i++) {
      if (labels[i] || a[i] < 0.35) continue;
      const id = sizes.length;
      let top = 0, size = 0;
      stack[top++] = i;
      labels[i] = id;
      while (top) {
        const j = stack[--top];
        size++;
        const x = j % w, y = (j / w) | 0;
        if (x > 0 && !labels[j - 1] && a[j - 1] >= 0.35) { labels[j - 1] = id; stack[top++] = j - 1; }
        if (x < w - 1 && !labels[j + 1] && a[j + 1] >= 0.35) { labels[j + 1] = id; stack[top++] = j + 1; }
        if (y > 0 && !labels[j - w] && a[j - w] >= 0.35) { labels[j - w] = id; stack[top++] = j - w; }
        if (y < h - 1 && !labels[j + w] && a[j + w] >= 0.35) { labels[j + w] = id; stack[top++] = j + w; }
      }
      sizes.push(size);
    }
    if (sizes.length <= 2) return;
    const big = Math.max(...sizes);
    for (let i = 0; i < n; i++) {
      const id = labels[i];
      if (id && sizes[id] < big * 0.2) a[i] = 0;
    }
  }

  // The hair in a video frame (for taking the person's own hair away under a new hairstyle):
  // the multiclass model on the whole frame, and again on a crop around each head for the
  // loose strands. Every other frame reuses the last one. Returns a canvas (alpha = hair)
  // the size of the frame shrunk to 384 px, or null.
  const hairFrames = new Map();
  function hairFrame(src, key, lmsList) {
    if (!vSeg) return null;
    const c = hairFrames.get(key) || { tick: 0, canvas: document.createElement('canvas') };
    hairFrames.set(key, c);
    if (c.tick++ % 2 && c.ready) return c.canvas;
    const w0 = src.videoWidth || src.width, h0 = src.videoHeight || src.height;
    if (!w0 || !h0) return null;
    const k = 288 / Math.max(w0, h0);
    const W = Math.round(w0 * k), H = Math.round(h0 * k);
    const out = c.canvas;
    if (out.width !== W || out.height !== H) { out.width = W; out.height = H; }
    const g = out.getContext('2d');
    g.clearRect(0, 0, W, H);
    const pass = (img, dx, dy, dw, dh) => {
      const r = vSeg.segment(img);
      const hm = r.confidenceMasks && r.confidenceMasks[1];
      if (hm) {
        const a = hm.getAsFloat32Array();
        const m = document.createElement('canvas');
        m.width = hm.width;
        m.height = hm.height;
        const mg = m.getContext('2d');
        const id = mg.createImageData(hm.width, hm.height);
        for (let i = 0; i < a.length; i++) id.data[i * 4 + 3] = 255 * Math.min(1, Math.max(0, (a[i] - 0.04) / 0.22));
        mg.putImageData(id, 0, 0);
        g.drawImage(m, dx, dy, dw, dh);
      }
      if (r.close) r.close();
    };
    // the whole frame only when no face was found (otherwise the crops cover the hair)
    if (!lmsList || !lmsList.length) {
      segIn.width = Math.round(w0 * 256 / Math.max(w0, h0));
      segIn.height = Math.round(h0 * 256 / Math.max(w0, h0));
      segIn.getContext('2d').drawImage(src, 0, 0, segIn.width, segIn.height);
      pass(segIn, 0, 0, W, H);
    }
    for (const lm of lmsList || []) {
      const fw = Math.hypot((lm[454].x - lm[234].x) * w0, (lm[454].y - lm[234].y) * h0);
      const side = fw * 3, cx = lm[10].x * w0, cy = lm[10].y * h0 + fw * 0.35;
      const crop = document.createElement('canvas');
      crop.width = crop.height = 256;
      crop.getContext('2d').drawImage(src, cx - side / 2, cy - side / 2, side, side, 0, 0, 256, 256);
      pass(crop, (cx - side / 2) * k, (cy - side / 2) * k, side * k, side * k);
    }
    c.ready = true;
    return out;
  }

  const maskCanvas = document.createElement('canvas');
  // a mask the shader reads (red = person), the frame's shape; or null if not loaded
  function personMask(src, key) {
    const c = personConf(src, key);
    if (!c) return null;
    maskCanvas.width = c.w;
    maskCanvas.height = c.h;
    const g = maskCanvas.getContext('2d');
    const img = g.createImageData(c.w, c.h);
    for (let i = 0; i < c.a.length; i++) {
      img.data[i * 4] = Math.round(c.a[i] * 255);
      img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return maskCanvas;
  }
  const alphaCanvas = document.createElement('canvas');
  const cutCanvas = document.createElement('canvas');
  // the frame at w x h with everything but the person see-through; or null if not loaded
  function cutout(src, w, h, key) {
    const c = personConf(src, key);
    if (!c) return null;
    alphaCanvas.width = c.w;
    alphaCanvas.height = c.h;
    const g = alphaCanvas.getContext('2d');
    const img = g.createImageData(c.w, c.h);
    for (let i = 0; i < c.a.length; i++) {
      // a crisper edge than the raw confidence, so no halo of the old background stays
      const v = Math.min(1, Math.max(0, (c.a[i] - 0.3) / 0.4));
      img.data[i * 4 + 3] = Math.round(v * v * (3 - 2 * v) * 255);
    }
    g.putImageData(img, 0, 0);
    cutCanvas.width = w;
    cutCanvas.height = h;
    const o = cutCanvas.getContext('2d');
    o.globalCompositeOperation = 'source-over';
    o.clearRect(0, 0, w, h);
    o.drawImage(src, 0, 0, w, h);
    o.globalCompositeOperation = 'destination-in';
    o.drawImage(alphaCanvas, 0, 0, w, h);
    o.globalCompositeOperation = 'source-over';
    return cutCanvas;
  }
  // where the person is in the frame ({ x, y } in 0..1), eased from frame to frame like a
  // camera operator would follow them; the last place if no one is found
  const centers = new Map();
  function personCenter(src, key) {
    const c = personConf(src, key + ':c');
    if (!c) return centers.get(key) || null;
    let sx = 0, sy = 0, sw = 0;
    for (let y = 0; y < c.h; y++) {
      for (let x = 0; x < c.w; x++) {
        const v = c.a[y * c.w + x];
        if (v > 0.5) { sx += x * v; sy += y * v; sw += v; }
      }
    }
    const prev = centers.get(key);
    if (sw < c.a.length * 0.01) return prev || { x: 0.5, y: 0.5 };
    let p = { x: sx / sw / c.w, y: Math.max(0, sy / sw / c.h - 0.1) };
    if (prev) p = { x: prev.x * 0.88 + p.x * 0.12, y: prev.y * 0.88 + p.y * 0.12 };
    centers.set(key, p);
    return p;
  }
  const forgetFrames = (key) => {
    if (key) { lastConf.delete(key); centers.delete(key); confTick.delete(key); }
    else { lastConf.clear(); centers.clear(); confTick.clear(); }
  };

  // ---------- faces in every frame of a video (beauty tools) ----------
  // The face model runs on a small copy of every third frame; between them the last result
  // is reused. Returns what the shader needs: { faces, mask (red = person if given, green =
  // eyes, blue = teeth) }, or null before the model is loaded.
  const faceCache = new Map();
  function faceFrame(src, key, personMaskCanvas) {
    if (!tasks) return null;
    const c = faceCache.get(key) || { tick: 0, result: null, mask: document.createElement('canvas') };
    faceCache.set(key, c);
    c.tick++;
    if (c.result && c.tick % 3 !== 1 && !personMaskCanvas) return c.result;
    const small = fitImage(src, 512);
    const w = small.width, h = small.height;
    let lms = c.lms;
    if (!c.result || c.tick % 3 === 1) {
      try { lms = tasks.face.detect(small).faceLandmarks || []; } catch (err) { lms = []; }
      c.lms = lms;
    }
    const mask = c.mask;
    mask.width = w;
    mask.height = h;
    const g = mask.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    if (personMaskCanvas) g.drawImage(personMaskCanvas, 0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    g.filter = `blur(${Math.max(1, Math.round(w / 300))}px)`;
    const faces = [];
    for (const lm of lms) {
      g.fillStyle = 'rgb(0,255,0)';
      polygon(g, LEFT_EYE.map((i) => lm[i]), w, h);
      polygon(g, RIGHT_EYE.map((i) => lm[i]), w, h);
      g.fillStyle = 'rgb(0,0,255)';
      polygon(g, INNER_LIPS.map((i) => lm[i]), w, h);
      const eye = (idx) => {
        const xs = idx.map((i) => lm[i].x), ys = idx.map((i) => lm[i].y);
        const cx = xs.reduce((a, b) => a + b) / xs.length, cy = ys.reduce((a, b) => a + b) / ys.length;
        const ex = Math.max(...xs) - Math.min(...xs), ey = (Math.max(...ys) - Math.min(...ys)) * (h / w);
        return { x: cx, y: cy, r: Math.hypot(ex, ey) * 0.85 };
      };
      const left = lm[234], right = lm[454], nose = lm[1], chin = lm[152];
      faces.push({
        jaw: {
          x: (left.x + right.x) / 2, y: (nose.y + chin.y) / 2,
          rx: Math.hypot(right.x - left.x, (right.y - left.y) * (h / w)) * 0.62,
          ry: Math.hypot((chin.x - nose.x) * (w / h), chin.y - nose.y) * 1.1,
        },
        eyes: [eye(LEFT_EYE), eye(RIGHT_EYE)],
      });
    }
    g.globalCompositeOperation = 'source-over';
    g.filter = 'none';
    c.result = { faces: faces.slice(0, MAX_FACES), mask };
    return c.result;
  }
  // Faces followed from frame to frame for the face props: found on every frame (every
  // other one in the preview while playing), each point smoothed with the face it was last
  // frame so stickers don't shake. Returns { lms: [478 points (0..1)] per face, small }.
  const trackCache = new Map();
  function faceTrack(src, key, every = 1) {
    if (!tasks) return null;
    const c = trackCache.get(key) || { tick: 0, lms: [], small: null };
    trackCache.set(key, c);
    if (c.small && c.tick++ % every) return c;
    c.small = fitImage(src, 512);
    let found = [];
    try { found = tasks.face.detect(c.small).faceLandmarks || []; } catch (err) { found = []; }
    const next = [];
    for (const lm of found.slice(0, MAX_FACES)) {
      const fw = Math.abs(lm[454].x - lm[234].x) || 0.1;
      // the same face in the last frame: the nearest nose, if close enough
      const prev = c.lms.find((o) => Math.hypot(o[1].x - lm[1].x, o[1].y - lm[1].y) < fw * 0.6);
      if (!prev) { next.push(lm.map((q) => ({ x: q.x, y: q.y }))); continue; }
      // follows fast moves at once, smooths the small jitter
      const move = Math.hypot(prev[1].x - lm[1].x, prev[1].y - lm[1].y) / fw;
      const a = Math.min(1, 0.45 + move * 4);
      next.push(lm.map((q, i) => ({ x: prev[i].x + (q.x - prev[i].x) * a, y: prev[i].y + (q.y - prev[i].y) * a })));
    }
    c.lms = next;
    return c;
  }
  const forgetFaces = () => { faceCache.clear(); trackCache.clear(); };

  window.AI = { analyze, analyzeBody, addHair, loadVideoSeg, videoSegReady: () => !!vSeg, personMask, cutout, personCenter, forgetFrames,
    loadFaces: load, faceReady: () => !!tasks, faceFrame, faceTrack, forgetFaces, hairNear, hairFrame, noseOf,
    forgetHairFrames: () => hairFrames.clear() };
})();
