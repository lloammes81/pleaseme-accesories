// ══════════════════════════════════════════════════════════════
//  PLEASEME — Logo como marca de agua (sombra) en el fondo de la factura
//
//  El logo se convierte en una "sombra" muy clara y transparente:
//  - Si el logo tiene fondo oscuro (ej. dorado sobre negro), el fondo
//    se vuelve transparente y solo queda el dibujo del logo.
//  - Si tiene fondo claro, pasa lo mismo al revés.
//  Así no se imprime ningún bloque negro y casi no gasta tóner.
//
//  pmMarcaAguaPreparar(src)  → convierte el logo (asíncrono) y lo guarda.
//  pmMarcaAgua(src)          → la marca ya lista (o null si aún no está).
//  pmDibujarMarcaAgua(doc, src, W, H) → la dibuja centrada en la página del PDF.
// ══════════════════════════════════════════════════════════════
(function(){
  const LS_KEY = 'pm_marca_agua_v1';
  const TONO = [70, 58, 35];   // color de la sombra (marrón oscuro)
  const OPACIDAD = 0.10;       // 10% → sombra muy suave
  const MAX_PX = 700;
  let cache = null;            // {firma, data, ratio}
  const enCurso = {};

  const firmaDe = src => src ? src.length + ':' + src.slice(-40) : '';

  try{ cache = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); }catch(e){ cache = null; }

  function convertir(img){
    let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const k = Math.min(1, MAX_PX / Math.max(w, h));
    w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k));
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    const im = ctx.getImageData(0, 0, w, h), d = im.data;
    const lum = i => (0.299*d[i] + 0.587*d[i+1] + 0.114*d[i+2]) / 255;
    // ¿Fondo oscuro o claro? → promedio de las 4 esquinas (solo píxeles opacos)
    let suma = 0, n = 0;
    [0, (w-1)*4, (h-1)*w*4, ((h-1)*w + w-1)*4].forEach(i => { if(d[i+3] > 128){ suma += lum(i); n++; } });
    const fondoOscuro = n ? (suma/n) < 0.5 : false;
    for(let i = 0; i < d.length; i += 4){
      const L = lum(i);
      let tinta = fondoOscuro ? L : 1 - L;
      tinta = tinta < 0.12 ? 0 : (tinta - 0.12) / 0.88;   // limpia ruido del fondo
      const a = tinta * (d[i+3] / 255) * OPACIDAD;
      d[i] = TONO[0]; d[i+1] = TONO[1]; d[i+2] = TONO[2];
      d[i+3] = Math.round(a * 255);
    }
    ctx.putImageData(im, 0, 0);
    return { data: cv.toDataURL('image/png'), ratio: h / w };
  }

  function pmMarcaAguaPreparar(src){
    src = (src || '').trim();
    if(!src || src.length < 100) return Promise.resolve(null);
    const firma = firmaDe(src);
    if(cache && cache.firma === firma) return Promise.resolve(cache);
    if(enCurso[firma]) return enCurso[firma];
    enCurso[firma] = new Promise(resolve => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try{
          const r = convertir(img);
          cache = { firma, data: r.data, ratio: r.ratio };
          try{ localStorage.setItem(LS_KEY, JSON.stringify(cache)); }catch(e){}
          resolve(cache);
        }catch(e){ console.warn('[marca de agua]', e); resolve(null); }
        delete enCurso[firma];
      };
      img.onerror = () => { delete enCurso[firma]; resolve(null); };
      img.src = src;
    });
    return enCurso[firma];
  }

  function pmMarcaAgua(src){
    src = (src || '').trim();
    if(!src) return null;
    if(cache && cache.firma === firmaDe(src)) return cache;
    pmMarcaAguaPreparar(src);   // se prepara para la próxima vez
    return null;
  }

  function pmDibujarMarcaAgua(doc, src, W, H){
    const m = pmMarcaAgua(src);
    if(!m) return false;
    try{
      const ancho = W * 0.7, alto = ancho * m.ratio;
      const altoMax = H * 0.6;
      const k = alto > altoMax ? altoMax / alto : 1;
      const w = ancho * k, h = alto * k;
      doc.addImage(m.data, 'PNG', (W - w) / 2, (H - h) / 2, w, h, 'pm_marca_agua', 'FAST');
      return true;
    }catch(e){ console.warn('[marca de agua] PDF:', e); return false; }
  }

  // Logo dentro de un círculo (encabezado de la factura), con aro dorado
  function pmLogoCirculo(doc, src, cx, cy, r, oro, inicial){
    src = (src || '').trim();
    let ok = false;
    if(src.indexOf('data:image/') === 0){
      const fmt = /^data:image\/png/i.test(src) ? 'PNG' : 'JPEG';
      try{
        doc.saveGraphicsState();
        doc.circle(cx, cy, r, null); doc.clip(); doc.discardPath();
        doc.addImage(src, fmt, cx - r, cy - r, r * 2, r * 2, 'pm_logo_circulo', 'FAST');
        doc.restoreGraphicsState();
        ok = true;
      }catch(e){
        try{ doc.restoreGraphicsState(); }catch(_){}
        console.warn('[logo] PDF:', e);
      }
    }
    if(!ok){
      doc.setFont('helvetica', 'bold'); doc.setFontSize(r * 1.1);
      doc.setTextColor(oro[0], oro[1], oro[2]);
      doc.text(String(inicial || 'P')[0].toUpperCase(), cx, cy + r * 0.38, { align: 'center' });
    }
    doc.setDrawColor(oro[0], oro[1], oro[2]); doc.setLineWidth(0.6);
    doc.circle(cx, cy, r, 'S');
    return ok;
  }

  // Prepara la marca en cuanto la página tenga los datos de la empresa
  function precargar(){
    try{
      if(typeof window.getCompanyInfo !== 'function') return;
      const co = window.getCompanyInfo() || {};
      pmMarcaAguaPreparar(co._logoB64 || co.logoB64 || co.logo_b64 || co.logo || co.logoUrl || co.logo_data || co.logo_url || '');
    }catch(e){}
  }
  window.addEventListener('load', () => { precargar(); setTimeout(precargar, 3000); setTimeout(precargar, 10000); });

  window.pmMarcaAguaPreparar = pmMarcaAguaPreparar;
  window.pmMarcaAgua = pmMarcaAgua;
  window.pmDibujarMarcaAgua = pmDibujarMarcaAgua;
  window.pmLogoCirculo = pmLogoCirculo;
})();
