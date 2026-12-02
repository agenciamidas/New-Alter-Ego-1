(() => {
  // Módulo 04: Frota Tática & Veículos (Ambulância Humvee, Blindado c/ Torre e Ônibus Militar)
  // Regras:
  // 1) Ambulância Humvee liberada desde RECRUTA (apoio médico, evacuação e carona).
  // 2) Carona liberada em qualquer veículo aliado; direção e torre de tiro seguem patente ou designação tática.
  // 3) Silhuetas procedurais não-caixote (rodas c/ sulcos, para-choque tubular, torre blindada, cruz médica, janelas do ônibus).

  const VEHICLES_CATALOG = [
    {
      id: 'humvee_med',
      name: 'Ambulância Tática Humvee',
      role: 'MEDEVAC',
      minDriverRankIndex: 0, // Liberada desde RECRUTA!
      minGunnerRankIndex: null,
      seatsTotal: 4, // 1 Motorista + 1 Copiloto + 2 Macas/Tropa
      maxSpeedKmh: 88,
      armorHp: 650,
      hasTurret: false,
      healAuraPerSec: 8,
      visualSpec: {
        chassisProfile: 'HUMVEE_BOX_SLANTED',
        camoPattern: 'WOODLAND_3TONE',
        hasRedCross: true,
        hasBullbar: true,
        hasLongAntenna: true,
        wheelCount: 4,
        wheelRadius: 0.48,
        dimensions: { width: 2.35, height: 2.25, length: 4.85 }
      }
    },
    {
      id: 'afv_turret',
      name: 'Blindado Tático VAMTAC c/ Torre .50',
      role: 'ASSAULT_ARMOR',
      minDriverRankIndex: 2, // CABO dirige (ou designado pelo comandante)
      minGunnerRankIndex: 1, // SOLDADO já pode operar a metralhadora da torre
      seatsTotal: 5, // Motorista + Comandante + Atirador de Torre + 2 Tropa
      maxSpeedKmh: 96,
      armorHp: 1450,
      hasTurret: true,
      turretDamage: 48,
      turretRangeMeters: 420,
      visualSpec: {
        chassisProfile: 'ARMORED_SLOPED_HOOD',
        camoPattern: 'OLIVE_DRAB_MATTE',
        hasSnorkel: true,
        hasBullbar: true,
        hasGunShieldTurret: true,
        hasLongAntenna: true,
        wheelCount: 4,
        wheelRadius: 0.54,
        dimensions: { width: 2.48, height: 2.65, length: 5.15 }
      }
    },
    {
      id: 'bus_troop_6x6',
      name: 'Ônibus Militar Blindado 6x6 (Transporte de Pelotão)',
      role: 'TROOP_TRANSPORT',
      minDriverRankIndex: 3, // SARGENTO conduz comboio pesado
      minGunnerRankIndex: null,
      seatsTotal: 12, // Leva os 8 players do multiplayer local + bots/reféns!
      maxSpeedKmh: 76,
      armorHp: 1900,
      hasTurret: false,
      visualSpec: {
        chassisProfile: 'HEAVY_BUS_6X6',
        camoPattern: 'MILITARY_GREEN_RIBBED',
        hasSideWindowsGrid: true,
        hasRoofVent: true,
        wheelCount: 6, // Eixo duplo traseiro igual à referência real
        wheelRadius: 0.56,
        dimensions: { width: 2.62, height: 3.15, length: 9.40 }
      }
    }
  ];

  const STORAGE_KEY = 'play18_mod04_frota_v1';

  const fleetState = {
    spawnedVehicles: [],
    activeVehicleId: null,
    activeSeatRole: null, // 'DRIVER' | 'GUNNER' | 'PASSENGER'
    commanderOverrideIds: [] // Veículos liberados por ordem direta do comandante
  };

  function getRankIndex() {
    if (window.Play18Profile?.getState) {
      return window.Play18Profile.getState().rankIndex || 0;
    }
    return window.Play18Bus?.state?.rankIndex || 0;
  }

  function createInitialFleet() {
    // Posiciona a frota inicial no Pátio do QG Sul e pontos estratégicos
    fleetState.spawnedVehicles = [
      {
        instanceId: 'veh_qg_med_01',
        catalogId: 'humvee_med',
        x: -6.5,
        z: 108.0,
        yaw: 0,
        speed: 0,
        steering: 0,
        turretYaw: 0,
        turretPitch: 0,
        hp: 650,
        maxHp: 650,
        sirenOn: false,
        occupants: {} // seatIndex -> occupantId ('LOCAL_PLAYER' ou botId/peerId)
      },
      {
        instanceId: 'veh_qg_afv_01',
        catalogId: 'afv_turret',
        x: 6.8,
        z: 106.5,
        yaw: 0,
        speed: 0,
        steering: 0,
        turretYaw: 0,
        turretPitch: 0,
        hp: 1450,
        maxHp: 1450,
        sirenOn: false,
        occupants: {}
      },
      {
        instanceId: 'veh_qg_bus_01',
        catalogId: 'bus_troop_6x6',
        x: 11.5,
        z: 118.0,
        yaw: -0.25,
        speed: 0,
        steering: 0,
        turretYaw: 0,
        turretPitch: 0,
        hp: 1900,
        maxHp: 1900,
        sirenOn: false,
        occupants: {}
      }
    ];
  }

  function loadFleet() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.commanderOverrideIds)) {
        fleetState.commanderOverrideIds = parsed.commanderOverrideIds;
      }
    } catch (_) {}
  }

  function saveFleet() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        commanderOverrideIds: fleetState.commanderOverrideIds
      }));
    } catch (_) {}
  }

  function getCatalogSpec(catalogId) {
    return VEHICLES_CATALOG.find(v => v.id === catalogId) || VEHICLES_CATALOG[0];
  }

  function canDriveVehicle(catalogSpec, instanceId) {
    if (fleetState.commanderOverrideIds.includes(instanceId)) return true;
    return getRankIndex() >= (catalogSpec.minDriverRankIndex || 0);
  }

  function canOperateTurret(catalogSpec, instanceId) {
    if (!catalogSpec.hasTurret) return false;
    if (fleetState.commanderOverrideIds.includes(instanceId)) return true;
    return getRankIndex() >= (catalogSpec.minGunnerRankIndex || 0);
  }

  // Embarcar no veículo mais próximo ou pelo instanceId
  function boardVehicle(instanceId, preferredRole = 'AUTO', actorId = 'LOCAL_PLAYER') {
    const veh = fleetState.spawnedVehicles.find(v => v.instanceId === instanceId) || fleetState.spawnedVehicles[0];
    if (!veh || veh.hp <= 0) return { ok: false, reason: 'UNAVAILABLE' };

    const spec = getCatalogSpec(veh.catalogId);

    // Remove o ator de qualquer outro assento antes de embarcar
    disembarkVehicle(actorId, true);

    let assignedRole = 'PASSENGER';
    let assignedSeat = -1;

    const driverFree = !veh.occupants[0];
    const gunnerFree = spec.hasTurret && !veh.occupants[1];

    if ((preferredRole === 'AUTO' || preferredRole === 'DRIVER') && driverFree && canDriveVehicle(spec, veh.instanceId)) {
      assignedRole = 'DRIVER';
      assignedSeat = 0;
    } else if ((preferredRole === 'AUTO' || preferredRole === 'GUNNER') && gunnerFree && canOperateTurret(spec, veh.instanceId)) {
      assignedRole = 'GUNNER';
      assignedSeat = 1;
    } else {
      // Procura assento de carona livre (qualquer patente pode pegar carona!)
      const startPassengerIdx = spec.hasTurret ? 2 : 1;
      for (let s = startPassengerIdx; s < spec.seatsTotal; s++) {
        if (!veh.occupants[s]) {
          assignedSeat = s;
          assignedRole = 'PASSENGER';
          break;
        }
      }
    }

    if (assignedSeat === -1) {
      window.Play18Bus?.emit('ui:toast', { message: `${spec.name} lotado (${spec.seatsTotal} vagas)!` });
      return { ok: false, reason: 'FULL' };
    }

    veh.occupants[assignedSeat] = actorId;

    if (actorId === 'LOCAL_PLAYER') {
      fleetState.activeVehicleId = veh.instanceId;
      fleetState.activeSeatRole = assignedRole;

      const roleLabel = assignedRole === 'DRIVER'
        ? 'Motorista'
        : (assignedRole === 'GUNNER' ? 'Atirador da Torre .50' : `Carona (Assento ${assignedSeat + 1})`);

      window.Play18Bus?.emit('ui:toast', {
        message: `Embarcou: ${spec.name} • ${roleLabel}`
      });
    }

    emitFleetUpdate();
    return { ok: true, instanceId: veh.instanceId, role: assignedRole, seat: assignedSeat };
  }

  function disembarkVehicle(actorId = 'LOCAL_PLAYER', silent = false) {
    let leftVeh = null;
    fleetState.spawnedVehicles.forEach(veh => {
      Object.keys(veh.occupants).forEach(seatKey => {
        if (veh.occupants[seatKey] === actorId) {
          delete veh.occupants[seatKey];
          leftVeh = veh;
        }
      });
    });

    if (actorId === 'LOCAL_PLAYER') {
      const hadActive = Boolean(fleetState.activeVehicleId);
      fleetState.activeVehicleId = null;
      fleetState.activeSeatRole = null;
      if (hadActive && !silent && leftVeh) {
        const spec = getCatalogSpec(leftVeh.catalogId);
        window.Play18Bus?.emit('ui:toast', { message: `Desembarcou de ${spec.name}` });
      }
    }

    if (leftVeh) emitFleetUpdate();
  }

  // Construtor de malha 3D procedural realista (chamado pelo motor 3D quando Three.js estiver em cena)
  // Evita blocos quadrados genéricos: cria capô inclinado, para-lamas, rodas cilíndricas com pneu, grade frontal, cruz médica ou torre blindada
  function buildVehicleMesh3D(THREE, catalogId) {
    const spec = getCatalogSpec(catalogId);
    const root = new THREE.Group();
    const { width, height, length } = spec.visualSpec.dimensions;

    const mainColor = spec.id === 'humvee_med' ? 0x4a5d3f : (spec.id === 'afv_turret' ? 0x556347 : 0x4f5e3d);
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.45 });
    const bodyMat = new THREE.MeshStandardMaterial({ color: mainColor, roughness: 0.78, metalness: 0.18 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.22, metalness: 0.65 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.92, metalness: 0.05 });

    // Chassi inferior elevado (suspensão off-road militar)
    const underbody = new THREE.Mesh(new THREE.BoxGeometry(width * 0.82, 0.36, length * 0.92), darkMetal);
    underbody.position.y = 0.56;
    root.add(underbody);

    if (spec.id === 'bus_troop_6x6') {
      // Corpo alongado do Ônibus Militar 6x6 com frente chanfrada
      const cabinBody = new THREE.Mesh(new THREE.BoxGeometry(width, height * 0.62, length * 0.84), bodyMat);
      cabinBody.position.set(0, 1.62, -0.35);
      root.add(cabinBody);

      const hood = new THREE.Mesh(new THREE.BoxGeometry(width * 0.92, height * 0.34, length * 0.16), bodyMat);
      hood.position.set(0, 1.18, length * 0.41);
      root.add(hood);

      // Fileira de janelas laterais e para-brisa dividido
      const windshield = new THREE.Mesh(new THREE.BoxGeometry(width * 0.88, 0.56, 0.08), glassMat);
      windshield.position.set(0, 1.95, length * 0.33);
      root.add(windshield);

      for (let wz = -3.4; wz <= 2.2; wz += 0.95) {
        const sideWin = new THREE.Mesh(new THREE.BoxGeometry(width + 0.03, 0.52, 0.72), glassMat);
        sideWin.position.set(0, 1.96, wz);
        root.add(sideWin);
      }
    } else {
      // Cabine tática Humvee / VAMTAC com capô dianteiro e grade militar
      const rearBoxH = spec.id === 'humvee_med' ? height * 0.66 : height * 0.56;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(width, rearBoxH, length * 0.66), bodyMat);
      cabin.position.set(0, 0.72 + rearBoxH / 2, -length * 0.12);
      root.add(cabin);

      const hood = new THREE.Mesh(new THREE.BoxGeometry(width * 0.94, height * 0.34, length * 0.32), bodyMat);
      hood.position.set(0, 1.08, length * 0.33);
      root.add(hood);

      const windshield = new THREE.Mesh(new THREE.BoxGeometry(width * 0.86, 0.48, 0.08), glassMat);
      windshield.rotation.x = -0.22;
      windshield.position.set(0, 1.68, length * 0.18);
      root.add(windshield);

      // Quebra-mato frontal tubular
      const bullbar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.96, 0.42, 0.14), darkMetal);
      bullbar.position.set(0, 0.96, length * 0.50);
      root.add(bullbar);

      // Cruz vermelha médica na Ambulância Humvee
      if (spec.visualSpec.hasRedCross) {
        const whiteBack = new THREE.Mesh(
          new THREE.BoxGeometry(width + 0.03, 0.68, 0.68),
          new THREE.MeshBasicMaterial({ color: 0xf8fafc })
        );
        whiteBack.position.set(0, 1.62, -length * 0.22);
        root.add(whiteBack);

        const redMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });
        const crossV = new THREE.Mesh(new THREE.BoxGeometry(width + 0.05, 0.54, 0.18), redMat);
        crossV.position.copy(whiteBack.position);
        const crossH = new THREE.Mesh(new THREE.BoxGeometry(width + 0.05, 0.18, 0.54), redMat);
        crossH.position.copy(whiteBack.position);
        root.add(crossV, crossH);
      }

      // Torre giratória blindada .50 no VAMTAC
      if (spec.visualSpec.hasGunShieldTurret) {
        const turretPivot = new THREE.Group();
        turretPivot.name = 'turretPivot';
        turretPivot.position.set(0, 0.72 + rearBoxH + 0.25, -0.15);

        const shield = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.58, 0.68), bodyMat);
        shield.position.y = 0.26;
        turretPivot.add(shield);

        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.35, 8), darkMetal);
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(0, 0.34, 0.68);
        turretPivot.add(barrel);

        root.add(turretPivot);
      }
    }

    // Rodas robustas off-road com aro metálico central
    const r = spec.visualSpec.wheelRadius;
    const zPositions = spec.visualSpec.wheelCount === 6
      ? [length * 0.33, -length * 0.18, -length * 0.34]
      : [length * 0.32, -length * 0.31];

    zPositions.forEach(wz => {
      [-width * 0.48, width * 0.48].forEach(wx => {
        const wheelGroup = new THREE.Group();
        const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.36, 14), tireMat);
        tire.rotation.z = Math.PI / 2;
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.52, r * 0.52, 0.38, 10), darkMetal);
        rim.rotation.z = Math.PI / 2;
        wheelGroup.add(tire, rim);
        wheelGroup.position.set(wx, r, wz);
        root.add(wheelGroup);
      });
    });

    return root;
  }

  function authorizeVehicleByCommander(instanceId) {
    if (!fleetState.commanderOverrideIds.includes(instanceId)) {
      fleetState.commanderOverrideIds.push(instanceId);
      saveFleet();
      emitFleetUpdate();
      window.Play18Bus?.emit('ui:toast', { message: 'Ordem do Comando: condução liberada para o veículo!' });
    }
  }

  function emitFleetUpdate() {
    if (!window.Play18Bus) return;
    const snapshot = {
      catalog: VEHICLES_CATALOG,
      vehicles: fleetState.spawnedVehicles.map(v => ({ ...v, occupants: { ...v.occupants } })),
      activeVehicleId: fleetState.activeVehicleId,
      activeSeatRole: fleetState.activeSeatRole
    };
    window.Play18Bus.state.fleet = snapshot;
    window.Play18Bus.emit('fleet:updated', snapshot);
  }

  createInitialFleet();
  loadFleet();
  emitFleetUpdate();

  if (window.Play18Bus) {
    window.Play18Bus.on('fleet:board', ({ instanceId, preferredRole, actorId }) => {
      boardVehicle(instanceId, preferredRole, actorId);
    });
    window.Play18Bus.on('fleet:disembark', ({ actorId }) => {
      disembarkVehicle(actorId || 'LOCAL_PLAYER');
    });
    window.Play18Bus.on('fleet:commander_authorize', ({ instanceId }) => {
      authorizeVehicleByCommander(instanceId);
    });
    window.Play18Bus.on('voice:command', ({ command }) => {
      const cmd = String(command || '').toLowerCase();
      if (cmd.includes('ambulancia') || cmd.includes('ambulância') || cmd.includes('resgate medico')) {
        boardVehicle('veh_qg_med_01', 'AUTO', 'LOCAL_PLAYER');
      } else if (cmd.includes('blindado') || cmd.includes('torre')) {
        boardVehicle('veh_qg_afv_01', 'AUTO', 'LOCAL_PLAYER');
      } else if (cmd.includes('onibus') || cmd.includes('ônibus') || cmd.includes('comboio')) {
        boardVehicle('veh_qg_bus_01', 'AUTO', 'LOCAL_PLAYER');
      } else if (cmd.includes('desembarcar') || cmd.includes('sair do veiculo')) {
        disembarkVehicle('LOCAL_PLAYER');
      }
    });

    window.Play18Bus.registerModule(
      '04_frota_veiculos',
      '04 • 04_frota_veiculos.js (Ambulância Humvee, Blindado .50 & Ônibus 6x6)'
    );
  }

  window.Play18Fleet = {
    VEHICLES_CATALOG,
    boardVehicle,
    disembarkVehicle,
    authorizeVehicleByCommander,
    buildVehicleMesh3D,
    getState: () => ({
      activeVehicleId: fleetState.activeVehicleId,
      activeSeatRole: fleetState.activeSeatRole,
      vehicles: fleetState.spawnedVehicles
    })
  };
})();
