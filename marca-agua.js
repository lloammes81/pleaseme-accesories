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
  const LS_KEY = 'pm_marca_agua_v3';
  const TONO = [70, 58, 35];   // color de la sombra (marrón oscuro)
  const OPACIDAD = 0.10;       // 10% → sombra muy suave
  const MAX_PX = 700;
  let cache = null;            // {firma, data, ratio, logo, logoRatio}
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
    // Dos versiones: "sombra" (marca de agua) y "logo" (colores originales, sin fondo)
    const sombra = ctx.createImageData(w, h), sd = sombra.data;
    const logo = ctx.createImageData(w, h), ld = logo.data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for(let i = 0; i < d.length; i += 4){
      const L = lum(i);
      let tinta = fondoOscuro ? L : 1 - L;
      tinta = tinta < 0.12 ? 0 : (tinta - 0.12) / 0.88;   // limpia ruido del fondo
      tinta *= d[i+3] / 255;
      sd[i] = TONO[0]; sd[i+1] = TONO[1]; sd[i+2] = TONO[2];
      sd[i+3] = Math.round(tinta * OPACIDAD * 255);
      // Logo sin fondo: mismo color, con el borde suavizado (se aclara el tono oscuro del antialias)
      const fuerza = Math.min(1, tinta * 3);
      const aclarar = fondoOscuro && L > 0.02 ? Math.min(3, 0.55 / L) : 1;
      ld[i]   = Math.min(255, d[i]   * Math.max(1, aclarar * (1 - fuerza) + fuerza));
      ld[i+1] = Math.min(255, d[i+1] * Math.max(1, aclarar * (1 - fuerza) + fuerza));
      ld[i+2] = Math.min(255, d[i+2] * Math.max(1, aclarar * (1 - fuerza) + fuerza));
      ld[i+3] = Math.round(fuerza * 255);
      if(fuerza > 0.25){
        const p = i / 4, x = p % w, y = (p - x) / w;
        if(x < x0) x0 = x; if(x > x1) x1 = x; if(y < y0) y0 = y; if(y > y1) y1 = y;
      }
    }
    ctx.putImageData(sombra, 0, 0);
    const res = { data: cv.toDataURL('image/png'), ratio: h / w };
    if(x1 >= x0 && y1 >= y0){
      // Recorta el logo a su contenido real
      ctx.putImageData(logo, 0, 0);
      const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
      const cv2 = document.createElement('canvas');
      cv2.width = cw; cv2.height = ch;
      cv2.getContext('2d').drawImage(cv, x0, y0, cw, ch, 0, 0, cw, ch);
      // Halo blanco alrededor del logo: tapa el aro donde pasa por detrás de las letras
      const pad = Math.round(Math.max(cw, ch) * 0.02) + 2;
      const cv3 = document.createElement('canvas');
      cv3.width = cw + pad * 2; cv3.height = ch + pad * 2;
      const c3 = cv3.getContext('2d');
      c3.shadowColor = '#fff'; c3.shadowBlur = pad;
      for(let k = 0; k < 6; k++) c3.drawImage(cv2, pad, pad);
      c3.shadowColor = 'transparent'; c3.shadowBlur = 0;
      c3.globalCompositeOperation = 'source-atop';
      c3.fillStyle = '#fff'; c3.fillRect(0, 0, cv3.width, cv3.height);
      c3.globalCompositeOperation = 'source-over';
      c3.drawImage(cv2, pad, pad);
      res.logo = cv3.toDataURL('image/png');
      res.logoRatio = cv3.height / cv3.width;
    }
    return res;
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
          cache = { firma, data: r.data, ratio: r.ratio, logo: r.logo || '', logoRatio: r.logoRatio || 1 };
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

  // Logo en el encabezado: aro dorado con el logo (sin fondo) encima,
  // más grande que el círculo para que la corona y las letras sobresalgan.
  // Si el logo sin fondo aún no está listo, se usa el logo recortado dentro del círculo.
  function pmLogoCirculo(doc, src, cx, cy, r, oro, inicial){
    src = (src || '').trim();
    let ok = false;
    const m = pmMarcaAgua(src);
    if(m && m.logo){
      try{
        doc.setDrawColor(oro[0], oro[1], oro[2]); doc.setLineWidth(0.6);
        doc.circle(cx, cy, r, 'S');
        let h = r * 2 * 1.15, w = h / m.logoRatio;
        const wMax = r * 2 * 1.5;
        if(w > wMax){ w = wMax; h = w * m.logoRatio; }
        doc.addImage(m.logo, 'PNG', cx - w / 2, cy - h / 2, w, h, 'pm_logo_sin_fondo', 'FAST');
        return true;
      }catch(e){ console.warn('[logo] PDF sin fondo:', e); }
    }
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
