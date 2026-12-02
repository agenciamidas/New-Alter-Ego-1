(() => {
  // Módulo 05: Escaneamento Corporal/Facial, Proporções Reais (Altura/Peso), Braço Fantasma & Esqueleto Articulado 3D
  // Unifica a fábrica de personagens (Player, Aliados, Bots Inimigos, Reféns e Animais) sem visual "LEGO" ou "balão inflado".

  const STORAGE_KEY = 'play18_mod05_esqueleto_v1';

  const skeletonState = {
    metrics: {
      heightCm: 175,
      weightKg: 76,
      gender: 'MASCULINO', // 'MASCULINO' | 'FEMININO'
      skinHex: '#c68642'
    },
    proportions: {
      heightScale: 1.0,
      shoulderScale: 1.0,
      torsoDepthScale: 1.0,
      limbThickness: 1.0,
      legLengthScale: 1.0
    },
    mobility: {
      seatedOrParaplegic: false,
      tetraplegicAssist: false,
      phantomLeftArm: false,
      phantomRightArm: false,
      autoDetectedLimitation: null // 'LEFT_ARM' | 'RIGHT_ARM' | 'LOWER_BODY' | 'TETRA'
    },
    scanData: {
      hasFrontFace: false,
      hasBackHead: false,
      frontFaceDataUrl: null,
      backHeadDataUrl: null,
      lastScanMode: 'PROCEDURAL_DEFAULT' // 'LIVE_CAM' | 'PHOTO_UPLOAD' | 'PROCEDURAL_DEFAULT'
    },
    liveTracking: {
      mouthOpenRatio: 0,
      isSpeaking: false,
      headYaw: 0,
      headPitch: 0,
      leftArmMotionAcc: 0,
      rightArmMotionAcc: 0,
      lowerBodyVisibleFrames: 0,
      sampleFrames: 0,
      landmarks2D: null
    }
  };

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  // Calcula proporções reais do esqueleto a partir de altura (ex: 1.60m a 1.95m+) e peso
  function recomputeProportions() {
    const h = clamp(Number(skeletonState.metrics.heightCm) || 175, 135, 215);
    const w = clamp(Number(skeletonState.metrics.weightKg) || 76, 38, 165);
    const heightM = h / 100;
    const bmi = w / (heightM * heightM); // IMC usado apenas p/ volume muscular/estrutura óssea

    const heightScale = +(h / 175).toFixed(3);
    const massFactor = clamp((bmi - 22) / 18, -0.22, 0.38);
    const femOffset = skeletonState.metrics.gender === 'FEMININO' ? -0.07 : 0;

    skeletonState.proportions = {
      heightScale,
      shoulderScale: +(clamp(1.0 + massFactor * 0.45 + femOffset, 0.82, 1.28)).toFixed(3),
      torsoDepthScale: +(clamp(1.0 + massFactor * 0.65, 0.80, 1.36)).toFixed(3),
      limbThickness: +(clamp(1.0 + massFactor * 0.52, 0.82, 1.32)).toFixed(3),
      legLengthScale: +(clamp(heightScale * 1.01, 0.78, 1.24)).toFixed(3)
    };
  }

  function saveSkeletonState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        metrics: skeletonState.metrics,
        mobility: skeletonState.mobility,
        scanData: {
          hasFrontFace: skeletonState.scanData.hasFrontFace,
          hasBackHead: skeletonState.scanData.hasBackHead,
          frontFaceDataUrl: skeletonState.scanData.frontFaceDataUrl,
          backHeadDataUrl: skeletonState.scanData.backHeadDataUrl,
          lastScanMode: skeletonState.scanData.lastScanMode
        }
      }));
    } catch (_) {}
  }

  function loadSkeletonState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.metrics) skeletonState.metrics = { ...skeletonState.metrics, ...parsed.metrics };
      if (parsed.mobility) skeletonState.mobility = { ...skeletonState.mobility, ...parsed.mobility };
      if (parsed.scanData) skeletonState.scanData = { ...skeletonState.scanData, ...parsed.scanData };
    } catch (_) {}
    recomputeProportions();
  }

  // Atualiza medidas por formulário ou por fala ("minha altura é 1,67 e peso 74 quilos")
  function setPhysicalMetrics(partial = {}) {
    if (typeof partial.heightCm === 'number' && !Number.isNaN(partial.heightCm)) {
      skeletonState.metrics.heightCm = clamp(partial.heightCm, 135, 215);
    }
    if (typeof partial.weightKg === 'number' && !Number.isNaN(partial.weightKg)) {
      skeletonState.metrics.weightKg = clamp(partial.weightKg, 38, 165);
    }
    if (partial.gender === 'MASCULINO' || partial.gender === 'FEMININO') {
      skeletonState.metrics.gender = partial.gender;
    }
    if (typeof partial.skinHex === 'string' && partial.skinHex.startsWith('#')) {
      skeletonState.metrics.skinHex = partial.skinHex;
    }

    recomputeProportions();
    saveSkeletonState();
    emitSkeletonUpdate();
    window.Play18Bus?.emit('ui:toast', {
      message: `Esqueleto ajustado: ${(skeletonState.metrics.heightCm / 100).toFixed(2)}m • ${skeletonState.metrics.weightKg}kg`
    });
  }

  function parseMetricsFromSpeech(text) {
    const raw = String(text || '').toLowerCase().replace(',', '.');
    let updated = false;

    // Detecta altura ex: "1.67", "1.90", "167 cm"
    const mHeightMeters = raw.match(/(1\.[3-9]\d|2\.0\d)\s*(m|metros?)?/);
    const mHeightCm = raw.match(/(1[4-9]\d|20\d)\s*(cm|centimetros?)/);
    if (mHeightMeters) {
      skeletonState.metrics.heightCm = Math.round(parseFloat(mHeightMeters[1]) * 100);
      updated = true;
    } else if (mHeightCm) {
      skeletonState.metrics.heightCm = parseInt(mHeightCm[1], 10);
      updated = true;
    }

    // Detecta peso ex: "pesando 78", "82 quilos", "75kg"
    const mWeight = raw.match(/(?:pesando|peso|tenho)?\s*([4-9]\d|1[0-5]\d)\s*(kg|quilos?|kilos?)/);
    if (mWeight) {
      skeletonState.metrics.weightKg = parseInt(mWeight[1], 10);
      updated = true;
    }

    // Detecta declaração direta de mobilidade / braço fantasma
    if (raw.includes('braco esquerdo') || raw.includes('braço esquerdo')) {
      setMobilityAssist({ phantomLeftArm: true, autoDetectedLimitation: 'LEFT_ARM' });
    }
    if (raw.includes('braco direito') || raw.includes('braço direito')) {
      setMobilityAssist({ phantomRightArm: true, autoDetectedLimitation: 'RIGHT_ARM' });
    }
    if (raw.includes('parapleg') || raw.includes('cadeirante') || raw.includes('sentado')) {
      setMobilityAssist({ seatedOrParaplegic: true, autoDetectedLimitation: 'LOWER_BODY' });
    }
    if (raw.includes('tetrapleg')) {
      setMobilityAssist({
        seatedOrParaplegic: true,
        tetraplegicAssist: true,
        phantomLeftArm: true,
        phantomRightArm: true,
        autoDetectedLimitation: 'TETRA'
      });
    }

    if (updated) {
      recomputeProportions();
      saveSkeletonState();
      emitSkeletonUpdate();
      window.Play18Bus?.emit('ui:toast', {
        message: `Proporção IA: ${(skeletonState.metrics.heightCm / 100).toFixed(2)}m | ${skeletonState.metrics.weightKg}kg`
      });
    }
  }

  function setMobilityAssist(flags = {}) {
    skeletonState.mobility = { ...skeletonState.mobility, ...flags };
    saveSkeletonState();
    emitSkeletonUpdate();

    const msgs = [];
    if (skeletonState.mobility.phantomLeftArm) msgs.push('Braço Fantasma Esquerdo ativo');
    if (skeletonState.mobility.phantomRightArm) msgs.push('Braço Fantasma Direito ativo');
    if (skeletonState.mobility.seatedOrParaplegic) msgs.push('Locomoção/Agachamento assistido ativo');
    if (msgs.length) {
      window.Play18Bus?.emit('ui:toast', { message: msgs.join(' • ') });
    }
  }

  // Extrai tom de pele real ignorando fundo bagunçado (foca na zona central do rosto/pescoço com filtro cromático)
  function extractSkinToneAndCrop(imgOrVideo, side = 'FRONT') {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (!ctx) return null;

    const sw = imgOrVideo.videoWidth || imgOrVideo.naturalWidth || imgOrVideo.width || 128;
    const sh = imgOrVideo.videoHeight || imgOrVideo.naturalHeight || imgOrVideo.height || 128;
    const cropSize = Math.min(sw, sh) * 0.58;
    const sx = (sw - cropSize) / 2;
    const sy = Math.max(0, (sh - cropSize) * 0.28);

    // Recorte oval orgânico (evita parecer adesivo quadrado colado)
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(64, 64, 54, 60, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(imgOrVideo, sx, sy, cropSize, cropSize, 0, 0, 128, 128);
    ctx.restore();

    if (side === 'FRONT') {
      const sample = ctx.getImageData(40, 36, 48, 52).data;
      let rSum = 0, gSum = 0, bSum = 0, count = 0;
      for (let i = 0; i < sample.length; i += 4) {
        const r = sample[i], g = sample[i + 1], b = sample[i + 2], a = sample[i + 3];
        if (a < 180) continue;
        // Filtra pixels de pele humana (evita parede branca, sombra preta ou fundo colorido)
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum > 35 && lum < 238 && r >= g * 0.92 && g >= b * 0.78) {
          rSum += r; gSum += g; bSum += b; count++;
        }
      }
      if (count > 24) {
        const rAvg = Math.round(rSum / count);
        const gAvg = Math.round(gSum / count);
        const bAvg = Math.round(bSum / count);
        skeletonState.metrics.skinHex = '#' + [rAvg, gAvg, bAvg]
          .map(x => clamp(x, 0, 255).toString(16).padStart(2, '0'))
          .join('');
      }
      skeletonState.scanData.frontFaceDataUrl = c.toDataURL('image/png');
      skeletonState.scanData.hasFrontFace = true;
    } else {
      skeletonState.scanData.backHeadDataUrl = c.toDataURL('image/png');
      skeletonState.scanData.hasBackHead = true;
    }

    skeletonState.scanData.lastScanMode = imgOrVideo.tagName === 'VIDEO' ? 'LIVE_CAM' : 'PHOTO_UPLOAD';
    saveSkeletonState();
    emitSkeletonUpdate();
    return c.toDataURL('image/png');
  }

  // Recebe landmarks da câmera (ombros, cotovelos, antebraços, mãos, cada dedo, tronco e quadril)
  // Detecta automaticamente se um braço não se move (ativando Braço Fantasma) ou se a pessoa está sentada
  function feedBodyAndHandTracking(trackingPayload = {}) {
    const lt = skeletonState.liveTracking;
    if (typeof trackingPayload.mouthOpenRatio === 'number') {
      lt.mouthOpenRatio = clamp(trackingPayload.mouthOpenRatio, 0, 1);
      lt.isSpeaking = lt.mouthOpenRatio > 0.18;
    }
    if (typeof trackingPayload.headYaw === 'number') lt.headYaw = trackingPayload.headYaw;
    if (typeof trackingPayload.headPitch === 'number') lt.headPitch = trackingPayload.headPitch;

    if (trackingPayload.landmarks2D) {
      const prev = lt.landmarks2D;
      const cur = trackingPayload.landmarks2D;
      lt.landmarks2D = cur;
      lt.sampleFrames++;

      if (prev && cur.leftWrist && prev.leftWrist) {
        lt.leftArmMotionAcc += Math.hypot(cur.leftWrist.x - prev.leftWrist.x, cur.leftWrist.y - prev.leftWrist.y);
      }
      if (prev && cur.rightWrist && prev.rightWrist) {
        lt.rightArmMotionAcc += Math.hypot(cur.rightWrist.x - prev.rightWrist.x, cur.rightWrist.y - prev.rightWrist.y);
      }
      if (cur.leftKnee || cur.rightKnee) {
        lt.lowerBodyVisibleFrames++;
      }

      // Após janela curta de leitura na câmera, avalia assimetria motora sem exigir ficar em pé
      if (lt.sampleFrames === 90) {
        if (lt.lowerBodyVisibleFrames < 10 && !skeletonState.mobility.seatedOrParaplegic) {
          skeletonState.mobility.seatedOrParaplegic = true;
          skeletonState.mobility.autoDetectedLimitation = 'LOWER_BODY';
        }
        if (lt.rightArmMotionAcc > 0.45 && lt.leftArmMotionAcc < 0.05 && !skeletonState.mobility.phantomLeftArm) {
          skeletonState.mobility.phantomLeftArm = true;
          skeletonState.mobility.autoDetectedLimitation = 'LEFT_ARM';
          window.Play18Bus?.emit('ui:toast', {
            message: 'IA detectou baixa mobilidade no braço esquerdo: Braço Fantasma ativado!'
          });
        } else if (lt.leftArmMotionAcc > 0.45 && lt.rightArmMotionAcc < 0.05 && !skeletonState.mobility.phantomRightArm) {
          skeletonState.mobility.phantomRightArm = true;
          skeletonState.mobility.autoDetectedLimitation = 'RIGHT_ARM';
          window.Play18Bus?.emit('ui:toast', {
            message: 'IA detectou baixa mobilidade no braço direito: Braço Fantasma ativado!'
          });
        }
        emitSkeletonUpdate();
      }
    }

    renderCamSkeletonLines();
  }

  // Desenha as linhas anatômicas de proporção no #cam-skeleton (ombro, braço, antebraço, mãos/dedos, tronco e braço fantasma)
  function renderCamSkeletonLines() {
    const canvas = document.getElementById('cam-skeleton');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width = canvas.clientWidth || 156;
    const h = canvas.height = canvas.clientHeight || 117;
    ctx.clearRect(0, 0, w, h);

    const lm = skeletonState.liveTracking.landmarks2D;
    const cx = w * 0.5;
    const shoulderHalf = 22 * skeletonState.proportions.shoulderScale;

    // Pontos default proporcionais caso a câmera ainda esteja em standby ou só com foto
    const pts = lm || {
      head: { x: cx, y: h * 0.24 },
      neck: { x: cx, y: h * 0.35 },
      leftShoulder: { x: cx - shoulderHalf, y: h * 0.38 },
      rightShoulder: { x: cx + shoulderHalf, y: h * 0.38 },
      leftElbow: { x: cx - shoulderHalf - 8, y: h * 0.56 },
      rightElbow: { x: cx + shoulderHalf + 8, y: h * 0.56 },
      leftWrist: { x: cx - shoulderHalf - 10, y: h * 0.73 },
      rightWrist: { x: cx + shoulderHalf + 10, y: h * 0.73 },
      hipCenter: { x: cx, y: h * 0.68 }
    };

    function line(a, b, color, dashed = false) {
      if (!a || !b) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      if (dashed) ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.restore();
    }

    // Tronco, trapézio e cabeça
    line(pts.head, pts.neck, '#22d3ee');
    line(pts.leftShoulder, pts.rightShoulder, '#10b981');
    line(pts.neck, pts.hipCenter, '#10b981');

    // Braço Esquerdo (normal ou Braço Fantasma tracejado em âmbar/ciano)
    const leftPhantom = skeletonState.mobility.phantomLeftArm;
    line(pts.leftShoulder, pts.leftElbow, leftPhantom ? '#f59e0b' : '#22d3ee', leftPhantom);
    line(pts.leftElbow, pts.leftWrist, leftPhantom ? '#f59e0b' : '#22d3ee', leftPhantom);

    // Braço Direito (normal ou Braço Fantasma)
    const rightPhantom = skeletonState.mobility.phantomRightArm;
    line(pts.rightShoulder, pts.rightElbow, rightPhantom ? '#f59e0b' : '#22d3ee', rightPhantom);
    line(pts.rightElbow, pts.rightWrist, rightPhantom ? '#f59e0b' : '#22d3ee', rightPhantom);

    // Raios dos 5 dedos em cada mão (mapeamento de mão e dedos)
    [
      { wrist: pts.leftWrist, dir: -1, color: leftPhantom ? '#f59e0b' : '#a7f3d0' },
      { wrist: pts.rightWrist, dir: 1, color: rightPhantom ? '#f59e0b' : '#a7f3d0' }
    ].forEach(({ wrist, dir, color }) => {
      if (!wrist) return;
      for (let f = -2; f <= 2; f++) {
        const fx = wrist.x + dir * 4 + f * 2.4;
        const fy = wrist.y + 8 - Math.abs(f) * 1.1;
        line(wrist, { x: fx, y: fy }, color, false);
      }
    });
  }

  // ============================================================================
  // FÁBRICA UNIFICADA DE PERSONAGENS ARTICULADOS 3D (ANTI-LEGO / ANTI-BALÃO)
  // Serve para: Player, Outros Players na Sala, Pelotão IA, Inimigos, Reféns e Animais
  // ============================================================================
  function buildArticulatedCharacter3D(THREE, options = {}) {
    const role = options.role || 'PLAYER'; // 'PLAYER' | 'ALLY' | 'ENEMY' | 'HOSTAGE' | 'DOG' | 'CAT'
    if (role === 'DOG' || role === 'CAT') {
      return buildArticulatedQuadruped3D(THREE, role, options);
    }

    const props = options.proportions || skeletonState.proportions;
    const skinColor = options.skinHex || skeletonState.metrics.skinHex || '#c68642';
    const uniformPalette = getUniformPalette(role, options.uniformId);

    const root = new THREE.Group();
    root.name = `char_${role}`;

    const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.68, metalness: 0.04 });
    const jacketMat = new THREE.MeshStandardMaterial({
      color: uniformPalette.jacket,
      roughness: 0.84,
      metalness: 0.06,
      bumpMap: options.fabricBumpMap || null,
      bumpScale: 0.08
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: uniformPalette.pants,
      roughness: 0.88,
      metalness: 0.05,
      bumpMap: options.fabricBumpMap || null,
      bumpScale: 0.11
    });
    const vestMat = new THREE.MeshStandardMaterial({ color: uniformPalette.vest, roughness: 0.78, metalness: 0.18 });
    const bootMat = new THREE.MeshStandardMaterial({ color: uniformPalette.boots, roughness: 0.76, metalness: 0.14 });

    // Pivô de Quadril / Pelvis (base da cadeia cinemática)
    const pelvisPivot = new THREE.Group();
    pelvisPivot.position.y = 0.96 * props.legLengthScale;
    root.add(pelvisPivot);

    const pelvisMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17 * props.shoulderScale, 0.155 * props.limbThickness, 0.18, 10),
      pantsMat
    );
    pelvisPivot.add(pelvisMesh);

    // Cinto tático + Coldre lateral na coxa/cintura
    if (role !== 'HOSTAGE') {
      const belt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.178 * props.shoulderScale, 0.176 * props.shoulderScale, 0.06, 10),
        bootMat
      );
      belt.position.y = 0.06;
      pelvisPivot.add(belt);
    }

    // Tronco articulado (Coluna / Torso + Trapézio + Colete modular)
    const spinePivot = new THREE.Group();
    spinePivot.position.y = 0.09;
    pelvisPivot.add(spinePivot);

    const torsoMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(
        0.215 * props.shoulderScale,
        0.168 * props.shoulderScale,
        0.52 * props.heightScale,
        12
      ),
      jacketMat
    );
    torsoMesh.scale.z = 0.68 * props.torsoDepthScale;
    torsoMesh.position.y = 0.26 * props.heightScale;
    spinePivot.add(torsoMesh);

    // Trapézio anatômico ligando ombros ao pescoço
    const trapezius = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.19 * props.shoulderScale, 0.10, 10),
      jacketMat
    );
    trapezius.scale.z = 0.65;
    trapezius.position.y = 0.54 * props.heightScale;
    spinePivot.add(trapezius);

    if (role !== 'HOSTAGE') {
      const tacticalVest = new THREE.Mesh(
        new THREE.BoxGeometry(0.36 * props.shoulderScale, 0.34 * props.heightScale, 0.24 * props.torsoDepthScale),
        vestMat
      );
      tacticalVest.position.y = 0.28 * props.heightScale;
      spinePivot.add(tacticalVest);
    }

    // Pescoço + Cabeça + Mandíbula articulada (mexe ao falar!)
    const neckPivot = new THREE.Group();
    neckPivot.position.y = 0.56 * props.heightScale;
    spinePivot.add(neckPivot);

    const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.072, 0.11, 10), skinMat);
    neckMesh.position.y = 0.04;
    neckPivot.add(neckMesh);

    const headPivot = new THREE.Group();
    headPivot.position.y = 0.09;
    neckPivot.add(headPivot);

    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.118, 14, 12), skinMat);
    cranium.scale.set(0.92, 1.08, 0.98);
    cranium.position.y = 0.10;
    headPivot.add(cranium);

    const jawPivot = new THREE.Group();
    jawPivot.position.set(0, 0.05, 0.02);
    const jawMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.065, 0.12), skinMat);
    jawMesh.position.set(0, -0.02, 0.02);
    jawPivot.add(jawMesh);
    headPivot.add(jawPivot);

    // Aplica foto escaneada do rosto (frente) e nuca (costas) sobre a cabeça articulada sem ficar quadrado
    if (options.frontFaceTexture) {
      const facePlane = new THREE.Mesh(
        new THREE.PlaneGeometry(0.18, 0.20),
        new THREE.MeshBasicMaterial({ map: options.frontFaceTexture, transparent: true })
      );
      facePlane.position.set(0, 0.095, 0.116);
      headPivot.add(facePlane);
    }
    if (options.backHeadTexture) {
      const backPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(0.18, 0.20),
        new THREE.MeshBasicMaterial({ map: options.backHeadTexture, transparent: true })
      );
      backPlane.rotation.y = Math.PI;
      backPlane.position.set(0, 0.095, -0.116);
      headPivot.add(backPlane);
    }

    // Construtor de Braço Completo: Deltoide/Ombro -> Braço -> Cotovelo -> Antebraço -> Punho -> Mão + 5 Dedos Articulados
    function buildArmChain(sideSign) {
      const shoulderPivot = new THREE.Group();
      shoulderPivot.position.set(sideSign * 0.245 * props.shoulderScale, 0.48 * props.heightScale, 0);

      const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.078 * props.limbThickness, 10, 8), jacketMat);
      shoulderPivot.add(deltoid);

      const upperArm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.066 * props.limbThickness, 0.056 * props.limbThickness, 0.27 * props.heightScale, 10),
        jacketMat
      );
      upperArm.position.y = -0.14 * props.heightScale;
      shoulderPivot.add(upperArm);

      const elbowPivot = new THREE.Group();
      elbowPivot.position.y = -0.28 * props.heightScale;
      shoulderPivot.add(elbowPivot);

      const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.054 * props.limbThickness, 8, 8), jacketMat);
      elbowPivot.add(elbowJoint);

      const forearm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.054 * props.limbThickness, 0.042 * props.limbThickness, 0.25 * props.heightScale, 10),
        skinMat
      );
      forearm.position.y = -0.13 * props.heightScale;
      elbowPivot.add(forearm);

      const wristPivot = new THREE.Group();
      wristPivot.position.y = -0.26 * props.heightScale;
      elbowPivot.add(wristPivot);

      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.075, 0.065), skinMat);
      palm.position.y = -0.035;
      wristPivot.add(palm);

      // 5 Dedos articulados (polegar + 4 dedos para gatilho e recarga de pente)
      const fingersGroup = new THREE.Group();
      fingersGroup.position.y = -0.072;
      for (let f = 0; f < 5; f++) {
        const fingerPivot = new THREE.Group();
        const zOff = (f - 2) * 0.013;
        fingerPivot.position.set(f === 0 ? sideSign * 0.022 : 0, f === 0 ? 0.025 : 0, zOff);
        const phalanx = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.006, 0.042, 6), skinMat);
        phalanx.position.y = -0.021;
        fingerPivot.add(phalanx);
        fingersGroup.add(fingerPivot);
      }
      wristPivot.add(fingersGroup);

      spinePivot.add(shoulderPivot);
      return { shoulderPivot, elbowPivot, wristPivot, fingersGroup };
    }

    const leftArm = buildArmChain(-1);
    const rightArm = buildArmChain(1);

    // Construtor de Perna Tática (Anti-Balão): Coxa afunilada + Joelheira + Canela Cargo c/ Bolso + Tornozelo + Coturno Esculpido
    function buildLegChain(sideSign) {
      const hipPivot = new THREE.Group();
      hipPivot.position.set(sideSign * 0.105 * props.shoulderScale, -0.04, 0);

      const thigh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.088 * props.limbThickness, 0.070 * props.limbThickness, 0.42 * props.legLengthScale, 10),
        pantsMat
      );
      thigh.position.y = -0.21 * props.legLengthScale;
      hipPivot.add(thigh);

      // Bolso cargo lateral na coxa (dá leitura imediata de calça militar real)
      if (role !== 'HOSTAGE') {
        const cargoPocket = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.14, 0.11), pantsMat);
        cargoPocket.position.set(sideSign * 0.078 * props.limbThickness, -0.20 * props.legLengthScale, 0);
        hipPivot.add(cargoPocket);
      }

      const kneePivot = new THREE.Group();
      kneePivot.position.y = -0.43 * props.legLengthScale;
      hipPivot.add(kneePivot);

      const kneePad = new THREE.Mesh(
        new THREE.BoxGeometry(0.11 * props.limbThickness, 0.09, 0.12),
        role === 'HOSTAGE' ? pantsMat : vestMat
      );
      kneePad.position.z = 0.02;
      kneePivot.add(kneePad);

      const shin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.068 * props.limbThickness, 0.054 * props.limbThickness, 0.38 * props.legLengthScale, 10),
        pantsMat
      );
      shin.position.y = -0.19 * props.legLengthScale;
      kneePivot.add(shin);

      const anklePivot = new THREE.Group();
      anklePivot.position.y = -0.39 * props.legLengthScale;
      kneePivot.add(anklePivot);

      // Coturno militar esculpido (cano + peito do pé + solado tratorado)
      const bootShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.062, 0.11, 10), bootMat);
      bootShaft.position.y = -0.03;
      const bootFoot = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.075, 0.24), bootMat);
      bootFoot.position.set(0, -0.085, 0.045);
      const bootSole = new THREE.Mesh(
        new THREE.BoxGeometry(0.122, 0.026, 0.252),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.95 })
      );
      bootSole.position.set(0, -0.125, 0.045);

      anklePivot.add(bootShaft, bootFoot, bootSole);
      pelvisPivot.add(hipPivot);
      return { hipPivot, kneePivot, anklePivot };
    }

    const leftLeg = buildLegChain(-1);
    const rightLeg = buildLegChain(1);

    return {
      root,
      role,
      joints: {
        pelvisPivot,
        spinePivot,
        neckPivot,
        headPivot,
        jawPivot,
        leftArm,
        rightArm,
        leftLeg,
        rightLeg
      }
    };
  }

  // Quadrúpedes articulados (Cão e Gato realistas, sem blocos estáticos)
  function buildArticulatedQuadruped3D(THREE, animalType, options = {}) {
    const isDog = animalType === 'DOG';
    const scale = isDog ? 1.0 : 0.54;
    const coatColor = options.coatHex || (isDog ? 0xb57c46 : 0x6b635b);
    const chestColor = isDog ? 0xf1f5f9 : 0xd6d3d1;

    const furMat = new THREE.MeshStandardMaterial({ color: coatColor, roughness: 0.88 });
    const lightFurMat = new THREE.MeshStandardMaterial({ color: chestColor, roughness: 0.9 });

    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    bodyPivot.position.y = 0.44 * scale;
    root.add(bodyPivot);

    const ribcage = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * scale, 0.12 * scale, 0.56 * scale, 10), furMat);
    ribcage.rotation.x = Math.PI / 2;
    bodyPivot.add(ribcage);

    const chestMane = new THREE.Mesh(new THREE.SphereGeometry(0.155 * scale, 10, 10), lightFurMat);
    chestMane.position.set(0, -0.02 * scale, 0.22 * scale);
    bodyPivot.add(chestMane);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.14 * scale, 0.30 * scale);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.105 * scale, 10, 10), furMat);
    const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.038 * scale, 0.055 * scale, 0.13 * scale, 8), lightFurMat);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, -0.02 * scale, 0.10 * scale);
    headPivot.add(skull, snout);
    bodyPivot.add(headPivot);

    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.06 * scale, -0.28 * scale);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.018 * scale, 0.032 * scale, 0.32 * scale, 7), furMat);
    tail.rotation.x = isDog ? -0.8 : 0.25; // Gato com cauda erguida, cão com cauda fluida
    tail.position.set(0, isDog ? -0.08 * scale : 0.14 * scale, -0.08 * scale);
    tailPivot.add(tail);
    bodyPivot.add(tailPivot);

    const paws = [];
    [[-0.09, 0.20], [0.09, 0.20], [-0.09, -0.20], [0.09, -0.20]].forEach(([px, pz]) => {
      const legPivot = new THREE.Group();
      legPivot.position.set(px * scale, -0.06 * scale, pz * scale);
      const legMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.032 * scale, 0.024 * scale, 0.36 * scale, 8), lightFurMat);
      legMesh.position.y = -0.18 * scale;
      legPivot.add(legMesh);
      bodyPivot.add(legPivot);
      paws.push(legPivot);
    });

    return { root, role: animalType, joints: { bodyPivot, headPivot, tailPivot, paws } };
  }

  function getUniformPalette(role, uniformId) {
    if (role === 'HOSTAGE') {
      return { jacket: 0x2563eb, pants: 0x334155, vest: 0x475569, boots: 0x1e293b };
    }
    if (role === 'ENEMY') {
      return { jacket: 0x3f3f46, pants: 0x27272a, vest: 0x18181b, boots: 0x09090b };
    }
    if (uniformId === 'desert_recon') {
      return { jacket: 0xa89274, pants: 0x8c765a, vest: 0x6b5842, boots: 0x4a3b2c };
    }
    // Padrão Militar Tático Oliva / Ripstop
    return { jacket: 0x4b5d3b, pants: 0x3f4f31, vest: 0x2d3824, boots: 0x1c1917 };
  }

  // Anima todas as juntas (caminhada com dobra de joelho, agachamento paraplégico, recarga com Braço Fantasma e fala na mandíbula)
  function updateCharacterAnimation3D(rig, anim = {}, dt = 0.016) {
    if (!rig || !rig.joints) return;

    if (rig.role === 'DOG' || rig.role === 'CAT') {
      const phase = (anim.walkPhase || 0);
      const swing = anim.isMoving ? Math.sin(phase) * 0.45 : 0;
      rig.joints.paws.forEach((p, idx) => {
        p.rotation.x = (idx === 0 || idx === 3) ? swing : -swing;
      });
      rig.joints.tailPivot.rotation.z = Math.sin(performance.now() * 0.006) * 0.22;
      return;
    }

    const j = rig.joints;
    const phase = anim.walkPhase || 0;
    const isMoving = Boolean(anim.isMoving);
    const isCrouching = Boolean(anim.isCrouching);
    const isReloading = Boolean(anim.isReloading);
    const grip = anim.weaponGrip || 'TWO_HAND_RIFLE';
    const mouthRatio = typeof anim.mouthOpenRatio === 'number'
      ? anim.mouthOpenRatio
      : skeletonState.liveTracking.mouthOpenRatio;

    // Fala orgânica: abre/fecha mandíbula proporcional à voz
    j.jawPivot.rotation.x = mouthRatio * 0.34;
    j.headPivot.rotation.y = clamp(anim.headYaw || 0, -0.75, 0.75);
    j.headPivot.rotation.x = clamp(anim.headPitch || 0, -0.55, 0.55);

    // Agachamento real dobrando quadril, joelhos e tornozelos (funciona 100% por voz/botão p/ paraplégicos)
    const crouchOffset = isCrouching ? -0.34 : 0;
    j.pelvisPivot.position.y = (0.96 * skeletonState.proportions.legLengthScale) + crouchOffset;

    if (isCrouching && !isMoving) {
      j.leftLeg.hipPivot.rotation.x = -0.78;
      j.leftLeg.kneePivot.rotation.x = 1.42;
      j.leftLeg.anklePivot.rotation.x = -0.55;

      j.rightLeg.hipPivot.rotation.x = -0.35;
      j.rightLeg.kneePivot.rotation.x = 1.15;
      j.rightLeg.anklePivot.rotation.x = -0.68;
    } else {
      const stride = isMoving ? Math.sin(phase) * 0.58 : 0;
      const kneeL = isMoving ? Math.max(0, -Math.cos(phase) * 0.72) : 0;
      const kneeR = isMoving ? Math.max(0, Math.cos(phase) * 0.72) : 0;

      j.leftLeg.hipPivot.rotation.x = stride + (isCrouching ? -0.45 : 0);
      j.leftLeg.kneePivot.rotation.x = kneeL + (isCrouching ? 0.85 : 0.06);
      j.leftLeg.anklePivot.rotation.x = -kneeL * 0.35;

      j.rightLeg.hipPivot.rotation.x = -stride + (isCrouching ? -0.45 : 0);
      j.rightLeg.kneePivot.rotation.x = kneeR + (isCrouching ? 0.85 : 0.06);
      j.rightLeg.anklePivot.rotation.x = -kneeR * 0.35;
    }

    // Braços + Dedos (inclui execução automática do Braço Fantasma ao recarregar ou segurar rifle longo)
    if (isReloading) {
      const rCycle = Math.sin(performance.now() * 0.012);
      j.rightArm.shoulderPivot.rotation.x = -0.85;
      j.rightArm.elbowPivot.rotation.x = -0.95;
      // Mão de apoio / Braço Fantasma bate e encaixa o carregador novo
      j.leftArm.shoulderPivot.rotation.x = -0.95 + rCycle * 0.25;
      j.leftArm.shoulderPivot.rotation.z = 0.32;
      j.leftArm.elbowPivot.rotation.x = -1.15 - rCycle * 0.22;
      j.leftArm.fingersGroup.children.forEach(f => { f.rotation.x = 0.65; });
    } else if (grip.includes('TWO_HAND')) {
      j.rightArm.shoulderPivot.rotation.x = -1.05;
      j.rightArm.elbowPivot.rotation.x = -0.58;
      j.leftArm.shoulderPivot.rotation.x = -1.12;
      j.leftArm.shoulderPivot.rotation.z = 0.28;
      j.leftArm.elbowPivot.rotation.x = -0.62;
      j.rightArm.fingersGroup.children.forEach((f, idx) => {
        f.rotation.x = idx === 1 ? 0.85 : 0.55; // Dedo indicador no gatilho
      });
    } else {
      const armSwing = isMoving ? Math.sin(phase) * 0.42 : 0;
      j.leftArm.shoulderPivot.rotation.x = -armSwing;
      j.leftArm.shoulderPivot.rotation.z = 0;
      j.leftArm.elbowPivot.rotation.x = -0.22;
      j.rightArm.shoulderPivot.rotation.x = -0.75;
      j.rightArm.elbowPivot.rotation.x = -0.35;
    }
  }

  function emitSkeletonUpdate() {
    if (!window.Play18Bus) return;
    const snapshot = {
      metrics: { ...skeletonState.metrics },
      proportions: { ...skeletonState.proportions },
      mobility: { ...skeletonState.mobility },
      scanData: { ...skeletonState.scanData }
    };
    window.Play18Bus.state.skeleton = snapshot;
    window.Play18Bus.emit('skeleton:updated', snapshot);
    renderCamSkeletonLines();
  }

  loadSkeletonState();
  emitSkeletonUpdate();

  if (window.Play18Bus) {
    window.Play18Bus.on('skeleton:set_metrics', (payload) => setPhysicalMetrics(payload));
    window.Play18Bus.on('skeleton:set_mobility', (payload) => setMobilityAssist(payload));
    window.Play18Bus.on('skeleton:scan_frame', ({ source, side }) => {
      if (source) extractSkinToneAndCrop(source, side || 'FRONT');
    });
    window.Play18Bus.on('skeleton:tracking_frame', (payload) => feedBodyAndHandTracking(payload));
    window.Play18Bus.on('voice:command', ({ command }) => parseMetricsFromSpeech(command));
    window.Play18Bus.on('stage:resize', () => renderCamSkeletonLines());

    window.Play18Bus.registerModule(
      '05_escaneamento_esqueleto',
      '05 • 05_escaneamento_esqueleto.js (Scan IA, Proporções & Braço Fantasma)'
    );
  }

  window.Play18Skeleton = {
    setPhysicalMetrics,
    parseMetricsFromSpeech,
    setMobilityAssist,
    extractSkinToneAndCrop,
    feedBodyAndHandTracking,
    buildArticulatedCharacter3D,
    updateCharacterAnimation3D,
    getState: () => ({
      metrics: { ...skeletonState.metrics },
      proportions: { ...skeletonState.proportions },
      mobility: { ...skeletonState.mobility },
      scanData: { ...skeletonState.scanData }
    })
  };
})();
