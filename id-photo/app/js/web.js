// The small part the app normally provides to js/idphoto.js: texts, image fitting, saving as
// downloads, printing and the short messages. Nothing here talks to a server.
(function () {
  const $ = (id) => document.getElementById(id);
  window.t = (key, vars) => {
    let s = window.ID_TEXTS[key] ?? key;
    if (vars) for (const k in vars) s = s.replace('{' + k + '}', vars[k]);
    return s;
  };
  window.fitImage = (img, max) => {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const s = Math.min(1, max / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * s);
    c.height = Math.round(h * s);
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, c.width, c.height);
    return c;
  };
  function download(blob, name, ext) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name + '.' + ext;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  let timer;
  function toast(text) {
    $('toast').textContent = text;
    $('toast').hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => { $('toast').hidden = true; }, 3500);
  }
  window.startIdTool = () => {
    // on a computer "take a photo" would only open the same file window: one button there
    if (!matchMedia('(pointer: coarse)').matches) {
      $('idTake').hidden = true;
      $('idChoose').className = 'big-btn';
    }
    IdPhoto.open({
      toast,
      save: async (blob, name) => download(blob, name, 'jpg'),
      savePdf: async (blob, name) => download(blob, name, 'pdf'),
      printPdf: async (blob) => {
        if (!window.open(URL.createObjectURL(blob), '_blank')) download(blob, 'id-photo-sheet', 'pdf');
      },
    });
    new MutationObserver(() => { $('firstNote').hidden = $('idPickStep').hidden; }).observe($('idPickStep'), { attributes: true });
    addEventListener('keydown', (e) => { if (e.key === 'Escape') IdPhoto.closeNext(); });
  };
})();
