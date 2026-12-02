(() => {
  // Módulo 09: IA de Pelotão Aliado (Comandados 01 Julius, 02 Falcão, 03 Sombra)
  // Formações táticas, busca real de cobertura na rua/carros/muros, fogo de supressão,
  // evacuação médica para a Ambulância Humvee e obediência direta por voz/rádio.

  const STORAGE_KEY = 'play18_mod09_pelotao_v1';

  const FORMATIONS = {
    WEDGE: {
      id: 'WEDGE',
      label: 'Cunha Tática (Padrão)',
      offsets: [
        { right: -1.8, back: 2.2 }, // 01 Julius (Flanco Esquerdo)
        { right: 1.8, back: 2.2 },  // 02 Falcão (Flanco Direito)
        { right: 0.0, back: 3.8 }   // 03 Sombra (Retaguarda / Sniper DMR)
      ]
    },
    LINE_ABREAST: {
      id: 'LINE_ABREAST',
      label: 'Linha de Assalto Urbano (We 58)',
      offsets: [
        { right: -2.4, back: 0.8 },
        { right: 2.4, back: 0.8 },
        { right: -1.1, back: 2.4 }
      ]
    },
    SINGLE_FILE: {
      id: 'SINGLE_FILE',
      label: 'Coluna Indiana (Passagem Estreita / Jardim)',
      offsets: [
        { right: 0.0, back: 1.8 },
        { right: 0.0, back: 3.4 },
        { right: 0.0, back: 5.0 }
      ]
    },
    PERIMETER_360: {
      id: 'PERIMETER_360',
      label: 'Defesa 360° (Proteção de Ponto / Extração)',
      offsets: [
        { right: -2.6, back: -1.2 },
        { right: 2.6, back: -1.2 },
        { right: 0.0, back: 2.8 }
      ]
    }
  };

  const SQUAD_ROSTER = [
    {
      unitCode: '01',
      callsign: 'Julius',
      specialty: 'ASSAULT_MEDIC',
      weaponId: 'rifle_assault',
      weaponGrip: 'TWO_HAND_RIFLE',
      skinHex: '#5c3a24',
      uniformId: 'jungle_multicam',
      maxHp: 120,
      moveSpeed: 6.4,
      engageRange: 95,
      burstDamage: 18,
      fireCooldownMs: 420,
      proportions: {
        heightScale: 1.05,
        shoulderScale: 1.14,
        torsoDepthScale: 1.10,
        limbThickness: 1.12,
        legLengthScale: 1.04
      }
    },
    {
      unitCode: '02',
      callsign: 'Falcão',
      specialty: 'BREACHER_SMG',
      weaponId: 'smg_compact',
      weaponGrip: 'TWO_HAND_COMPACT',
      skinHex: '#c68642',
      uniformId: 'jungle_multicam',
      maxHp: 110,
      moveSpeed: 6.9,
      engageRange: 78,
      burstDamage: 15,
      fireCooldownMs: 310,
      proportions: {
        heightScale: 0.99,
        shoulderScale: 1.02,
        torsoDepthScale: 0.98,
        limbThickness: 1.00,
        legLengthScale: 0.99
      }
    },
    {
      unitCode: '03',
      callsign: 'Sombra',
      specialty: 'DESIGNATED_MARKSMAN',
      weaponId: 'sniper_500',
      weaponGrip: 'TWO_HAND_LONG_SNIPER',
      skinHex: '#8d5524',
      uniformId: 'desert_recon',
      maxHp: 100,
      moveSpeed: 6.2,
      engageRange: 210,
      burstDamage: 46,
      fireCooldownMs: 980,
      proportions: {
        heightScale: 1.02,
        shoulderScale: 0.95,
        torsoDepthScale: 0.94,
        limbThickness: 0.95,
        legLengthScale: 1.03
      }
    }
  ];

  const squadState = {
    formationId: 'WEDGE',
    globalPosture: 'FOLLOW', // 'FOLLOW' | 'HOLD' | 'COVER' | 'SUPPRESS' | 'REGROUP' | 'BOARD_VEHICLE'
    units: [],
    leaderPos: { x: 0.8, z: 18.0, yaw: Math.PI, crouched: false },
    knownHostiles: [], // Alimentado pelo módulo 10 (IA Inimiga) via Play18Bus
    threeGroup: null
  };

  function initUnits() {
    squadState.units = SQUAD_ROSTER.map((spec, idx) => {
      const fOff = FORMATIONS.WEDGE.offsets[idx];
      return {
        ...spec,
        hp: spec.maxHp,
        downed: false,
        x: squadState.leaderPos.x + fOff.right,
        z: squadState.leaderPos.z + fOff.back,
        yaw: squadState.leaderPos.yaw,
        crouched: false,
        isMoving: false,
        isReloading: false,
        walkPhase: idx * 1.1,
        orderMode: 'FOLLOW', // Ordem individual pode sobrescrever a global
        holdPos: null,
        coverTarget: null,
        assignedVehicleId: null,
        lastShotAt: 0,
        mouthOpenRatio: 0,
        speakingUntil: 0,
        rig3D: null
      };
    });
  }

  function loadSquadPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.formationId && FORMATIONS[parsed.formationId]) {
        squadState.formationId = parsed.formationId;
      }
    } catch (_) {}
  }

  function saveSquadPrefs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        formationId: squadState.formationId
      }));
    } catch (_) {}
  }

  function radioReply(unit, phrase) {
    const now = performance.now();
    unit.speakingUntil = now + 1500;
    unit.mouthOpenRatio = 0.45;
    const msg = `[Rádio ${unit.unitCode} • ${unit.callsign}]: ${phrase}`;

    window.Play18Bus?.emit('ui:toast', { message: msg });
    window.Play18Bus?.emit('accessibility:speak', { text: `${unit.callsign}: ${phrase}` });
    window.Play18Bus?.emit('accessibility:sound_event', { angleRad: 0, type: 'RADIO' });
  }

  function setFormation(formationId) {
    if (!FORMATIONS[formationId]) return false;
    squadState.formationId = formationId;
    saveSquadPrefs();
    emitSquadUpdate();
    window.Play18Bus?.emit('ui:toast', {
      message: `Pelotão em formação: ${FORMATIONS[formationId].label}`
    });
    return true;
  }

  // Procura cobertura real próxima usando os colisores do Módulo 08 (carros na We 58, muros, postes largos)
  function findNearestCoverPoint(fromX, fromZ) {
    const mapMod = window.Play18MapWe58?.getState?.();
    if (!mapMod || !Array.isArray(mapMod.colliders) || !mapMod.colliders.length) {
      return { x: fromX + (fromX < 0 ? -1.5 : 1.5), z: fromZ + 0.8 };
    }

    let best = null;
    let bestDist = Infinity;

    for (let i = 0; i < mapMod.colliders.length; i++) {
      const c = mapMod.colliders[i];
      if (!c.active) continue;
      if (c.tag !== 'car_cover' && c.tag !== 'wall' && c.tag !== 'building') continue;

      const cx = (c.minX + c.maxX) * 0.5;
      const cz = (c.minZ + c.maxZ) * 0.5;
      const d = Math.hypot(cx - fromX, cz - fromZ);

      if (d < bestDist && d < 24) {
        bestDist = d;
        // Posiciona o soldado encostado na borda segura do obstáculo voltada para a calçada/abrigo
        const standX = fromX < cx ? c.minX - 0.72 : c.maxX + 0.72;
        const standZ = Math.max(c.minZ, Math.min(fromZ, c.maxZ));
        best = { x: standX, z: standZ };
      }
    }

    return best || { x: fromX, z: fromZ };
  }

  // Interpreta ordens individuais ("01 cobrir", "02 avançar") ou coletivas ("pelotão reagrupar", "embarcar")
  function issueOrder(targetUnit = 'ALL', rawOrder = '') {
    const cmd = String(rawOrder || '').toLowerCase();
    const targets = targetUnit === 'ALL'
      ? squadState.units
      : squadState.units.filter(u => u.unitCode === targetUnit || cmd.includes(u.callsign.toLowerCase()));

    if (!targets.length) return;

    if (cmd.includes('cunha')) {
      setFormation('WEDGE');
      radioReply(targets[0], 'Formação em cunha assumida, comando!');
      return;
    }
    if (cmd.includes('linha')) {
      setFormation('LINE_ABREAST');
      radioReply(targets[0], 'Linha tática aberta na travessa!');
      return;
    }
    if (cmd.includes('coluna') || cmd.includes('fila')) {
      setFormation('SINGLE_FILE');
      radioReply(targets[0], 'Coluna indiana formada!');
      return;
    }
    if (cmd.includes('perimetro') || cmd.includes('perímetro') || cmd.includes('360')) {
      setFormation('PERIMETER_360');
      radioReply(targets[0], 'Fechando perímetro 360 graus!');
      return;
    }

    targets.forEach((u, idx) => {
      if (cmd.includes('cobertura') || cmd.includes('cobrir') || cmd.includes('abrigo')) {
        u.orderMode = 'COVER';
        u.crouched = true;
        u.coverTarget = findNearestCoverPoint(u.x, u.z);
        if (idx === 0) radioReply(u, 'Buscando abrigo sólido e mantendo vigia!');
      } else if (cmd.includes('manter') || cmd.includes('ficar') || cmd.includes('segurar')) {
        u.orderMode = 'HOLD';
        u.holdPos = { x: u.x, z: u.z };
        u.crouched = true;
        if (idx === 0) radioReply(u, 'Posição travada, ninguém passa daqui!');
      } else if (cmd.includes('suprimir') || cmd.includes('supressao') || cmd.includes('supressão') || cmd.includes('fogo')) {
        u.orderMode = 'SUPPRESS';
        u.crouched = false;
        if (idx === 0) radioReply(u, 'Fogo de supressão pesado no setor!');
      } else if (cmd.includes('embarcar') || cmd.includes('entrar no veiculo') || cmd.includes('comboio')) {
        u.orderMode = 'BOARD_VEHICLE';
        const vehId = cmd.includes('ambulancia') || cmd.includes('ambulância')
          ? 'veh_qg_med_01'
          : (cmd.includes('blindado') ? 'veh_qg_afv_01' : 'veh_qg_bus_01');
        u.assignedVehicleId = vehId;
        window.Play18Fleet?.boardVehicle?.(vehId, 'PASSENGER', `ALLY_${u.unitCode}`);
        if (idx === 0) radioReply(u, 'Embarcando na viatura agora!');
      } else if (cmd.includes('desembarcar') || cmd.includes('sair')) {
        u.orderMode = 'FOLLOW';
        u.assignedVehicleId = null;
        window.Play18Fleet?.disembarkVehicle?.(`ALLY_${u.unitCode}`, true);
        if (idx === 0) radioReply(u, 'Tropa no chão, acompanhando o líder!');
      } else if (cmd.includes('curar') || cmd.includes('medico') || cmd.includes('médico') || cmd.includes('socorro')) {
        u.orderMode = 'FOLLOW';
        healLeaderOrDownedAlly(u);
      } else {
        // Default: REGROUP / FOLLOW
        u.orderMode = 'FOLLOW';
        u.crouched = squadState.leaderPos.crouched;
        u.coverTarget = null;
        u.holdPos = null;
        if (idx === 0) radioReply(u, 'Na sua cola, comandante!');
      }
    });

    emitSquadUpdate();
  }

  function healLeaderOrDownedAlly(medicUnit) {
    let revivedSomeone = false;
    squadState.units.forEach(ally => {
      if (ally.downed) {
        ally.downed = false;
        ally.hp = Math.round(ally.maxHp * 0.65);
        revivedSomeone = true;
      }
    });

    window.Play18Bus?.emit('squad:medic_heal_leader', { amount: 45, medic: medicUnit.callsign });
    radioReply(
      medicUnit,
      revivedSomeone
        ? 'Operador estabilizado em campo! Pronto pra seguir!'
        : 'Kit médico aplicado no líder!'
    );
  }

  // Constrói os 3 soldados articulados usando a Fábrica Unificada do Módulo 05 (zero blocos LEGO!)
  function spawnSquadMeshes3D(THREE, parentScene) {
    if (!THREE || !parentScene || !window.Play18Skeleton?.buildArticulatedCharacter3D) return null;

    if (squadState.threeGroup) {
      parentScene.remove(squadState.threeGroup);
    }

    const group = new THREE.Group();
    group.name = 'allied_squad_3d';

    squadState.units.forEach(u => {
      const rig = window.Play18Skeleton.buildArticulatedCharacter3D(THREE, {
        role: 'ALLY',
        skinHex: u.skinHex,
        uniformId: u.uniformId,
        proportions: u.proportions
      });
      rig.root.position.set(u.x, 0, u.z);
      rig.root.rotation.y = u.yaw;
      u.rig3D = rig;
      group.add(rig.root);
    });

    squadState.threeGroup = group;
    parentScene.add(group);
    return group;
  }

  // Tick de IA tática (executa movimentação suave, desvio de colisão We 58, engajamento de hostis e animação esquelética)
  function updateSquadTick(dt = 0.016) {
    const now = performance.now();
    const formation = FORMATIONS[squadState.formationId] || FORMATIONS.WEDGE;
    const leader = squadState.leaderPos;
    const sinY = Math.sin(leader.yaw);
    const cosY = Math.cos(leader.yaw);

    // Vetores relativos à direção para onde o jogador olha
    const fwdX = -sinY, fwdZ = -cosY;
    const rightX = cosY, rightZ = -sinY;

    squadState.units.forEach((u, idx) => {
      if (u.downed) {
        u.crouched = true;
        u.isMoving = false;
        if (u.rig3D) {
          window.Play18Skeleton?.updateCharacterAnimation3D?.(u.rig3D, {
            isMoving: false,
            isCrouching: true,
            mouthOpenRatio: 0
          }, dt);
        }
        return;
      }

      // Se estiver embarcado numa viatura (Módulo 04), oculta malha externa e acompanha coordenada do veículo
      if (u.orderMode === 'BOARD_VEHICLE' && u.assignedVehicleId) {
        const vehList = window.Play18Fleet?.getState?.()?.vehicles || [];
        const veh = vehList.find(v => v.instanceId === u.assignedVehicleId);
        if (veh) {
          u.x = veh.x;
          u.z = veh.z;
          if (u.rig3D) u.rig3D.root.visible = false;
          return;
        }
      }
      if (u.rig3D) u.rig3D.root.visible = true;

      // Calcula ponto-alvo conforme ordem tática ativa
      let targetX = u.x;
      let targetZ = u.z;

      if (u.orderMode === 'HOLD' && u.holdPos) {
        targetX = u.holdPos.x;
        targetZ = u.holdPos.z;
      } else if (u.orderMode === 'COVER' && u.coverTarget) {
        targetX = u.coverTarget.x;
        targetZ = u.coverTarget.z;
      } else {
        const off = formation.offsets[idx] || { right: 0, back: 2.5 };
        targetX = leader.x + rightX * off.right - fwdX * off.back;
        targetZ = leader.z + rightZ * off.right - fwdZ * off.back;
        u.crouched = Boolean(leader.crouched);
      }

      const dx = targetX - u.x;
      const dz = targetZ - u.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 0.42) {
        u.isMoving = true;
        const step = Math.min(dist, u.moveSpeed * (u.crouched ? 0.65 : 1.0) * dt);
        const nextX = u.x + (dx / dist) * step;
        const nextZ = u.z + (dz / dist) * step;

        if (window.Play18MapWe58?.resolveMapCollision) {
          const resolved = window.Play18MapWe58.resolveMapCollision(nextX, nextZ, 0.46);
          u.x = resolved.x;
          u.z = resolved.z;
        } else {
          u.x = nextX;
          u.z = nextZ;
        }
        u.yaw = Math.atan2(-dx, -dz);
        u.walkPhase += dt * 9.0;
      } else {
        u.isMoving = false;
        u.yaw = leader.yaw;
      }

      // Engajamento automático contra hostis vivos dentro do alcance da arma do aliado
      let nearestEnemy = null;
      let nearestEnemyDist = Infinity;
      for (let e = 0; e < squadState.knownHostiles.length; e++) {
        const host = squadState.knownHostiles[e];
        if (!host || host.hp <= 0 || host.surrendered) continue;
        const ed = Math.hypot(host.x - u.x, host.z - u.z);
        if (ed < u.engageRange && ed < nearestEnemyDist) {
          nearestEnemyDist = ed;
          nearestEnemy = host;
        }
      }

      if (nearestEnemy) {
        u.yaw = Math.atan2(-(nearestEnemy.x - u.x), -(nearestEnemy.z - u.z));
        const cooldown = u.orderMode === 'SUPPRESS' ? u.fireCooldownMs * 0.68 : u.fireCooldownMs;
        if (now - u.lastShotAt >= cooldown) {
          u.lastShotAt = now;
          window.Play18Bus?.emit('combat:ally_shot', {
            unitCode: u.unitCode,
            callsign: u.callsign,
            targetId: nearestEnemy.id,
            damage: u.burstDamage,
            distanceMeters: nearestEnemyDist
          });
        }
      }

      // Animação labial quando responde no rádio
      const speakingNow = now < u.speakingUntil;
      u.mouthOpenRatio = speakingNow ? (0.2 + Math.abs(Math.sin(now * 0.018)) * 0.45) : 0;

      if (u.rig3D) {
        u.rig3D.root.position.set(u.x, 0, u.z);
        u.rig3D.root.rotation.y = u.yaw;
        window.Play18Skeleton?.updateCharacterAnimation3D?.(u.rig3D, {
          walkPhase: u.walkPhase,
          isMoving: u.isMoving,
          isCrouching: u.crouched,
          isReloading: u.isReloading,
          weaponGrip: u.weaponGrip,
          mouthOpenRatio: u.mouthOpenRatio
        }, dt);
      }
    });
  }

  function emitSquadUpdate() {
    if (!window.Play18Bus) return;
    const snapshot = {
      formationId: squadState.formationId,
      formationLabel: FORMATIONS[squadState.formationId]?.label || '',
      units: squadState.units.map(u => ({
        unitCode: u.unitCode,
        callsign: u.callsign,
        specialty: u.specialty,
        hp: u.hp,
        maxHp: u.maxHp,
        downed: u.downed,
        x: +u.x.toFixed(2),
        z: +u.z.toFixed(2),
        crouched: u.crouched,
        orderMode: u.orderMode
      }))
    };
    window.Play18Bus.state.squad = snapshot;
    window.Play18Bus.emit('squad:updated', snapshot);
  }

  initUnits();
  loadSquadPrefs();
  emitSquadUpdate();

  if (window.Play18Bus) {
    window.Play18Bus.on('player:transform', ({ x, z, yaw, crouched }) => {
      if (typeof x === 'number') squadState.leaderPos.x = x;
      if (typeof z === 'number') squadState.leaderPos.z = z;
      if (typeof yaw === 'number') squadState.leaderPos.yaw = yaw;
      if (typeof crouched === 'boolean') squadState.leaderPos.crouched = crouched;
    });

    window.Play18Bus.on('enemies:updated', ({ hostiles }) => {
      if (Array.isArray(hostiles)) {
        squadState.knownHostiles = hostiles;
      }
    });

    window.Play18Bus.on('squad:order', ({ targetUnit, rawOrder }) => {
      issueOrder(targetUnit || 'ALL', rawOrder || '');
    });

    window.Play18Bus.on('squad:set_formation', ({ formationId }) => {
      setFormation(formationId);
    });

    window.Play18Bus.on('voice:command', ({ command }) => {
      const cmd = String(command || '').toLowerCase();
      if (
        cmd.includes('pelotao') ||
        cmd.includes('pelotão') ||
        cmd.includes('esquadrao') ||
        cmd.includes('esquadrão') ||
        cmd.includes('reagrupar') ||
        cmd.includes('formacao') ||
        cmd.includes('formação')
      ) {
        issueOrder('ALL', cmd);
      }
    });

    window.Play18Bus.registerModule(
      '09_ia_pelotao_aliado',
      '09 • 09_ia_pelotao_aliado.js (IA Tática 01 Julius, 02 Falcão & 03 Sombra)'
    );
  }

  window.Play18SquadAI = {
    FORMATIONS,
    SQUAD_ROSTER,
    setFormation,
    issueOrder,
    spawnSquadMeshes3D,
    updateSquadTick,
    getState: () => ({
      formationId: squadState.formationId,
      units: squadState.units
    })
  };
})();
