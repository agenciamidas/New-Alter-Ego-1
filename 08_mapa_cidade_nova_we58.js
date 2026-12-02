(() => {
  // Módulo 08: Mapa Fidedigno Cidade Nova / Travessa We 58 (Ananindeua-PA) & Spawner Estilo PAWN
  // Reconstrução fiel baseada nos prints reais do Google Earth e Street View:
  // - Malha urbana da Cidade Nova (travessas WE cortadas pela via diagonal arterial)
  // - Travessa We 58 em escala real: pista c/ pintura "30", placa 30 km/h, valas/bueiros, calçadas em desnível,
  //   postes de concreto com fiação aérea cruzada, torre metálica vermelha/branca ao fundo, moto na calçada e carros
  // - Lote 1066 (Casa recuada no fundo + Jardim/mato denso com mamoeiro/bananeira na frente + Muro rosa/verde-água + Portão de grade azul)
  // - Sistema estilo PAWN (CreateStructure / SpawnQG): instala QGs, bases, casas ou bloqueios na lateral ou no meio da rua por coordenada

  const STORAGE_KEY = 'play18_mod08_mapa_we58_v1';

  // Catálogo de Prefabs estilo PAWN para acoplar na lateral (lotes) ou no leito da via
  constPAWN_PREFABS = {
    LOTE_1066_CASA_JARDIM: {
      id: 'LOTE_1066_CASA_JARDIM',
      label: 'Lote 1066 We 58 (Jardim Denso + Portão de Grade + Casa no Fundo)',
      placement: 'LOT_SIDE',
      width: 11.5,
      depth: 24.0
    },
    QG_SUL_BASE: {
      id: 'QG_SUL_BASE',
      label: 'QG Sul Militar (Pátio Tático + Guarita + Portão Blindado)',
      placement: 'LOT_DOUBLE',
      width: 26.0,
      depth: 30.0
    },
    SOBRADO_TIJOLO_WE58: {
      id: 'SOBRADO_TIJOLO_WE58',
      label: 'Sobrado de Tijolo Aparente 2 Andares + Ponto Comercial Térreo',
      placement: 'LOT_SIDE',
      width: 9.5,
      depth: 15.0
    },
    CASA_TERREA_TELHA_BARRO: {
      id: 'CASA_TERREA_TELHA_BARRO',
      label: 'Casa Térrea Amazônica (Varanda, Telha de Barro e Muro Baixo)',
      placement: 'LOT_SIDE',
      width: 9.2,
      depth: 14.5
    },
    CASA_LAJOTA_VERDE: {
      id: 'CASA_LAJOTA_VERDE',
      label: 'Sobrado Revestido em Lajota/Azulejo com Sacada',
      placement: 'LOT_SIDE',
      width: 9.0,
      depth: 14.8
    },
    POSTO_CONTROLE_RUA: {
      id: 'POSTO_CONTROLE_RUA',
      label: 'Barricada / Checkpoint Tático no Leito da Rua',
      placement: 'STREET_CENTER',
      width: 6.8,
      depth: 3.2
    }
  };

  // Traçado base inspirado no print aéreo da Cidade Nova (eixo principal Travessa We 58 + Arterial Diagonal + Transversais)
  const SECTORS_METADATA = {
    QG_SUL: { id: 'QG_SUL', name: 'Pátio Externo • QG Sul (Cidade Nova)', spawnX: 0, spawnZ: 112, spawnYaw: Math.PI },
    TRAVESSA_WE58: { id: 'TRAVESSA_WE58', name: 'Travessa We 58 • Nº 1066 (Cidade Nova)', spawnX: 0.8, spawnZ: 18, spawnYaw: Math.PI },
    CRUZAMENTO_ARTERIAL: { id: 'CRUZAMENTO_ARTERIAL', name: 'Cruzamento Diagonal Cidade Nova', spawnX: 0, spawnZ: -95, spawnYaw: 0 }
  };

  const mapState = {
    activeSectorId: 'TRAVESSA_WE58',
    gate1066Open: false,
    qgGateOpen: true,
    colliders: [],          // Caixas físicas sólidas { id, minX, maxX, minZ, maxZ, tag,blocksSight }
    concealmentZones: [],   // Zonas de mato/jardim denso (camuflagem tática s/ travar movimento)
    spawnedStructures: [],  // Objetos instanciados via sistema estilo PAWN
    customSpawns: []        // Estruturas extras adicionadas pelo jogador/editor
  };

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

  function loadCustomSpawns() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.customSpawns)) {
        mapState.customSpawns = parsed.customSpawns;
      }
      if (typeof parsed.gate1066Open === 'boolean') {
        mapState.gate1066Open = parsed.gate1066Open;
      }
    } catch (_) {}
  }

  function saveCustomSpawns() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        customSpawns: mapState.customSpawns,
        gate1066Open: mapState.gate1066Open
      }));
    } catch (_) {}
  }

  function addBoxCollider(id, cx, cz, width, depth, tag = 'solid', blocksSight = true) {
    const hw = width * 0.5;
    const hd = depth * 0.5;
    mapState.colliders.push({
      id,
      minX: cx - hw,
      maxX: cx + hw,
      minZ: cz - hd,
      maxZ: cz + hd,
      tag,
      blocksSight,
      active: true
    });
  }

  function addConcealmentZone(id, cx, cz, width, depth, stealthBonus = 0.75) {
    mapState.concealmentZones.push({
      id,
      minX: cx - width * 0.5,
      maxX: cx + width * 0.5,
      minZ: cz - depth * 0.5,
      maxZ: cz + depth * 0.5,
      stealthBonus
    });
  }

  // Verifica se uma coordenada está camuflada pelo mato/jardim (ex: Jardim da frente do 1066)
  function getConcealmentAt(x, z) {
    for (let i = 0; i < mapState.concealmentZones.length; i++) {
      const zc = mapState.concealmentZones[i];
      if (x >= zc.minX && x <= zc.maxX && z >= zc.minZ && z <= zc.maxZ) {
        return zc.stealthBonus;
      }
    }
    return 0;
  }

  // Resolução sólida de colisão 2D para Player, Bots e Viaturas
  function resolveMapCollision(px, pz, radius = 0.52) {
    let x = Math.max(-68, Math.min(68, px));
    let z = Math.max(-210, Math.min(165, pz));

    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < mapState.colliders.length; i++) {
        const c = mapState.colliders[i];
        if (!c.active) continue;

        const closestX = Math.max(c.minX, Math.min(x, c.maxX));
        const closestZ = Math.max(c.minZ, Math.min(z, c.maxZ));
        const dx = x - closestX;
        const dz = z - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < radius * radius) {
          const dist = Math.sqrt(distSq);
          if (dist > 0.0001) {
            const push = radius - dist;
            x += (dx / dist) * push;
            z += (dz / dist) * push;
          } else {
            const pL = Math.abs(x - c.minX);
            const pR = Math.abs(c.maxX - x);
            const pB = Math.abs(z - c.minZ);
            const pF = Math.abs(c.maxZ - z);
            const m = Math.min(pL, pR, pB, pF);
            if (m === pL) x = c.minX - radius;
            else if (m === pR) x = c.maxX + radius;
            else if (m === pB) z = c.minZ - radius;
            else z = c.maxZ + radius;
          }
        }
      }
    }
    return { x, z };
  }

  // ============================================================================
  // API ESTILO "PAWN" (SA-MP): Spawnar QG, Casa ou Barricada na rua/lateral
  // Ex: spawnStructurePawn('QG_SUL_BASE', -18.5, 96.0, Math.PI / 2)
  // ============================================================================
  function spawnStructurePawn(prefabId, x, z, yawRad = 0, persist = false) {
    const spec = constPAWN_PREFABS[prefabId];
    if (!spec) return null;

    const entry = {
      uid: `pawn_${prefabId}_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      prefabId,
      x: Number(x) || 0,
      z: Number(z) || 0,
      yaw: Number(yawRad) || 0
    };

    mapState.spawnedStructures.push(entry);
    if (persist) {
      mapState.customSpawns.push(entry);
      saveCustomSpawns();
    }

    window.Play18Bus?.emit('map:structure_spawned', entry);
    window.Play18Bus?.emit('ui:toast', {
      message: `Estrutura instalada: ${spec.label} (${entry.x.toFixed(1)}, ${entry.z.toFixed(1)})`
    });
    return entry;
  }

  function toggleGate1066(forceState = null) {
    mapState.gate1066Open = typeof forceState === 'boolean' ? forceState : !mapState.gate1066Open;
    const gateCol = mapState.colliders.find(c => c.id === 'col_gate_1066');
    if (gateCol) gateCol.active = !mapState.gate1066Open;
    saveCustomSpawns();

    window.Play18Bus?.emit('map:gate_1066_toggled', { open: mapState.gate1066Open });
    window.Play18Bus?.emit('ui:toast', {
      message: mapState.gate1066Open
        ? 'Portão de grade (1066 We 58) ABERTO — acesso ao jardim e casa do fundo'
        : 'Portão de grade (1066 We 58) TRANCADO'
    });
  }

  // ============================================================================
  // CONSTRUTOR 3D FIDEDIGNO DA TRAVESSA WE 58 + LOTE 1066 + CIDADE NOVA
  // ============================================================================
  function buildWe58Scene3D(THREE, parentScene) {
    if (!THREE || !parentScene) return null;

    mapState.colliders = [];
    mapState.concealmentZones = [];
    const root = new THREE.Group();
    root.name = 'map_cidade_nova_we58';

    const Mat = window.Play18Materials;
    const asphaltMat = Mat?.getThreeMaterial(THREE, 'ASPHALT_WE58', { repeatX: 1, repeatY: 36 })
      || new THREE.MeshStandardMaterial({ color: 0x555652, roughness: 0.88 });
    const asphalt30Mat = Mat?.getThreeMaterial(THREE, 'ASPHALT_WE58_30', { repeatX: 1, repeatY: 1 })
      || asphaltMat;
    const sidewalkMat = Mat?.getThreeMaterial(THREE, 'SIDEWALK_GUTTER', { repeatX: 1, repeatY: 42 })
      || new THREE.MeshStandardMaterial({ color: 0x7b7a75, roughness: 0.9 });
    const brickMat = Mat?.getThreeMaterial(THREE, 'WALL_BRICK', { repeatX: 2, repeatY: 2 })
      || new THREE.MeshStandardMaterial({ color: 0x96523b, roughness: 0.86 });
    const house1066WallMat = Mat?.getThreeMaterial(THREE, 'WALL_HOUSE_1066', { repeatX: 1, repeatY: 1 })
      || new THREE.MeshStandardMaterial({ color: 0xc29399, roughness: 0.89 });
    const gate1066Mat = Mat?.getThreeMaterial(THREE, 'GATE_IRON_1066', { repeatX: 1, repeatY: 1 })
      || new THREE.MeshStandardMaterial({ color: 0x1f7a9c, roughness: 0.6 });
    const tiledMat = Mat?.getThreeMaterial(THREE, 'WALL_TILED', { repeatX: 2, repeatY: 2 })
      || new THREE.MeshStandardMaterial({ color: 0xb4c0bc, roughness: 0.55 });
    const ochreMat = Mat?.getThreeMaterial(THREE, 'WALL_OCHRE', { repeatX: 2, repeatY: 1 })
      || new THREE.MeshStandardMaterial({ color: 0xbfa57a, roughness: 0.86 });

    // 1. Terreno base amazônico (terra batida / vegetação rasteira fora das vias)
    const terrainBase = new THREE.Mesh(
      new THREE.PlaneGeometry(380, 460),
      new THREE.MeshStandardMaterial({ color: 0x3b4932, roughness: 0.95 })
    );
    terrainBase.rotation.x = -Math.PI / 2;
    terrainBase.position.y = -0.04;
    root.add(terrainBase);

    // 2. Leito carroçável real da Travessa We 58 (largura urbana de travessa residencial: ~7.6m)
    const roadWe58 = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 360), asphaltMat);
    roadWe58.rotation.x = -Math.PI / 2;
    roadWe58.position.set(0, 0.01, -20);
    root.add(roadWe58);

    // Pintura horizontal "30" no asfalto exatamente na altura da frente do 1066 (conforme print Street View)
    const patch30 = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 7.4), asphalt30Mat);
    patch30.rotation.x = -Math.PI / 2;
    patch30.position.set(0, 0.018, 8.5);
    root.add(patch30);

    // 3. Via Arterial Diagonal da Cidade Nova cortando ao norte (fiel à linha azul diagonal do Google Earth)
    const diagRoad = new THREE.Mesh(new THREE.PlaneGeometry(13.5, 240), asphaltMat);
    diagRoad.rotation.x = -Math.PI / 2;
    diagRoad.rotation.z = 0.34; // Corte diagonal característico da Cidade Nova
    diagRoad.position.set(8, 0.012, -108);
    root.add(diagRoad);

    // 4. Valas de drenagem / esgoto lateral + Calçadas irregulares com degraus nos dois lados da We 58
    [-1, 1].forEach(side => {
      // Vala escura entre o asfalto e a calçada
      const gutter = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, 0.14, 350),
        new THREE.MeshStandardMaterial({ color: 0x222522, roughness: 0.95 })
      );
      gutter.position.set(side * 4.12, -0.04, -20);
      root.add(gutter);

      // Calçada elevada em cimento bruto
      const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.20, 350), sidewalkMat);
      sidewalk.position.set(side * 5.75, 0.10, -20);
      root.add(sidewalk);
    });

    // 5. Placa regulamentar redonda "30" na calçada esquerda (igual ao print 1000260527.png)
    const signGroup = new THREE.Group();
    const signPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.035, 2.25, 8),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 })
    );
    signPole.position.y = 1.12;
    const signBoard = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.03, 16),
      new THREE.MeshBasicMaterial({ color: 0xdc2626 })
    );
    signBoard.rotation.x = Math.PI / 2;
    signBoard.position.y = 2.15;
    const signInner = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.036, 16),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc })
    );
    signInner.rotation.x = Math.PI / 2;
    signInner.position.y = 2.15;
    signGroup.add(signPole, signBoard, signInner);
    signGroup.position.set(-4.65, 0.20, 2.0);
    root.add(signGroup);

    // 6. LOTE Nº 1066 TRAVESSA WE 58 (Muro descascado rosa/verde-água, Portão de grade azul, Jardim denso na frente e Casa no fundo)
    const lot1066 = buildLot1066We58(THREE, { house1066WallMat, gate1066Mat, ochreMat });
    lot1066.position.set(-7.05, 0, 14.0); // Alinhado à calçada oeste da Travessa We 58
    root.add(lot1066);

    // 7. Pátio do QG Sul acoplado estilo PAWN na ponta sul da Travessa We 58 (Z = 104..134)
    const qgSulGroup = buildQGSulCompound(THREE, { brickMat, ochreMat });
    qgSulGroup.position.set(0, 0, 122);
    root.add(qgSulGroup);

    // 8. Casas vizinhas, sobrados de tijolo furado, lajota verde-água, postes com emaranhado de fios, carros e moto vermelha
    const rand = mulberry32(106658);
    const roofClayMat = new THREE.MeshStandardMaterial({ color: 0x8c4a32, roughness: 0.88 });
    const concretePoleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 });
    const wireMat = new THREE.LineBasicMaterial({ color: 0x1e293b });

    let prevLeftPoleTop = null;
    let prevRightPoleTop = null;

    for (let z = -160; z <= 92; z += 13.5) {
      // Lado Esquerdo (pula o trecho ocupado pelo Lote 1066 em Z = 6..22)
      if (!(z > 4 && z < 25)) {
        const isSobradoL = rand() > 0.56;
        const hL = isSobradoL ? (6.4 + rand() * 2.2) : (3.5 + rand() * 0.8);
        const wL = 10.5;
        const dL = 12.6;
        const matL = isSobradoL ? brickMat : ochreMat;
        const houseL = new THREE.Mesh(new THREE.BoxGeometry(wL, hL, dL), matL);
        houseL.position.set(-12.4, hL * 0.5, z);
        root.add(houseL);

        // Telhado colonial de barro nas casas térreas
        if (!isSobradoL) {
          const roofL = new THREE.Mesh(new THREE.ConeGeometry(7.8, 1.45, 4), roofClayMat);
          roofL.rotation.y = Math.PI / 4;
          roofL.position.set(-12.4, hL + 0.72, z);
          root.add(roofL);
        }
        addBoxCollider(`house_L_${z}`, -12.4, z, wL, dL, 'building', true);
      }

      // Lado Direito (mistura de casas térreas c/ varanda e sobrados revestidos de azulejo/tijolo igual aos prints)
      const styleRoll = rand();
      const isSobradoR = styleRoll > 0.48;
      const hR = isSobradoR ? (6.8 + rand() * 2.5) : (3.6 + rand() * 0.7);
      const wR = 10.8;
      const dR = 12.8;
      const matR = styleRoll > 0.72 ? tiledMat : (isSobradoR ? brickMat : ochreMat);
      const houseR = new THREE.Mesh(new THREE.BoxGeometry(wR, hR, dR), matR);
      houseR.position.set(12.5, hR * 0.5, z);
      root.add(houseR);

      if (!isSobradoR) {
        const roofR = new THREE.Mesh(new THREE.ConeGeometry(7.9, 1.45, 4), roofClayMat);
        roofR.rotation.y = Math.PI / 4;
        roofR.position.set(12.5, hR + 0.72, z);
        root.add(roofR);
      }
      addBoxCollider(`house_R_${z}`, 12.5, z, wR, dR, 'building', true);

      // Postes de energia e fiação aérea cruzada a cada ~27m
      if (Math.abs(Math.round(z)) % 27 < 13) {
        const pLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 8.2, 7), concretePoleMat);
        pLeft.position.set(-4.55, 4.1, z);
        root.add(pLeft);
        addBoxCollider(`pole_L_${z}`, -4.55, z, 0.42, 0.42, 'pole', false);

        const pRight = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 8.2, 7), concretePoleMat);
        pRight.position.set(4.55, 4.1, z + 4);
        root.add(pRight);
        addBoxCollider(`pole_R_${z}`, 4.55, z + 4, 0.42, 0.42, 'pole', false);

        const curLeftTop = new THREE.Vector3(-4.55, 7.65, z);
        const curRightTop = new THREE.Vector3(4.55, 7.65, z + 4);

        if (prevLeftPoleTop) {
          const geoW1 = new THREE.BufferGeometry().setFromPoints([prevLeftPoleTop, curLeftTop]);
          root.add(new THREE.Line(geoW1, wireMat));
        }
        if (prevRightPoleTop) {
          const geoW2 = new THREE.BufferGeometry().setFromPoints([prevRightPoleTop, curRightTop]);
          root.add(new THREE.Line(geoW2, wireMat));
        }
        // Fio atravessando a rua (típico da We 58)
        const geoCross = new THREE.BufferGeometry().setFromPoints([curLeftTop, curRightTop]);
        root.add(new THREE.Line(geoCross, wireMat));

        prevLeftPoleTop = curLeftTop;
        prevRightPoleTop = curRightTop;
      }
    }

    // 9. Torre metálica treliçada vermelha e branca ao fundo (visível no print 1000260525.png)
    const towerGroup = buildTelecomTower3D(THREE);
    towerGroup.position.set(-18, 0, -142);
    root.add(towerGroup);

    // 10. Veículos civis estacionados na lateral da Travessa We 58 (SUV prata e hatch branco na direita + moto vermelha na calçada)
    const silverSuv = buildStreetCarProp3D(THREE, 0xcbd5e1);
    silverSuv.position.set(3.15, 0.05, 6.2);
    root.add(silverSuv);
    addBoxCollider('car_suv_silver', 3.15, 6.2, 1.95, 4.2, 'car_cover', false);

    const whiteHatch = buildStreetCarProp3D(THREE, 0xf8fafc);
    whiteHatch.position.set(2.95, 0.05, -1.5);
    root.add(whiteHatch);
    addBoxCollider('car_hatch_white', 2.95, -1.5, 1.88, 3.9, 'car_cover', false);

    const redMoto = buildRedMotoProp3D(THREE);
    redMoto.position.set(-5.35, 0.22, -24.0);
    redMoto.rotation.y = 1.35;
    root.add(redMoto);
    addBoxCollider('moto_red_we58', -5.35, -24.0, 0.9, 1.8, 'moto', false);

    parentScene.add(root);
    return root;
  }

  // Constrói o Lote 1066 fiel à foto: Muro frente descascado rosa/azul + Portão de ferro c/ chapa azul + Jardim denso + Casa no fundo
  function buildLot1066We58(THREE, mats) {
    const g = new THREE.Group();
    g.name = 'lot_1066_we58';

    // Muro frontal esquerdo (com pintura descascada rosa e detalhe circular verde-água)
    const frontWallLeft = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.15, 4.6), mats.house1066WallMat);
    frontWallLeft.position.set(0, 1.08, -4.1);
    g.add(frontWallLeft);
    addBoxCollider('col_wall1066_L', -7.05, 14.0 - 4.1, 0.45, 4.6, 'wall', true);

    // Pilar de concreto + Muro frontal direito
    const frontWallRight = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.15, 4.2), mats.house1066WallMat);
    frontWallRight.position.set(0, 1.08, 4.3);
    g.add(frontWallRight);
    addBoxCollider('col_wall1066_R', -7.05, 14.0 + 4.3, 0.45, 4.2, 'wall', true);

    // Portão de grade metálica com detalhe azul (abre e fecha!)
    const gatePivot = new THREE.Group();
    gatePivot.name = 'gate_1066_pivot';
    gatePivot.position.set(0, 0, -1.75);
    const gateMesh = new THREE.Mesh(new THREE.BoxGeometry(0.10, 2.10, 3.85), mats.gate1066Mat);
    gateMesh.position.set(0, 1.08, 1.92);
    gatePivot.add(gateMesh);
    if (mapState.gate1066Open) gatePivot.rotation.y = 1.42;
    g.add(gatePivot);

    addBoxCollider('col_gate_1066', -7.05, 14.0 + 0.15, 0.45, 3.85, 'gate', false);
    const gateCol = mapState.colliders.find(c => c.id === 'col_gate_1066');
    if (gateCol) gateCol.active = !mapState.gate1066Open;

    // Muros laterais fechando o terreno profundo até a casa do fundo
    const sideWallMat = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.92 });
    [-6.3, 6.3].forEach((sz, idx) => {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(22.0, 2.25, 0.25), sideWallMat);
      sw.position.set(-11.0, 1.12, sz);
      g.add(sw);
      addBoxCollider(`col_lot1066_side_${idx}`, -18.05, 14.0 + sz, 22.0, 0.4, 'wall', true);
    });

    // JARDIM FRONTAL DENSO (Mato alto, folhagens largas de bananeira e mamoeiro iguais ao print 1000260526.png)
    const bushDarkMat = new THREE.MeshStandardMaterial({ color: 0x2d5a27, roughness: 0.88 });
    const bushBrightMat = new THREE.MeshStandardMaterial({ color: 0x4d7c2b, roughness: 0.84 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b533b, roughness: 0.9 });

    for (let bx = -2.2; bx >= -11.5; bx -= 2.3) {
      for (let bz = -4.8; bz <= 4.8; bz += 2.4) {
        // Deixa uma trilha estreita no meio pro jogador conseguir caminhar do portão até a casa do fundo
        if (Math.abs(bz) < 1.15) continue;
        const bush = new THREE.Mesh(
          new THREE.DodecahedronGeometry(1.18, 0),
          (Math.abs(bx + bz) % 2 < 1) ? bushBrightMat : bushDarkMat
        );
        bush.position.set(bx, 0.95, bz);
        g.add(bush);
      }
    }

    // Mamoeiro e árvores altas do jardim
    const papayaStem = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 4.2, 7), trunkMat);
    papayaStem.position.set(-4.2, 2.1, -2.8);
    const papayaCrown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45, 0), bushBrightMat);
    papayaCrown.position.set(-4.2, 4.3, -2.8);
    g.add(papayaStem, papayaCrown);

    // Registra zona de camuflagem tática no jardim frontal
    addConcealmentZone('conceal_jardim_1066', -12.5, 14.0, 10.5, 11.5, 0.82);

    // CASA RECUADA NO FUNDO DO TERRENO (com varanda frontal e telhado de barro)
    const backHouse = new THREE.Mesh(new THREE.BoxGeometry(8.5, 3.7, 11.4), mats.ochreMat);
    backHouse.position.set(-17.2, 1.85, 0);
    g.add(backHouse);

    const backRoof = new THREE.Mesh(
      new THREE.ConeGeometry(7.6, 1.5, 4),
      new THREE.MeshStandardMaterial({ color: 0x7c3f29, roughness: 0.9 })
    );
    backRoof.rotation.y = Math.PI / 4;
    backRoof.position.set(-17.2, 4.45, 0);
    g.add(backRoof);

    addBoxCollider('col_casa_fundo_1066', -24.25, 14.0, 8.5, 11.4, 'building', true);
    return g;
  }

  function buildQGSulCompound(THREE, mats) {
    const g = new THREE.Group();
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.84 });
    const commandBldg = new THREE.Mesh(new THREE.BoxGeometry(18, 6.2, 10), mats.brickMat);
    commandBldg.position.set(0, 3.1, 14);
    g.add(commandBldg);
    addBoxCollider('col_qg_sul_main', 0, 136, 18, 10, 'building', true);

    // Muros laterais do pátio militar
    [-16, 16].forEach((wx, idx) => {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.6, 3.2, 28), wallMat);
      w.position.set(wx, 1.6, 4);
      g.add(w);
      addBoxCollider(`col_qg_sul_wall_${idx}`, wx, 126, 0.8, 28, 'wall', true);
    });
    return g;
  }

  function buildTelecomTower3D(THREE) {
    const g = new THREE.Group();
    const redMat = new THREE.MeshBasicMaterial({ color: 0xdc2626, wireframe: true });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, wireframe: true });
    for (let seg = 0; seg < 6; seg++) {
      const rTop = 1.6 - seg * 0.21;
      const rBot = 1.6 - (seg - 1) * 0.21;
      const part = new THREE.Mesh(
        new THREE.CylinderGeometry(Math.max(0.28, rTop), Math.max(0.42, rBot), 6.5, 4, 1, true),
        seg % 2 === 0 ? redMat : whiteMat
      );
      part.position.y = 3.25 + seg * 6.5;
      g.add(part);
    }
    return g;
  }

  function buildStreetCarProp3D(THREE, bodyHex) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.78, 0.68, 3.85),
      new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.38, metalness: 0.22 })
    );
    body.position.y = 0.58;
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(1.56, 0.54, 1.95),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.2, metalness: 0.6 })
    );
    cabin.position.set(0, 1.15, -0.15);
    g.add(body, cabin);
    return g;
  }

  function buildRedMotoProp3D(THREE) {
    const g = new THREE.Group();
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.55, 1.55),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 })
    );
    frame.position.y = 0.52;
    g.add(frame);
    return g;
  }

  function emitMapState() {
    if (!window.Play18Bus) return;
    const sector = SECTORS_METADATA[mapState.activeSectorId] || SECTORS_METADATA.TRAVESSA_WE58;
    const snapshot = {
      activeSector: sector,
      gate1066Open: mapState.gate1066Open,
      colliderCount: mapState.colliders.length,
      spawnedCount: mapState.spawnedStructures.length
    };
    window.Play18Bus.state.mapWe58 = snapshot;
    window.Play18Bus.emit('map:updated', snapshot);
  }

  loadCustomSpawns();
  emitMapState();

  if (window.Play18Bus) {
    window.Play18Bus.on('qg_sul:enter_patio', () => {
      mapState.activeSectorId = 'QG_SUL';
      emitMapState();
    });
    window.Play18Bus.on('map:spawn_pawn', ({ prefabId, x, z, yaw, persist }) => {
      spawnStructurePawn(prefabId, x, z, yaw, persist);
    });
    window.Play18Bus.on('map:toggle_gate_1066', ({ open }) => {
      toggleGate1066(typeof open === 'boolean' ? open : null);
    });
    window.Play18Bus.on('voice:command', ({ command }) => {
      const cmd = String(command || '').toLowerCase();
      if (cmd.includes('abrir portao') || cmd.includes('abrir portão')) {
        toggleGate1066(true);
      } else if (cmd.includes('fechar portao') || cmd.includes('fechar portão')) {
        toggleGate1066(false);
      }
    });

    window.Play18Bus.registerModule(
      '08_mapa_cidade_nova_we58',
      '08 • 08_mapa_cidade_nova_we58.js (Cidade Nova, Travessa We 58, Lote 1066 & PAWN)'
    );
  }

  window.Play18MapWe58 = {
    PAWN_PREFABS: constPAWN_PREFABS,
    SECTORS_METADATA,
    buildWe58Scene3D,
    resolveMapCollision,
    getConcealmentAt,
    spawnStructurePawn,
    toggleGate1066,
    getState: () => ({
      activeSectorId: mapState.activeSectorId,
      gate1066Open: mapState.gate1066Open,
      colliders: mapState.colliders,
      spawnedStructures: mapState.spawnedStructures
    })
  };
})();
