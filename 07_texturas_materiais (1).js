(() => {
  // Módulo 07: Motor de Texturas Procedurais & Materiais PBR Leves (Anti-Plástico / Anti-Liso)
  // Cobre superfícies reais de rua amazônica/urbana (Ananindeua - We 58 / Cidade Nova) e equipamentos militares:
  // - Asfalto gasto com marcas de pneu, fissuras, brita e pintura "30" / faixas
  // - Calçada irregular de cimento com limo/desgaste, meio-fio amarelo e vala/bueiro/esgoto lateral
  // - Paredes reais: tijolo aparente, reboco descascado (rosa/verde-água), azulejo gasto e concreto bruto
  // - Portão de grade metálica com chapa inferior azulada + vegetação densa de jardim/quintal
  // - Farda Ripstop militar (trama quadriculada c/ relevo), borracha tratorada de pneu/coturno e pelagem animal
  // - Controle dinâmico de Horizonte/Névoa (CURTO / MÉDIO / LONGO) sem estourar GPU de celular básico

  const STORAGE_KEY = 'play18_mod07_texturas_v1';

  const HORIZON_PRESETS = {
    SHORT: { id: 'SHORT', label: 'Curto (Ultra Leve)', fogNear: 28, fogFar: 85, fogDensity: 0.0155, texSize: 128, maxAniso: 1 },
    MEDIUM: { id: 'MEDIUM', label: 'Médio (Equilibrado)', fogNear: 55, fogFar: 175, fogDensity: 0.0072, texSize: 256, maxAniso: 2 },
    FAR: { id: 'FAR', label: 'Longo (Visão Aberta)', fogNear: 95, fogFar: 320, fogDensity: 0.0036, texSize: 256, maxAniso: 4 }
  };

  const materialState = {
    horizonPreset: 'MEDIUM',
    qualityScale: 1.0,
    customStreetTextures: {}, // Permite injetar recortes redimensionados de fotos/prints do Street View
    cacheCanvases: {},
    cacheThreeMaterials: {}
  };

  // Gerador determinístico rápido (evita piscar e garante repetição limpa de textura)
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function loadMaterialSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.horizonPreset && HORIZON_PRESETS[parsed.horizonPreset]) {
        materialState.horizonPreset = parsed.horizonPreset;
      }
    } catch (_) {}
  }

  function saveMaterialSettings() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        horizonPreset: materialState.horizonPreset
      }));
    } catch (_) {}
  }

  function getTexSize(base = 256) {
    const preset = HORIZON_PRESETS[materialState.horizonPreset] || HORIZON_PRESETS.MEDIUM;
    return preset.id === 'SHORT' ? Math.max(64, Math.floor(base / 2)) : base;
  }

  // Mapa de relevo (BumpMap) genérico para tirar o brilho plástico de qualquer superfície
  function generateBumpCanvas(key, seed = 101, contrast = 48, gridStep = 0) {
    const cacheKey = `bump_${key}_${materialState.horizonPreset}`;
    if (materialState.cacheCanvases[cacheKey]) return materialState.cacheCanvases[cacheKey];

    const size = getTexSize(128);
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const rand = mulberry32(seed);

    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.max(0, Math.min(255, Math.floor(128 + (rand() - 0.5) * contrast * 2)));
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);

    if (gridStep > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      for (let p = 0; p < size; p += gridStep) {
        ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
      }
    }

    materialState.cacheCanvases[cacheKey] = c;
    return c;
  }

  // 1) ASFALTO GASTO DA TRAVESSA WE 58: brita, marcas de pneu escuras, remendos, faixa tracejada e guia amarela
  function generateAsphaltWe58Canvas(withSpeedMark30 = false) {
    const cacheKey = `asphalt_we58_${withSpeedMark30 ? '30' : 'std'}_${materialState.horizonPreset}`;
    if (materialState.cacheCanvases[cacheKey]) return materialState.cacheCanvases[cacheKey];

    const size = getTexSize(256);
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const rand = mulberry32(withSpeedMark30 ? 8821 : 4412);

    // Base cinza-quente de asfalto real sob sol amazônico
    ctx.fillStyle = '#5c5b57';
    ctx.fillRect(0, 0, size, size);

    // Granulação de brita fina e manchas de óleo/umidade
    const dots = size * 38;
    for (let i = 0; i < dots; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const tone = 68 + Math.floor(rand() * 54);
      ctx.fillStyle = `rgba(${tone},${tone - 1},${tone - 3},0.34)`;
      ctx.fillRect(x, y, 2, 2);
    }

    // Trilhas longitudinais escuras de pneus (muito visíveis na Travessa We 58)
    const tracks = [0.34, 0.42, 0.58, 0.66];
    tracks.forEach(tRatio => {
      const tx = size * tRatio;
      const grad = ctx.createLinearGradient(tx - size * 0.04, 0, tx + size * 0.04, 0);
      grad.addColorStop(0, 'rgba(30,30,32,0)');
      grad.addColorStop(0.5, 'rgba(28,28,30,0.32)');
      grad.addColorStop(1, 'rgba(30,30,32,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(tx - size * 0.04, 0, size * 0.08, size);
    });

    // Fissuras irregulares no pavimento
    ctx.strokeStyle = 'rgba(26, 26, 28, 0.42)';
    ctx.lineWidth = 1.2;
    for (let k = 0; k < 10; k++) {
      ctx.beginPath();
      let px = rand() * size;
      let py = rand() * size;
      ctx.moveTo(px, py);
      for (let s = 0; s < 4; s++) {
        px += (rand() - 0.5) * (size * 0.16);
        py += rand() * (size * 0.18);
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Linhas amarelas desbotadas nas bordas junto à sarjeta/vala
    ctx.fillStyle = 'rgba(217, 164, 65, 0.68)';
    ctx.fillRect(size * 0.04, 0, Math.max(2, size * 0.018), size);
    ctx.fillRect(size * 0.94, 0, Math.max(2, size * 0.018), size);

    // Faixa central branca tracejada gasta
    ctx.fillStyle = 'rgba(232, 234, 237, 0.62)';
    const dashH = size * 0.22;
    const gapH = size * 0.28;
    for (let y = size * 0.06; y < size; y += (dashH + gapH)) {
      ctx.fillRect(size * 0.49, y, Math.max(2, size * 0.022), dashH);
    }

    if (withSpeedMark30) {
      ctx.save();
      ctx.fillStyle = 'rgba(235, 238, 242, 0.55)';
      ctx.font = `900 ${Math.floor(size * 0.16)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('30', size * 0.33, size * 0.62);
      ctx.restore();
    }

    materialState.cacheCanvases[cacheKey] = c;
    return c;
  }

  // 2) CALÇADA DE CIMENTO IRREGULAR + VALA DE DRENAGEM / BUEIRO DE RUA
  function generateSidewalkAndGutterCanvas(includeDrainGrate = true) {
    const cacheKey = `sidewalk_gutter_${includeDrainGrate ? 'grate' : 'plain'}_${materialState.horizonPreset}`;
    if (materialState.cacheCanvases[cacheKey]) return materialState.cacheCanvases[cacheKey];

    const size = getTexSize(256);
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const rand = mulberry32(includeDrainGrate ? 773 : 774);

    // Cimento bruto envelhecido
    ctx.fillStyle = '#7e7d78';
    ctx.fillRect(0, 0, size, size);

    // Manchas de limo/umidade tropical e poeira de barro
    for (let i = 0; i < size * 20; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = rand() > 0.72
        ? 'rgba(54, 78, 46, 0.18)'   // Limo esverdeado na beira da vala
        : 'rgba(45, 42, 38, 0.16)';  // Escurecimento de cimento úmido
      ctx.fillRect(x, y, 4, 4);
    }

    // Juntas de placas de calçada e degraus
    ctx.strokeStyle = 'rgba(35, 35, 38, 0.48)';
    ctx.lineWidth = 2;
    for (let y = 0; y < size; y += size / 4) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke();
    }

    // Faixa lateral escura representando a vala / sarjeta aberta de escoamento
    ctx.fillStyle = '#262926';
    ctx.fillRect(0, 0, size * 0.18, size);
    ctx.fillStyle = 'rgba(68, 98, 52, 0.45)'; // Mato nascendo na borda da vala
    for (let y = 0; y < size; y += 6) {
      ctx.fillRect(size * 0.15, y, size * 0.05 * rand(), 4);
    }

    // Grade metálica de bueiro / boca-de-lobo
    if (includeDrainGrate) {
      const gx = size * 0.03;
      const gy = size * 0.35;
      const gw = size * 0.13;
      const gh = size * 0.28;
      ctx.fillStyle = '#141619';
      ctx.fillRect(gx, gy, gw, gh);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      ctx.strokeRect(gx, gy, gw, gh);
      for (let barY = gy + 5; barY < gy + gh - 3; barY += 6) {
        ctx.beginPath();
        ctx.moveTo(gx + 2, barY);
        ctx.lineTo(gx + gw - 2, barY);
        ctx.stroke();
      }
    }

    materialState.cacheCanvases[cacheKey] = c;
    return c;
  }

  // 3) PAREDES & MUROS REAIS (Tijolo aparente de sobrado, Muro descascado Rosa/Azul da casa 1066, Azulejo e Reboco)
  function generateWallTextureCanvas(style = 'WEATHERED_PINK_TEAL') {
    const cacheKey = `wall_${style}_${materialState.horizonPreset}`;
    if (materialState.cacheCanvases[cacheKey]) return materialState.cacheCanvases[cacheKey];

    const size = getTexSize(256);
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const rand = mulberry32(style.length * 991);

    if (style === 'EXPOSED_CLAY_BRICK') {
      // Sobrado de tijolo furado / alvenaria aparente da Travessa We 58
      ctx.fillStyle = '#6e655f'; // Argamassa
      ctx.fillRect(0, 0, size, size);
      const rows = 12;
      const cols = 6;
      const bh = size / rows;
      const bw = size / cols;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (bw * 0.5);
        for (let col = -1; col <= cols; col++) {
          const rTone = 148 + Math.floor((rand() - 0.5) * 32);
          const gTone = 78 + Math.floor((rand() - 0.5) * 22);
          const bTone = 54 + Math.floor((rand() - 0.5) * 18);
          ctx.fillStyle = `rgb(${rTone},${gTone},${bTone})`;
          ctx.fillRect(col * bw + offset + 1.5, r * bh + 1.5, bw - 3, bh - 3);
        }
      }
    } else if (style === 'WEATHERED_PINK_TEAL') {
      // Muro real do nº 1066 (reboco cimento + pintura rosa gasta + mancha curva verde-água + marcas de chuva)
      ctx.fillStyle = '#736f6a';
      ctx.fillRect(0, 0, size, size);

      // Camada de pintura antiga rosada
      ctx.fillStyle = 'rgba(214, 162, 168, 0.78)';
      ctx.fillRect(size * 0.06, size * 0.08, size * 0.84, size * 0.86);

      // Detalhe curvo azul-esverdeado no topo esquerdo igual à foto real
      ctx.fillStyle = 'rgba(78, 146, 152, 0.76)';
      ctx.beginPath();
      ctx.arc(size * 0.38, size * 0.24, size * 0.26, 0, Math.PI * 2);
      ctx.fill();

      // Desgaste de umidade tropical, musgo escuro no rodapé e reboco aparente
      for (let i = 0; i < size * 26; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const isBottom = y > size * 0.72;
        ctx.fillStyle = isBottom
          ? 'rgba(38, 44, 36, 0.36)'
          : (rand() > 0.5 ? 'rgba(92, 88, 82, 0.28)' : 'rgba(235, 228, 220, 0.14)');
        ctx.fillRect(x, y, 4 + rand() * 5, 4 + rand() * 6);
      }
    } else if (style === 'TILED_FACADE') {
      // Fachada revestida de lajota/cerâmica clara com marcos de porta/janela
      ctx.fillStyle = '#b8c2be';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = 'rgba(71, 85, 105, 0.32)';
      ctx.lineWidth = 1;
      const step = Math.max(8, Math.floor(size / 16));
      for (let p = 0; p < size; p += step) {
        ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
      }
      // Rodapé escuro de umidade
      ctx.fillStyle = 'rgba(30, 41, 35, 0.38)';
      ctx.fillRect(0, size * 0.86, size, size * 0.14);
    } else {
      // Reboco ocre/amarelado de casas térreas vizinhas
      ctx.fillStyle = '#bfa57a';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < size * 18; i++) {
        ctx.fillStyle = 'rgba(68, 56, 42, 0.12)';
        ctx.fillRect(rand() * size, rand() * size, 3, 4);
      }
    }

    materialState.cacheCanvases[cacheKey] = c;
    return c;
  }

  // 4) PORTÃO DE GRADE DE FERRO COM CHAPA AZUL E FERRO ENFERRUJADO (Lote 1066 We 58)
  function generateIronGateWe58Canvas() {
    const cacheKey = `gate_we58_${materialState.horizonPreset}`;
    if (materialState.cacheCanvases[cacheKey]) return materialState.cacheCanvases[cacheKey];

    const size = getTexSize(256);
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');

    ctx.clearRect(0, 0, size, size);

    // Chapa metálica inferior escura + faixa azul-petróleo característica do portão real
    ctx.fillStyle = '#2d3134';
    ctx.fillRect(size * 0.50, size * 0.68, size * 0.46, size * 0.28);

    ctx.fillStyle = '#1f7a9c';
    ctx.fillRect(size * 0.05, size * 0.54, size * 0.42, size * 0.12);
    ctx.fillRect(size * 0.50, size * 0.56, size * 0.46, size * 0.11);

    // Barras verticais, horizontais e ornamentos losangulares/solares de serralheria
    ctx.strokeStyle = '#3b2f28';
    ctx.lineWidth = Math.max(2, size * 0.014);
    ctx.strokeRect(size * 0.04, size * 0.06, size * 0.92, size * 0.90);

    for (let x = size * 0.06; x <= size * 0.96; x += size * 0.09) {
      ctx.beginPath();
      ctx.moveTo(x, size * 0.06);
      ctx.lineTo(x, size * 0.96);
      ctx.stroke();
    }
    [0.24, 0.54, 0.68].forEach(ry => {
      ctx.beginPath();
      ctx.moveTo(size * 0.04, size * ry);
      ctx.lineTo(size * 0.96, size * ry);
      ctx.stroke();
    });

    materialState.cacheCanvases[cacheKey] = c;
    return c;
  }

  // 5) TECIDO MILITAR RIPSTOP, PNEU TRATORADO & PELAGEM ANIMAL (Sem aspecto de "pano vagabundo")
  function generateRipstopCamoCanvas(variant = 'JUNGLE_MULTICAM') {
    const cacheKey = `ripstop_${variant}_${materialState.horizonPreset}`;
    if (materialState.cacheCanvases[cacheKey]) return materialState.cacheCanvases[cacheKey];

    const size = getTexSize(128);
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const rand = mulberry32(variant.length * 313);

    const palettes = {
      JUNGLE_MULTICAM: ['#3d4d30', '#2b3822', '#5c533b', '#1e2618'],
      DESERT_RECON: ['#a69070', '#877255', '#6b5840', '#bfa989'],
      SWAT_BLACK: ['#1f242b', '#14181d', '#2b323b', '#0f1317']
    };
    const pal = palettes[variant] || palettes.JUNGLE_MULTICAM;

    ctx.fillStyle = pal[0];
    ctx.fillRect(0, 0, size, size);

    // Manchas orgânicas de camuflagem
    for (let i = 0; i < 36; i++) {
      ctx.fillStyle = pal[1 + (i % (pal.length - 1))];
      ctx.beginPath();
      ctx.ellipse(
        rand() * size,
        rand() * size,
        size * (0.06 + rand() * 0.14),
        size * (0.04 + rand() * 0.10),
        rand() * Math.PI,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    // Trama micro-quadriculada Ripstop + costuras duplas de reforço
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
    ctx.lineWidth = 1;
    for (let p = 0; p < size; p += 6) {
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
    }

    materialState.cacheCanvases[cacheKey] = c;
    return c;
  }

  function generateTireTreadCanvas() {
    const cacheKey = `tire_tread_${materialState.horizonPreset}`;
    if (materialState.cacheCanvases[cacheKey]) return materialState.cacheCanvases[cacheKey];

    const size = getTexSize(128);
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#181a1d';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#262a30';
    for (let y = 0; y < size; y += 12) {
      ctx.fillRect(8, y, size * 0.36, 7);
      ctx.fillRect(size * 0.56, y + 5, size * 0.36, 7);
    }

    materialState.cacheCanvases[cacheKey] = c;
    return c;
  }

  // 6) REDIMENSIONADOR DE FOTOS REAIS / PRINTS DO STREET VIEW PARA TEXTURA LEVE DE JOGO
  // Permite que o player suba um print do Street View / foto de prédio e o jogo comprima em potência de 2 sem travar RAM
  function ingestStreetViewPhotoAsTexture(slotKey, imgElementOrCanvas) {
    if (!slotKey || !imgElementOrCanvas) return null;
    const targetSize = getTexSize(256);
    const c = document.createElement('canvas');
    c.width = targetSize;
    c.height = targetSize;
    const ctx = c.getContext('2d');
    if (!ctx) return null;

    const sw = imgElementOrCanvas.naturalWidth || imgElementOrCanvas.videoWidth || imgElementOrCanvas.width || targetSize;
    const sh = imgElementOrCanvas.naturalHeight || imgElementOrCanvas.videoHeight || imgElementOrCanvas.height || targetSize;

    // Corta faixas de UI superior/inferior típicas de print de celular do Google Street View
    const cropY = sh > sw * 1.3 ? sh * 0.14 : 0;
    const cropH = sh > sw * 1.3 ? sh * 0.66 : sh;

    ctx.drawImage(imgElementOrCanvas, 0, cropY, sw, cropH, 0, 0, targetSize, targetSize);
    materialState.customStreetTextures[slotKey] = c;

    window.Play18Bus?.emit('materials:custom_photo_ready', { slotKey, width: targetSize, height: targetSize });
    window.Play18Bus?.emit('ui:toast', { message: `Foto/Street View adaptada p/ textura leve (${slotKey})` });
    return c;
  }

  // Fábrica de materiais Three.js prontos com Repeat, BumpMap e Roughness calibrado
  function getThreeMaterial(THREE, surfaceType, options = {}) {
    if (!THREE) return null;
    const repeatX = options.repeatX || 1;
    const repeatY = options.repeatY || 1;
    const cacheId = `${surfaceType}_${repeatX}x${repeatY}_${materialState.horizonPreset}`;
    if (!options.customSlot && materialState.cacheThreeMaterials[cacheId]) {
      return materialState.cacheThreeMaterials[cacheId];
    }

    let sourceCanvas = null;
    let bumpCanvas = null;
    let roughness = 0.85;
    let metalness = 0.06;
    let transparent = false;

    if (options.customSlot && materialState.customStreetTextures[options.customSlot]) {
      sourceCanvas = materialState.customStreetTextures[options.customSlot];
      bumpCanvas = generateBumpCanvas('concrete', 303, 34, 0);
    } else {
      switch (surfaceType) {
        case 'ASPHALT_WE58':
          sourceCanvas = generateAsphaltWe58Canvas(false);
          bumpCanvas = generateBumpCanvas('asphalt', 111, 56, 0);
          roughness = 0.88;
          break;
        case 'ASPHALT_WE58_30':
          sourceCanvas = generateAsphaltWe58Canvas(true);
          bumpCanvas = generateBumpCanvas('asphalt', 111, 56, 0);
          roughness = 0.88;
          break;
        case 'SIDEWALK_GUTTER':
          sourceCanvas = generateSidewalkAndGutterCanvas(true);
          bumpCanvas = generateBumpCanvas('sidewalk', 222, 46, 32);
          roughness = 0.90;
          break;
        case 'WALL_BRICK':
          sourceCanvas = generateWallTextureCanvas('EXPOSED_CLAY_BRICK');
          bumpCanvas = generateBumpCanvas('brick', 333, 52, 16);
          roughness = 0.86;
          break;
        case 'WALL_HOUSE_1066':
          sourceCanvas = generateWallTextureCanvas('WEATHERED_PINK_TEAL');
          bumpCanvas = generateBumpCanvas('plaster', 444, 44, 0);
          roughness = 0.89;
          break;
        case 'WALL_TILED':
          sourceCanvas = generateWallTextureCanvas('TILED_FACADE');
          roughness = 0.52;
          metalness = 0.14;
          break;
        case 'GATE_IRON_1066':
          sourceCanvas = generateIronGateWe58Canvas();
          roughness = 0.62;
          metalness = 0.55;
          transparent = true;
          break;
        case 'RIPSTOP_CAMO':
          sourceCanvas = generateRipstopCamoCanvas(options.variant || 'JUNGLE_MULTICAM');
          bumpCanvas = generateBumpCanvas('ripstop', 555, 32, 6);
          roughness = 0.84;
          break;
        case 'TIRE_RUBBER':
          sourceCanvas = generateTireTreadCanvas();
          bumpCanvas = sourceCanvas;
          roughness = 0.93;
          break;
        default:
          sourceCanvas = generateWallTextureCanvas('OCHRE');
          bumpCanvas = generateBumpCanvas('default', 666, 36, 0);
      }
    }

    const mapTex = new THREE.CanvasTexture(sourceCanvas);
    mapTex.wrapS = THREE.RepeatWrapping;
    mapTex.wrapT = THREE.RepeatWrapping;
    mapTex.repeat.set(repeatX, repeatY);

    let bumpTex = null;
    if (bumpCanvas) {
      bumpTex = new THREE.CanvasTexture(bumpCanvas);
      bumpTex.wrapS = THREE.RepeatWrapping;
      bumpTex.wrapT = THREE.RepeatWrapping;
      bumpTex.repeat.set(repeatX, repeatY);
    }

    const mat = new THREE.MeshStandardMaterial({
      map: mapTex,
      bumpMap: bumpTex,
      bumpScale: options.bumpScale ?? 0.12,
      roughness,
      metalness,
      transparent,
      alphaTest: transparent ? 0.15 : 0,
      side: transparent ? THREE.DoubleSide : THREE.FrontSide
    });

    if (!options.customSlot) {
      materialState.cacheThreeMaterials[cacheId] = mat;
    }
    return mat;
  }

  // Aplica o preset de Horizonte na cena 3D (encurta ou alonga visibilidade sem exigir hardware caro)
  function applyHorizonToThreeScene(THREE, scene, camera, presetId = null) {
    if (presetId && HORIZON_PRESETS[presetId]) {
      materialState.horizonPreset = presetId;
      saveMaterialSettings();
    }
    const preset = HORIZON_PRESETS[materialState.horizonPreset] || HORIZON_PRESETS.MEDIUM;
    if (scene && THREE) {
      scene.fog = new THREE.FogExp2(0x9ec5e8, preset.fogDensity);
    }
    if (camera) {
      // Se não estiver em foco cirúrgico de Sniper, respeita o horizonte leve escolhido
      const sniperActive = window.Play18Bus?.state?.arsenal?.isAimingDownSights &&
        window.Play18Bus?.state?.arsenal?.equipped?.category === 'SNIPER';
      if (!sniperActive) {
        camera.far = preset.fogFar * 1.35;
        camera.updateProjectionMatrix();
      }
    }
    emitMaterialState();
    return preset;
  }

  function emitMaterialState() {
    if (!window.Play18Bus) return;
    const preset = HORIZON_PRESETS[materialState.horizonPreset] || HORIZON_PRESETS.MEDIUM;
    const snapshot = {
      horizonPreset: materialState.horizonPreset,
      horizonConfig: { ...preset },
      customPhotoSlots: Object.keys(materialState.customStreetTextures)
    };
    window.Play18Bus.state.materials = snapshot;
    window.Play18Bus.emit('materials:updated', snapshot);
  }

  loadMaterialSettings();
  emitMaterialState();

  if (window.Play18Bus) {
    window.Play18Bus.on('horizon:change', ({ preset }) => {
      if (HORIZON_PRESETS[preset]) {
        materialState.horizonPreset = preset;
        materialState.cacheCanvases = {};
        materialState.cacheThreeMaterials = {};
        saveMaterialSettings();
        emitMaterialState();
      }
    });

    window.Play18Bus.on('materials:ingest_streetview', ({ slotKey, source }) => {
      ingestStreetViewPhotoAsTexture(slotKey, source);
    });

    window.Play18Bus.registerModule(
      '07_texturas_materiais',
      '07 • 07_texturas_materiais.js (Texturas Reais We 58, Ripstop & Street View)'
    );
  }

  window.Play18Materials = {
    HORIZON_PRESETS,
    generateAsphaltWe58Canvas,
    generateSidewalkAndGutterCanvas,
    generateWallTextureCanvas,
    generateIronGateWe58Canvas,
    generateRipstopCamoCanvas,
    generateTireTreadCanvas,
    ingestStreetViewPhotoAsTexture,
    getThreeMaterial,
    applyHorizonToThreeScene,
    getState: () => ({
      horizonPreset: materialState.horizonPreset,
      customPhotoSlots: Object.keys(materialState.customStreetTextures)
    })
  };
})();
