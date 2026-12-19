// Passport and ID photos: pick the country's size, take or choose a photo, and the app checks
// it (one face, level head, looking straight, eyes open, mouth closed, even light, sharp, not
// too far), straightens it, crops it so the head is the size the rules ask for, puts it on the
// plain background they want, and saves the single photo or a sheet of copies to print
// (10x15 cm or A4). It all runs on the phone (the same face and person models as Retouch).
// The rules come from official pages where there are some (Türkiye: 50x60 mm, chin to crown
// 32-36 mm; US: 2x2 in, 25-35 mm; ICAO 35x45 mm: 32-36 mm); offices can still be stricter,
// which the screen says.
(function () {
  const MM = 25.4;
  // w x h in mm, head = chin to top of the hair (mm), bg = background colour,
  // digital = a file size limit some online forms have
  const SIZES = {
    tr: { w: 50, h: 60, head: [32, 36], bg: '#ffffff' },
    us: { w: 50.8, h: 50.8, head: [25, 35], bg: '#ffffff', digital: { px: 1200, maxKB: 240 } },
    gb: { w: 35, h: 45, head: [29, 34], bg: '#ecebe7' },
    eu: { w: 35, h: 45, head: [32, 36], bg: '#f2f2f2' },
    ca: { w: 50, h: 70, head: [31, 36], bg: '#ffffff' },
    cn: { w: 33, h: 48, head: [28, 33], bg: '#ffffff' },
    in: { w: 50.8, h: 50.8, head: [25, 35], bg: '#ffffff' },
    jp: { w: 35, h: 45, head: [32, 36], bg: '#f2f2f2' },
    kr: { w: 35, h: 45, head: [32, 36], bg: '#ffffff' },
    au: { w: 35, h: 45, head: [32, 36], bg: '#f2f2f2' },
    ru: { w: 35, h: 45, head: [32, 36], bg: '#ffffff' },
    // more countries (sizes and head ranges from published size charts; offices can differ)
    icaoW: { w: 35, h: 45, head: [32, 36], bg: '#ffffff' },
    mx: { w: 35, h: 45, head: [25, 35], bg: '#ffffff' },
    pe: { w: 35, h: 45, head: [28, 35], bg: '#ffffff' },
    th: { w: 35, h: 45, head: [28, 33], bg: '#ffffff' },
    nz: { w: 35, h: 45, head: [32, 36], bg: '#f2f2f2' },
    ar: { w: 40, h: 40, head: [25, 30], bg: '#ffffff' },
    bd: { w: 45, h: 55, head: [30, 36], bg: '#ffffff' },
    br: { w: 50, h: 70, head: [36, 44], bg: '#ffffff' },
    cl: { w: 40, h: 50, head: [30, 36], bg: '#ffffff' },
    co: { w: 40, h: 50, head: [25, 35], bg: '#ffffff' },
    sq50: { w: 50, h: 50, head: [30, 38], bg: '#ffffff' },
    r4060: { w: 40, h: 60, head: [32, 38], bg: '#ffffff' },
    sa: { w: 40, h: 60, head: [32, 36], bg: '#ffffff' },
    my: { w: 35, h: 50, head: [28, 33], bg: '#ffffff' },
    ae: { w: 43, h: 55, head: [32, 36], bg: '#ffffff' },
    ve: { w: 30, h: 40, head: [22, 30], bg: '#ffffff' },
    // US Diversity Visa (green card lottery) entry photo: an upload, not a print. Federal
    // Register "Diversity Visa Instructions for DV-2026" (State Department, 2024-10-01):
    // JPEG, at most 240 kB, square, 600 x 600 pixels; head 50-69 % of the height (white or
    // off-white background). https://www.federalregister.gov/documents/2024/10/01/2024-22482/diversity-visa-instructions-for-dv-2026
    usdv: { w: 50.8, h: 50.8, head: [26, 35], bg: '#ffffff', digital: { px: 600, maxKB: 240 } },
    // plain sizes for everywhere else
    g3545: { w: 35, h: 45, head: [32, 36], bg: '#ffffff' },
    g2x2: { w: 50.8, h: 50.8, head: [25, 35], bg: '#ffffff' },
    g4060: { w: 40, h: 60, head: [34, 40], bg: '#ffffff' },
    g3348: { w: 33, h: 48, head: [28, 33], bg: '#ffffff' },
    g5070: { w: 50, h: 70, head: [31, 36], bg: '#ffffff' },
    g3040: { w: 30, h: 40, head: [24, 28], bg: '#ffffff' },
  };
  // which size each country uses (Schengen and the EU share the ICAO 35x45 photo)
  const EU = ['DE', 'FR', 'IT', 'ES', 'NL', 'BE', 'AT', 'PL', 'PT', 'GR', 'SE', 'DK', 'FI', 'IE', 'CZ', 'SK', 'HU', 'RO', 'BG', 'HR', 'SI',
    'LT', 'LV', 'EE', 'LU', 'MT', 'CY', 'CH', 'NO', 'IS'];
  const COUNTRIES = [['TR', 'tr'], ['US', 'us'], ['GB', 'gb'], ['CA', 'ca'], ['CN', 'cn'], ['IN', 'in'], ['JP', 'jp'], ['KR', 'kr'], ['AU', 'au'], ['RU', 'ru'],
    ['IL', 'icaoW'], ['JO', 'icaoW'], ['MA', 'icaoW'], ['NG', 'icaoW'], ['PK', 'icaoW'], ['PH', 'icaoW'], ['QA', 'icaoW'], ['ZA', 'icaoW'], ['UA', 'icaoW'],
    ['MX', 'mx'], ['SG', 'mx'], ['PE', 'pe'], ['TH', 'th'], ['NZ', 'nz'], ['AR', 'ar'], ['BD', 'bd'], ['BR', 'br'], ['CL', 'cl'], ['CO', 'co'],
    ['EC', 'sq50'], ['KE', 'sq50'], ['EG', 'r4060'], ['ID', 'r4060'], ['VN', 'r4060'], ['SA', 'sa'], ['MY', 'my'], ['AE', 'ae'], ['VE', 've'],
    ...EU.map((c) => [c, 'eu'])];
  const GENERIC = ['g3545', 'g2x2', 'g4060', 'g3348', 'g5070', 'g3040'];
  // documents people ask for by name, at the top of the list ([value prefix, size, text key])
  // - Türkiye: passport, ID card and driving licence all take the same "biyometrik fotoğraf"
  //   (nvi.gov.tr/pasaport, nvi.gov.tr/sss-kimlik-karti, nvi.gov.tr/sss-surucu-belgeleri-hizmetleri),
  //   and NVİ says it is 50 x 60 mm on a white background:
  //   https://www.nvi.gov.tr/istanbul/biyometrik-fotograf-nasil-olmalidir
  // - Schengen visa: 35 x 45 mm, full face (Czech foreign ministry, a Schengen state):
  //   https://mzv.gov.cz/jnp/en/information_for_aliens/supporting_documents_overview/photo.html
  // - US green card lottery: see `usdv` above
  const DOCS = [['trbio', 'tr', 'idDocTr'], ['schengen', 'eu', 'idDocSchengen'], ['usdv', 'usdv', 'idDocUsDv']];
  const KEY = 'lumivo.idSize';

  const $ = (id) => document.getElementById(id);
  const regionName = (() => {
    try {
      const dn = new Intl.DisplayNames([document.documentElement.lang || 'en'], { type: 'region' });
      return (c) => dn.of(c) || c;
    } catch (err) { return (c) => c; }
  })();
  const sizeText = (s) => (s.w === 50.8 ? '2 × 2 in (51 × 51 mm)' : `${s.w} × ${s.h} mm`);

  let opts = null; // { save(blob, name), toast(text), savePdf, printPdf, onSaved(), onClose(saved), onLook(photo, cat) }
  let current = null; // { size, photo (canvas), checks, out (canvas at 600 dpi) }

  function open(o) {
    opts = o;
    buildSelect();
    showStep('pick');
    $('idSheet').hidden = false;
  }
  function close() {
    $('idSheet').hidden = true;
    $('idNextSheet').hidden = true;
    current = null;
    if (opts && opts.onClose) opts.onClose(savedNow);
    savedNow = false;
  }
  let savedNow = false; // something was saved since the sheet opened

  // ---------- after a save: the next useful step (once per app session) ----------
  // a sheet of copies to print (after a single photo), or the same photo sized for one of
  // the named documents
  let nextShown = false;
  function saved(single) {
    savedNow = true;
    if (opts.onSaved) opts.onSaved();
    if (nextShown) return;
    nextShown = true;
    const doc = $('idCountry').value;
    $('idNextPrint').hidden = !single || doc.startsWith('usdv:'); // the DV photo is an upload only
    const list = $('idNextDocs');
    list.innerHTML = '';
    for (const [d, s, key] of DOCS) {
      const v = d + ':' + s;
      if (v === doc) continue;
      const b = document.createElement('button');
      b.className = 'id-next-doc';
      b.append(Object.assign(document.createElement('b'), { textContent: t(key) }),
        Object.assign(document.createElement('span'), { textContent: sizeText(SIZES[s]) }));
      b.onclick = () => { closeNext(); useDoc(v); };
      list.appendChild(b);
    }
    // the same shot with a Lumivo AI look (only opens the AI panel; nothing is sent from here)
    $('idNextLook').hidden = !opts.onLook;
    const looks = $('idNextLooks');
    looks.innerHTML = '';
    if (opts.onLook) for (const [style, cat] of LOOKS) {
      const b = document.createElement('button');
      b.className = 'id-next-look';
      b.append(Object.assign(document.createElement('img'), { src: `img/ai/${style}.webp`, alt: '' }),
        Object.assign(document.createElement('span'), { textContent: t('ai_' + style) }));
      b.onclick = () => look(cat);
      looks.appendChild(b);
    }
    setTimeout(() => {
      if ($('idSheet').hidden || !$('batchOverlay').hidden) return;
      $('toast').hidden = true; // the sheet's title says it was saved
      $('idNextSheet').hidden = false;
    }, 700);
  }
  function closeNext() { $('idNextSheet').hidden = true; }
  const LOOKS = [['hair_bob', 'hair'], ['anime', 'art'], ['figure_3d', 'art']];
  // leaves the ID sheet with the photo as it was taken (not the cut-out), for the AI panel
  function look(cat) {
    const src = current && current.src;
    if (!src) return;
    closeNext();
    $('idSheet').hidden = true;
    current = null;
    savedNow = false;
    opts.onLook(src, cat);
  }
  // the print panel, with this paper chosen
  function goPrint(paper) {
    closeNext();
    $('idPaper').value = paper;
    showFit();
    $('idPrintBox').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  // the photo already taken, made again for another document
  async function useDoc(v) {
    $('idCountry').value = v;
    try { localStorage.setItem(KEY, v); } catch (err) { /* private mode */ }
    showSpec();
    if (!current || !current.src) { showStep('pick'); return; }
    $('batchProgress').textContent = t('idChecking');
    $('batchOverlay').hidden = false;
    try {
      const res = await make(current.src, chosen());
      res.src = current.src;
      current = res;
      showResult();
      $('idSheet').querySelector('.sheet').scrollTop = 0;
    } catch (err) {
      console.error(err);
      opts.toast(t('aiFailed'));
    } finally {
      $('batchOverlay').hidden = true;
    }
  }

  function buildSelect() {
    const sel = $('idCountry');
    if (sel.options.length) return;
    const add = (parent, value, text) => {
      const o = document.createElement('option');
      o.value = value;
      o.textContent = text;
      parent.appendChild(o);
    };
    const g0 = document.createElement('optgroup');
    g0.label = t('idDocs');
    for (const [d, s, key] of DOCS) add(g0, d + ':' + s, `${t(key)} · ${sizeText(SIZES[s])}`);
    const g1 = document.createElement('optgroup');
    g1.label = t('idCountries');
    const list = COUNTRIES.map(([c, s]) => [c, s, regionName(c)]).sort((a, b) => a[2].localeCompare(b[2]));
    for (const [c, s, name] of list) add(g1, c + ':' + s, `${name} · ${sizeText(SIZES[s])}`);
    const g2 = document.createElement('optgroup');
    g2.label = t('idOtherSizes');
    for (const s of GENERIC) add(g2, '-:' + s, sizeText(SIZES[s]));
    sel.append(g0, g1, g2);
    // last choice, else the phone's country, else the common 35x45 mm
    let pick = null;
    try { pick = localStorage.getItem(KEY); } catch (err) { /* private mode */ }
    if (!pick || ![...sel.options].some((o) => o.value === pick)) {
      // the phone's region (tr-TR), else the app language's main country (tr)
      const LANG_COUNTRY = { tr: 'TR', ja: 'JP', ko: 'KR', ru: 'RU', de: 'DE', fr: 'FR', it: 'IT', hi: 'IN', pt: 'BR', es: 'ES', id: 'ID', vi: 'VN', th: 'TH', ar: 'SA' };
      const region = ((navigator.language || '').split('-')[1] || '').toUpperCase() || LANG_COUNTRY[document.documentElement.lang] || '';
      const hit = COUNTRIES.find(([c]) => c === region);
      pick = hit ? hit.join(':') : '-:g3545';
    }
    sel.value = pick;
    sel.onchange = () => {
      try { localStorage.setItem(KEY, sel.value); } catch (err) { /* private mode */ }
      showSpec();
    };
    showSpec();
  }
  const chosen = () => SIZES[$('idCountry').value.split(':')[1]];
  function showSpec() {
    const s = chosen();
    $('idSpec').textContent = t('idSpecLine', { size: sizeText(s), head: `${s.head[0]}–${s.head[1]}`,
      bg: t(s.bg === '#ffffff' ? 'idBgWhite' : 'idBgLight') })
      + (s.digital ? ' · ' + t('idDigitalLine', { px: `${s.digital.px} × ${s.digital.px}`, kb: s.digital.maxKB }) : '');
  }

  function showStep(step) {
    $('idPickStep').hidden = step !== 'pick';
    $('idResultStep').hidden = step !== 'result';
  }

  // ---------- reading the photo ----------
  async function useFile(file) {
    if (!file) return;
    $('batchProgress').textContent = t('idChecking');
    $('batchOverlay').hidden = false;
    try {
      let img;
      try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (err) {
        img = new Image();
        img.src = URL.createObjectURL(file);
        await img.decode();
      }
      const src = fitImage(img, 2400);
      const res = await make(src, chosen());
      current = res;
      current.src = src;
      showResult();
    } catch (err) {
      console.error(err);
      opts.toast(t('aiFailed'));
    } finally {
      $('batchOverlay').hidden = true;
    }
  }

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const lum = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];

  // finds the face, checks it and makes the finished photo
  const analyses = new WeakMap();
  async function make(src, size) {
    // one face analysis per photo (a second print size reuses it)
    const r = analyses.get(src) || (await AI.analyze(src));
    analyses.set(src, r);
    const W = src.width, H = src.height;
    const checks = [];
    const add = (key, ok, level = 'fail') => checks.push({ key, ok, level });
    if (!r.lms.length) {
      add('idNoFace', false);
      return { size, checks, out: null };
    }
    const lm = r.lms[0];
    // the cut-out has to cover the face (a drawing or a very dark photo can fool the face model
    // alone, and would come out as an empty picture)
    const mk = r.mask.getContext('2d').getImageData(0, 0, r.mask.width, r.mask.height), FACE = [10, 338, 284, 356, 454, 361, 397, 378, 152, 149, 172, 132, 234, 127, 54, 109, 1, 50, 280, 151];
    const covered = FACE.filter((i) => {
      const x = Math.round((lm[i].x * 0.8 + lm[1].x * 0.2) * (mk.width - 1)), y = Math.round((lm[i].y * 0.8 + lm[1].y * 0.2) * (mk.height - 1));
      return mk.data[(y * mk.width + x) * 4] > 140;
    }).length / FACE.length;
    if (covered < 0.7) {
      add('idNoFace', false);
      return { size, checks, out: null };
    }
    add('idOneFace', r.lms.length === 1);
    const P = (i) => ({ x: lm[i].x * W, y: lm[i].y * H });
    const eL = { x: (P(33).x + P(133).x) / 2, y: (P(33).y + P(133).y) / 2 };
    const eR = { x: (P(362).x + P(263).x) / 2, y: (P(362).y + P(263).y) / 2 };
    const roll = Math.atan2(eR.y - eL.y, eR.x - eL.x);
    const fw = dist(P(234), P(454));
    // head tilted sideways: up to 8° it's straightened here, more has to be taken again
    add('idLevel', Math.abs(roll) < (8 * Math.PI) / 180);
    // looking straight at the camera: the nose half way between the sides of the face
    const sideMid = { x: (P(234).x + P(454).x) / 2, y: (P(234).y + P(454).y) / 2 };
    const yaw = ((P(1).x - sideMid.x) * Math.cos(roll) + (P(1).y - sideMid.y) * Math.sin(roll)) / fw;
    add('idStraight', Math.abs(yaw) < 0.07);
    // chin not up or down: where the nose sits between the eyes and the chin
    const eyeMid = { x: (eL.x + eR.x) / 2, y: (eL.y + eR.y) / 2 };
    const pitch = dist(P(1), eyeMid) / Math.max(1, dist(P(152), eyeMid));
    add('idChin', pitch > 0.3 && pitch < 0.56, 'warn');
    // eyes open, mouth closed
    const ear = (u, d, a, b) => dist(P(u), P(d)) / Math.max(1, dist(P(a), P(b)));
    add('idEyes', Math.min(ear(159, 145, 33, 133), ear(386, 374, 362, 263)) > 0.16);
    add('idMouth', dist(P(13), P(14)) / fw < 0.035);

    // the photo turned level around the eyes (points turned with it)
    const c = eyeMid, cos = Math.cos(-roll), sin = Math.sin(-roll);
    const turn = (p) => ({ x: c.x + (p.x - c.x) * cos - (p.y - c.y) * sin, y: c.y + (p.x - c.x) * sin + (p.y - c.y) * cos });
    const level = document.createElement('canvas');
    level.width = W;
    level.height = H;
    const lg = level.getContext('2d', { willReadFrequently: true });
    const levelMask = document.createElement('canvas');
    levelMask.width = W;
    levelMask.height = H;
    const mg = levelMask.getContext('2d', { willReadFrequently: true });
    for (const [g, img] of [[lg, src], [mg, r.mask]]) {
      g.translate(c.x, c.y);
      g.rotate(-roll);
      g.translate(-c.x, -c.y);
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, 0, W, H);
      g.setTransform(1, 0, 0, 1, 0, 0);
    }
    const chin = turn(P(152)), top = turn(P(10));
    const cx = (turn(P(234)).x + turn(P(454)).x) / 2;
    // the top of the head (with the hair): the highest row of "person" over the forehead
    const md = mg.getImageData(0, 0, W, H).data;
    let crown = null;
    const x0 = Math.max(0, Math.round(cx - fw * 0.18)), x1 = Math.min(W - 1, Math.round(cx + fw * 0.18));
    for (let y = 0; y < top.y && crown === null; y++) {
      let n = 0;
      for (let x = x0; x <= x1; x++) if (md[(y * W + x) * 4] > 140) n++;
      if (n > (x1 - x0 + 1) * 0.5) crown = y;
    }
    const cut = crown === null || crown <= 1; // hair touches the top of the photo
    if (crown === null) crown = top.y - (chin.y - top.y) * 0.22;

    // light on both cheeks about the same
    const ld = lg.getImageData(0, 0, W, H).data;
    const patch = (p) => {
      let s = 0, n = 0;
      const rr = Math.max(2, Math.round(fw * 0.05));
      for (let y = Math.round(p.y) - rr; y <= p.y + rr; y++) for (let x = Math.round(p.x) - rr; x <= p.x + rr; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        s += lum(ld, (y * W + x) * 4); n++;
      }
      return n ? s / n : 0;
    };
    const cl = patch(turn(P(50))), cr = patch(turn(P(280)));
    add('idLight', Math.min(cl, cr) / Math.max(1, cl, cr) > 0.78, 'warn');
    // sharp: how much the face's fine detail stands out (Laplacian variance at a fixed size)
    add('idSharp', sharpness(level, cx, (top.y + chin.y) / 2, fw) > 18, 'warn');

    // the crop: the head the middle of the allowed range, a little more room above it than
    // below the chin (the eyes then land where the rules want them)
    const headPx = chin.y - crown;
    const headMm = (size.head[0] + size.head[1]) / 2;
    const dpi = 600;
    const ppm = dpi / MM;
    const outW = Math.round(size.w * ppm), outH = Math.round(size.h * ppm);
    const k = (headMm * ppm) / headPx; // output pixels per photo pixel
    const topMm = (size.h - headMm) * 0.38;
    const sx = cx - outW / 2 / k, sy = crown - (topMm * ppm) / k;
    const sh = outH / k;
    // the photo must reach below the chin far enough (shoulders); above and beside the head
    // it's only background, which is replaced anyway
    add('idFits', sy + sh <= H + sh * 0.02 && !cut);
    // close enough: at 300 dpi the face shouldn't need blowing up much
    add('idClose', k / 2 < 1.6, 'warn');
    add('idHeadTop', !cut);

    // the finished photo: background colour, then the person cut out
    const out = document.createElement('canvas');
    out.width = outW;
    out.height = outH;
    const og = out.getContext('2d');
    og.fillStyle = size.bg;
    og.fillRect(0, 0, outW, outH);
    const person = document.createElement('canvas');
    person.width = outW;
    person.height = outH;
    const pg = person.getContext('2d');
    pg.imageSmoothingQuality = 'high';
    pg.drawImage(level, sx, sy, outW / k, sh, 0, 0, outW, outH);
    // the person's outline: a crisp version of the soft mask, so no old background shows
    const alpha = document.createElement('canvas');
    alpha.width = outW;
    alpha.height = outH;
    const ag = alpha.getContext('2d', { willReadFrequently: true });
    ag.drawImage(levelMask, sx, sy, outW / k, sh, 0, 0, outW, outH);
    const ad = ag.getImageData(0, 0, outW, outH);
    for (let i = 0; i < ad.data.length; i += 4) {
      const v = Math.min(1, Math.max(0, (ad.data[i] / 255 - 0.35) / 0.35));
      ad.data[i + 3] = Math.round(v * v * (3 - 2 * v) * 255);
    }
    keepPerson(ad, outW, outH, (cx - sx) * k, ((crown + chin.y) / 2 - sy) * k);
    ag.putImageData(ad, 0, 0);
    pg.globalCompositeOperation = 'destination-in';
    pg.drawImage(alpha, 0, 0);
    og.drawImage(person, 0, 0);
    // where the head ended up (for the guide lines), in output pixels
    const guide = { crown: (crown - sy) * k, chin: (chin.y - sy) * k, ppm };
    return { size, checks, out, guide };
  }

  // bits of the old background that the model took for a person (not joined to the one in the
  // photo) are cleared: a flood fill from the face over a coarse grid keeps only what's joined
  function keepPerson(img, w, h, fx, fy) {
    const S = 6, gw = Math.ceil(w / S), gh = Math.ceil(h / S), d = img.data;
    const on = new Uint8Array(gw * gh); // 1 = something here, 2 = joined to the face
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 8) on[((y / S) | 0) * gw + ((x / S) | 0)] = 1;
    const start = Math.min(gh - 1, Math.max(0, (fy / S) | 0)) * gw + Math.min(gw - 1, Math.max(0, (fx / S) | 0));
    if (on[start] !== 1) return; // the face isn't in the cut-out: leave it as it is
    const todo = [start];
    on[start] = 2;
    while (todo.length) {
      const i = todo.pop(), x = i % gw;
      for (const j of [x ? i - 1 : -1, x < gw - 1 ? i + 1 : -1, i - gw, i + gw]) if (j >= 0 && j < on.length && on[j] === 1) { on[j] = 2; todo.push(j); }
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on[((y / S) | 0) * gw + ((x / S) | 0)] === 1) d[(y * w + x) * 4 + 3] = 0;
  }

  function sharpness(img, cx, cy, fw) {
    const S = 160;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d', { willReadFrequently: true });
    const side = fw * 0.7;
    g.drawImage(img, cx - side / 2, cy - side / 2, side, side, 0, 0, S, S);
    const d = g.getImageData(0, 0, S, S).data;
    const L = new Float32Array(S * S);
    for (let i = 0; i < S * S; i++) L[i] = lum(d, i * 4);
    let sum = 0, sq = 0, n = 0;
    for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) {
      const i = y * S + x;
      const v = 4 * L[i] - L[i - 1] - L[i + 1] - L[i - S] - L[i + S];
      sum += v; sq += v * v; n++;
    }
    const m = sum / n;
    return sq / n - m * m;
  }

  // ---------- the result screen ----------
  function showResult() {
    const { out, checks, size } = current;
    showStep('result');
    const list = $('idChecks');
    list.innerHTML = '';
    for (const c of checks) {
      const li = document.createElement('li');
      li.className = c.ok ? 'ok' : c.level;
      li.textContent = (c.ok ? '✓ ' : c.level === 'warn' ? '! ' : '✕ ') + t(c.ok ? c.key + 'Ok' : c.key);
      list.appendChild(li);
    }
    const failed = checks.some((c) => !c.ok && c.level === 'fail');
    $('idVerdict').textContent = t(failed ? 'idVerdictFail' : checks.some((c) => !c.ok) ? 'idVerdictWarn' : 'idVerdictOk');
    $('idVerdict').className = 'id-verdict ' + (failed ? 'fail' : 'ok');
    for (const id of ['idSave', 'idSaveSheet', 'idSavePdf', 'idPrint']) $(id).disabled = !out;
    $('idPrintBox').hidden = !out;
    if (out) buildPrintPanel();
    drawPreview();
    $('idSizeNote').textContent = sizeText(size);
  }
  function drawPreview() {
    const cv = $('idPreview');
    const { out, guide, size } = current;
    if (!out) {
      cv.width = cv.height = 1;
      return;
    }
    const k = Math.min(1, 520 / out.height);
    cv.width = Math.round(out.width * k);
    cv.height = Math.round(out.height * k);
    const g = cv.getContext('2d');
    g.drawImage(out, 0, 0, cv.width, cv.height);
    if ($('idGuides').checked) {
      // where the chin and the top of the head may be (the allowed head sizes)
      g.strokeStyle = 'rgba(255,170,40,.9)';
      g.lineWidth = 1.5;
      g.setLineDash([5, 4]);
      const mid = (guide.crown + guide.chin) / 2;
      for (const mm of size.head) {
        const half = (mm * guide.ppm) / 2;
        for (const y of [mid - half, mid + half]) {
          g.beginPath();
          g.moveTo(0, y * k);
          g.lineTo(cv.width, y * k);
          g.stroke();
        }
      }
      g.setLineDash([]);
    }
  }

  // ---------- saving ----------
  const toBlob = (c, q) => new Promise((res) => c.toBlob(res, 'image/jpeg', q));
  async function saveSingle() {
    const { out, size } = current;
    let file = out;
    let blob;
    if (size.digital) {
      // online forms with a size limit: the asked pixels, and smaller until it fits
      file = document.createElement('canvas');
      file.width = file.height = size.digital.px;
      const g = file.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(out, 0, 0, file.width, file.height);
      // (kB taken as 1000 bytes, the stricter reading)
      for (let q = 0.92; q >= 0.3; q -= 0.06) {
        blob = await toBlob(file, q);
        if (blob.size <= size.digital.maxKB * 1000) break;
      }
    } else blob = await toBlob(file, 0.95);
    await opts.save(blob, 'Lumivo_ID_' + stamp());
    opts.toast(t('idSaved'));
    saved(true);
  }
  // ---------- printing ----------
  // papers: photo prints have no margin and may be turned either way; office paper keeps a
  // margin for home printers
  const PAPERS = {
    p10x15: { w: 101.6, h: 152.4, margin: 0, label: '10 × 15 cm (4 × 6 in)' },
    p13x18: { w: 127, h: 177.8, margin: 0, label: '13 × 18 cm (5 × 7 in)' },
    p9x13: { w: 89, h: 127, margin: 0, label: '9 × 13 cm (3.5 × 5 in)' },
    a4: { w: 210, h: 297, margin: 6, label: 'A4 (210 × 297 mm)' },
    letter: { w: 215.9, h: 279.4, margin: 6, label: 'Letter (8.5 × 11 in)' },
  };
  // Places the photos on the paper in rows: `count` of the main size (0 = as many as fit),
  // then the second size, if any, in the space left. Tries both ways round (photo papers)
  // and a 1 mm gap or none, and keeps the layout with the most main photos, then the most in
  // all. Returns { pw, ph, items: [{ x, y, s }] } in mm.
  function layout(paperKey, main, count, extra) {
    const p = PAPERS[paperKey];
    const turns = p.margin ? [[p.w, p.h]] : [[p.w, p.h], [p.h, p.w]];
    let best = null;
    for (const [pw, ph] of turns) for (const gap of [1, 0]) {
      const m = p.margin, W = pw - 2 * m, H = ph - 2 * m;
      const items = [];
      let x = 0, y = 0, rowH = 0;
      const place = (s) => {
        if (x > 0 && x + s.w > W + 0.01) { x = 0; y += rowH + gap; rowH = 0; }
        if (x + s.w > W + 0.01 || y + s.h > H + 0.01) return false;
        items.push({ x, y, s });
        x += s.w + gap;
        rowH = Math.max(rowH, s.h);
        return true;
      };
      let nMain = 0;
      while ((!count || nMain < count) && place(main)) nMain++;
      if (extra) {
        // the second size starts on a new row when it's a different height
        if (x > 0 && Math.abs(extra.h - main.h) > 0.5) { x = 0; y += rowH + gap; rowH = 0; }
        while (place(extra)) { /* fill */ }
      }
      // centre the whole block on the paper
      const bw = Math.max(0, ...items.map((i) => i.x + i.s.w)), bh = Math.max(0, ...items.map((i) => i.y + i.s.h));
      const ox = (pw - bw) / 2, oy = (ph - bh) / 2;
      for (const i of items) { i.x += ox; i.y += oy; }
      const score = nMain * 1000 + items.length;
      if (!best || score > best.score) best = { pw, ph, items, nMain, score, bw, bh };
    }
    return best;
  }

  // draws the sheet: white paper, the photos, a thin outline to cut along, and a 10 mm ruler
  // to check the printer kept the size (when there's room for it)
  function renderSheet(L, dpi, outs) {
    const ppm = dpi / MM;
    const c = document.createElement('canvas');
    c.width = Math.round(L.pw * ppm);
    c.height = Math.round(L.ph * ppm);
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = 'high';
    for (const i of L.items) g.drawImage(outs.get(i.s), i.x * ppm, i.y * ppm, i.s.w * ppm, i.s.h * ppm);
    g.strokeStyle = '#c4c4c4';
    g.lineWidth = Math.max(1, ppm * 0.1);
    for (const i of L.items) g.strokeRect(i.x * ppm, i.y * ppm, i.s.w * ppm, i.s.h * ppm);
    // the ruler goes under the photos, or beside them
    const below = (L.ph - L.bh) / 2, beside = (L.pw - L.bw) / 2;
    let rx = null, ry = null;
    if (below >= 4) { rx = (L.pw - L.bw) / 2; ry = L.ph - below + 1; } else if (beside >= 13) { rx = L.pw - beside + 1.5; ry = (L.ph - L.bh) / 2; }
    if (rx !== null) {
      g.strokeStyle = '#555';
      g.fillStyle = '#555';
      g.lineWidth = Math.max(1, ppm * 0.15);
      const x0 = rx * ppm, y0 = (ry + 1.5) * ppm;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x0 + 10 * ppm, y0);
      for (let mm = 0; mm <= 10; mm++) {
        g.moveTo(x0 + mm * ppm, y0);
        g.lineTo(x0 + mm * ppm, y0 - (mm % 5 ? 0.6 : 1.2) * ppm);
      }
      g.stroke();
      g.font = `${Math.round(1.8 * ppm)}px sans-serif`;
      g.textBaseline = 'middle';
      g.fillText('10 mm', x0 + 11 * ppm, y0 - 0.4 * ppm);
    }
    return c;
  }

  // A one-page PDF whose page is exactly the paper and whose picture fills it, so printing it
  // "at 100%" keeps every photo at its real size
  function makePdf(jpeg, imgW, imgH, wMm, hMm) {
    const wPt = ((wMm / MM) * 72).toFixed(2), hPt = ((hMm / MM) * 72).toFixed(2);
    const enc = (s) => new TextEncoder().encode(s);
    const parts = [];
    const offsets = [];
    let len = 0;
    const push = (b) => { parts.push(b); len += b.length; };
    push(enc('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'));
    const obj = (n, body) => { offsets[n] = len; push(enc(`${n} 0 obj\n`)); for (const b of body) push(typeof b === 'string' ? enc(b) : b); push(enc('\nendobj\n')); };
    obj(1, ['<< /Type /Catalog /Pages 2 0 R >>']);
    obj(2, ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>']);
    obj(3, [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`]);
    obj(4, [`<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, '\nendstream']);
    const content = `q ${wPt} 0 0 ${hPt} 0 0 cm /Im0 Do Q`;
    obj(5, [`<< /Length ${content.length} >>\nstream\n${content}\nendstream`]);
    const xref = len;
    let x = 'xref\n0 6\n0000000000 65535 f \n';
    for (let n = 1; n <= 5; n++) x += String(offsets[n]).padStart(10, '0') + ' 00000 n \n';
    push(enc(x + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
    return new Blob(parts, { type: 'application/pdf' });
  }

  // the print choices on screen, and how many photos they give
  function buildPrintPanel() {
    const paper = $('idPaper');
    if (!paper.options.length) {
      for (const [k, p] of Object.entries(PAPERS)) paper.add(new Option(p.label, k));
      paper.value = 'p10x15';
      const copies = $('idCopies');
      copies.add(new Option(t('idCopiesFill'), '0'));
      for (const n of [1, 2, 4, 6, 8, 12]) copies.add(new Option(t('idCopiesN', { n }), String(n)));
      const dpi = $('idDpi');
      dpi.add(new Option('300 dpi', '300'));
      dpi.add(new Option(t('idDpiHigh'), '600'));
      for (const id of ['idPaper', 'idCopies', 'idExtra', 'idDpi']) $(id).onchange = showFit;
    }
    // the second size: any other size the app knows (one entry per size)
    const extra = $('idExtra');
    extra.innerHTML = '';
    extra.add(new Option(t('idExtraNone'), ''));
    const seen = new Set([sizeKeyOf(current.size)]);
    for (const [k, s] of Object.entries(SIZES)) {
      if (k === 'usdv') continue; // an upload-only photo, same print size as the US one
      const key = sizeKeyOf(s);
      if (seen.has(key)) continue;
      seen.add(key);
      extra.add(new Option(`${sizeText(s)} · ${s.head[0]}–${s.head[1]} mm`, k));
    }
    showFit();
  }
  const sizeKeyOf = (s) => `${s.w}x${s.h}:${s.head}:${s.bg}`;
  function currentLayout() {
    const extraKey = $('idExtra').value;
    return layout($('idPaper').value, current.size, +$('idCopies').value, extraKey ? SIZES[extraKey] : null);
  }
  function showFit() {
    const L = currentLayout();
    const n2 = L.items.length - L.nMain;
    $('idFit').textContent = n2 ? t('idFitTwo', { n: L.nMain, m: n2 }) : t('idFitOne', { n: L.nMain });
  }
  // the finished photo in every size the layout uses (the second size made from the same shot)
  async function photosFor(L) {
    const outs = new Map([[current.size, current.out]]);
    for (const i of L.items) {
      if (outs.has(i.s)) continue;
      const r = await make(current.src, i.s);
      outs.set(i.s, r.out);
    }
    return outs;
  }
  async function sheetCanvas() {
    const L = currentLayout();
    if (!L.items.length) throw new Error('nothing fits');
    const c = renderSheet(L, +$('idDpi').value, await photosFor(L));
    return { L, c };
  }
  async function saveSheetImage() {
    const { L, c } = await sheetCanvas();
    await opts.save(await toBlob(c, 0.95), 'Lumivo_ID_sheet_' + stamp());
    opts.toast(t('idSheetSaved', { n: L.items.length }));
    saved(false);
  }
  async function sheetPdf() {
    const { L, c } = await sheetCanvas();
    const jpeg = new Uint8Array(await (await toBlob(c, 0.95)).arrayBuffer());
    return { L, pdf: makePdf(jpeg, c.width, c.height, L.pw, L.ph) };
  }
  async function saveSheetPdf() {
    const { pdf } = await sheetPdf();
    await opts.savePdf(pdf, 'Lumivo_ID_sheet_' + stamp());
    opts.toast(t('idPdfSaved'));
    saved(false);
  }
  async function printSheet() {
    const { L, pdf } = await sheetPdf();
    await opts.printPdf(pdf, 'Lumivo ID photos', L.pw, L.ph);
  }
  const stamp = () => new Date().toISOString().replace(/\D/g, '').slice(0, 14);

  // ---------- wiring ----------
  function wire() {
    const camera = document.createElement('input');
    camera.type = 'file';
    camera.accept = 'image/*';
    camera.capture = 'user';
    const gallery = document.createElement('input');
    gallery.type = 'file';
    gallery.accept = 'image/*';
    for (const inp of [camera, gallery]) inp.onchange = () => { const f = inp.files[0]; inp.value = ''; useFile(f); };
    $('idTake').onclick = () => camera.click();
    $('idChoose').onclick = () => gallery.click();
    $('idRetake').onclick = () => showStep('pick');
    if ($('idClose')) $('idClose').onclick = close; // (the web version, scripts/build-id-web.mjs, has no close button)
    $('idGuides').onchange = drawPreview;
    $('idNext10x15').onclick = () => goPrint('p10x15');
    $('idNextA4').onclick = () => goPrint('a4');
    $('idNextDone').onclick = closeNext;
    $('idNextSheet').onclick = (e) => { if (e.target === $('idNextSheet')) closeNext(); };
    const busy = async (btn, fn) => {
      if (btn.disabled) return;
      btn.disabled = true;
      try { await fn(); } catch (err) { console.error(err); opts.toast(t('idSaveFailed')); } finally { btn.disabled = false; }
    };
    $('idSave').onclick = () => busy($('idSave'), saveSingle);
    $('idSaveSheet').onclick = () => busy($('idSaveSheet'), saveSheetImage);
    $('idSavePdf').onclick = () => busy($('idSavePdf'), saveSheetPdf);
    $('idPrint').onclick = () => busy($('idPrint'), printSheet);
    // (for tests) a photo without the file picker
    window.__idPhotoTest = (file) => useFile(file);
  }
  wire();

  window.IdPhoto = { open, close, SIZES, isOpen: () => !$('idSheet').hidden,
    nextOpen: () => !$('idNextSheet').hidden, closeNext, _make: make, _layout: layout, _makePdf: makePdf };
})();
