(() => {
  // Módulo 11: Reféns, Moradores Civis & Fauna Urbana Articulada (Travessa We 58 / Cidade Nova)
  // Integrado com:
  // - Módulo 05 (Esqueleto Articulado 3D para Reféns/Civis e Quadrúpedes Cão/Gato — zero estátuas duras)
  // - Módulo 04 (Embarque de reféns resgatados na Ambulância Humvee ou Ônibus 6x6)
  // - Módulo 08 (Colisão física da We 58, abrigo no Lote 1066 e zona segura do QG Sul)
  // - Módulo 02 (Bônus alto de Respeito por resgate/extração viva e penalidade severa por dano colateral)

  const STORAGE_KEY = 'play18_mod11_refens_fauna_v1';

  const HOSTAGE_ROSTER = [
    {
      id: 'hostage_1066_01',
      name: 'Dona Raimunda (Moradora)',
      skinHex: '#8d5524',
      x: -14.8,
      z: 14.2, // Próxima à casa do fundo do Lote 1066
      maxHp: 85,
      rewardRespect: 90,
      rewardBalance: 120,
      proportions: {
        heightScale: 0.93,
        shoulderScale: 0.92,
        torsoDepthScale: 1.02,
        limbThickness: 0.96,
        legLengthScale: 0.92
      }
    },
    {
      id: 'hostage_we58_02',
      name: 'Seu Carlos (Comerciante We 58)',
      skinHex: '#b87a4b',
      x: 3.2,
      z: -38.5, // Mantido refém perto do sobrado na Travessa We 58
      maxHp: 95,
      rewardRespect: 95,
      rewardBalance: 130,
      proportions: {
        heightScale: 0.99,
        shoulderScale: 1.04,
        torsoDepthScale: 1.08,
        limbThickness: 1.03,
        legLengthScale: 0.98
      }
    },
    {
      id: 'hostage_arterial_03',
      name: 'Jovem Lucas (Estudante)',
      skinHex: '#c68642',
      x: -2.4,
      z: -88.0, // Próximo ao cruzamento diagonal da Cidade Nova
      maxHp: 85,
      rewardRespect: 110,
      rewardBalance: 150,
      proportions: {
        heightScale: 0.96,
        shoulderScale: 0.90,
        torsoDepthScale: 0.90,
        limbThickness: 0.91,
        legLengthScale: 0.98
      }
    }
  ];

  const FAUNA_ROSTER = [
    {
      id: 'dog_caramelo_we58',
      species: 'DOG',
      name: 'Caramelo da We 58',
      coatHex: 0xc68636, // Vira-lata caramelo clássico brasileiro
      x: -4.2,
      z: 10.5, // Calçada em frente ao Lote 1066
      homeX: -4.2,
      homeZ: 10.5,
      roamRadius: 16.0,
      baseSpeed: 4.8,
      alertRadius: 22.0 // Late e avisa se houver inimigo escondido por perto!
    },
    {
      id: 'dog_k9_qg',
      species: 'DOG',
      name: 'Trovão (Cão de Guarda QG Sul)',
      coatHex: 0x3b2f26,
      x: -5.0,
      z: 104.0,
      homeX: -5.0,
      homeZ: 104.0,
      roamRadius: 12.0,
      baseSpeed: 5.4,
      alertRadius: 28.0
    },
    {
      id: 'cat_jardim_1066',
      species: 'CAT',
      name: 'Gato Rajado do Jardim',
      coatHex: 0x78716c,
      x: -8.6,
      z: 12.0, // Esgueirando-se perto do muro/jardim do 1066
      homeX: -9.5,
      homeZ: 13.5,
      roamRadius: 9.0,
      baseSpeed: 5.8,
      alertRadius: 0
    },
    {
      id: 'cat_calcada_we58',
      species: 'CAT',
      name: 'Gato Preto da Calçada',
      coatHex: 0x27272a,
      x: 5.1,
      z: -16.0,
      homeX: 5.1,
      homeZ: -18.0,
      roamRadius: 11.0,
      baseSpeed: 6.0,
      alertRadius: 0
    }
  ];

  const worldLifeState = {
    hostages: [],
    animals: [],
    rescuedTotal: 0,
    playerPos: { x: 0.8, z: 18.0, yaw: Math.PI, crouched: false },
    knownHostiles: [],
    gunfirePanicUntil: 0,
    threeGroup: null,
    lastEmitAt: 0
  };

  function loadLifeStats() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (typeof parsed.rescuedTotal === 'number') {
        worldLifeState.rescuedTotal = Math.max(0, parsed.rescuedTotal);
      }
    } catch (_) {}
  }

  function saveLifeStats() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        rescuedTotal: worldLifeState.rescuedTotal
      }));
    } catch (_) {}
  }

  function initHostagesAndFauna() {
    worldLifeState.hostages = HOSTAGE_ROSTER.map((h, idx) => ({
      ...h,
      hp: h.maxHp,
      status: 'CAPTIVE', // 'CAPTIVE' | 'FOLLOWING' | 'BOARDED' | 'EXTRACTED' | 'DOWN'
      boardedVehicleId: null,
      yaw: 0,
      crouched: true,
      isMoving: false,
      walkPhase: idx * 1.3,
      mouthOpenRatio: 0,
      speakingUntil: 0,
      rig3D: null
    }));

    worldLifeState.animals = FAUNA_ROSTER.map((a, idx) => ({
      ...a,
      yaw: idx * 0.8,
      goalX: a.homeX,
      goalZ: a.homeZ,
      state: 'ROAM', // 'ROAM' | 'FLEE_SHELTER' | 'BARK_ALERT' | 'FOLLOW_FRIENDLY'
      isMoving: false,
      walkPhase: idx * 1.7,
      nextDecisionAt: 0,
      lastBarkAt: 0,
      rig3D: null
    }));
  }

  // Instancia malhas 3D articuladas de Reféns, Cães e Gatos usando o Módulo 05
  function spawnHostagesAndFauna3D(THREE, parentScene) {
    if (!THREE || !parentScene || !window.Play18Skeleton?.buildArticulatedCharacter3D) return null;

    if (worldLifeState.threeGroup) {
      parentScene.remove(worldLifeState.threeGroup);
    }

    const group = new THREE.Group();
    group.name = 'hostages_and_fauna_3d';

    worldLifeState.hostages.forEach(h => {
      const rig = window.Play18Skeleton.buildArticulatedCharacter3D(THREE, {
        role: 'HOSTAGE',
        skinHex: h.skinHex,
        proportions: h.proportions
      });
      rig.root.position.set(h.x, 0, h.z);
      h.rig3D = rig;
      group.add(rig.root);
    });

    worldLifeState.animals.forEach(a => {
      const rig = window.Play18Skeleton.buildArticulatedCharacter3D(THREE, {
        role: a.species, // 'DOG' | 'CAT'
        coatHex: a.coatHex
      });
      rig.root.position.set(a.x, 0, a.z);
      a.rig3D = rig;
      group.add(rig.root);
    });

    worldLifeState.threeGroup = group;
    parentScene.add(group);
    return group;
  }

  // Liberta reféns próximos ao jogador (se não houver inimigo colado vigiando)
  function interactRescueNearby() {
    const px = worldLifeState.playerPos.x;
    const pz = worldLifeState.playerPos.z;
    let count = 0;

    worldLifeState.hostages.forEach(h => {
      if (h.status !== 'CAPTIVE') return;
      const dist = Math.hypot(h.x - px, h.z - pz);
      if (dist > 6.2) return;

      // Checa se existe hostil ativo muito próximo bloqueando o resgate
      const guardNear = worldLifeState.knownHostiles.some(
        e => e.hp > 0 && !e.surrendered && !e.arrested && Math.hypot(e.x - h.x, e.z - h.z) < 9.0
      );
      if (guardNear) {
        window.Play18Bus?.emit('ui:toast', {
          message: `Neutralize ou renda o guarda hostil antes de soltar ${h.name}!`
        });
        return;
      }

      h.status = 'FOLLOWING';
      h.crouched = false;
      h.speakingUntil = performance.now() + 1800;
      count++;

      window.Play18Bus?.emit('ui:toast', {
        message: `${h.name} libertado(a)! Escolte até a Ambulância/Ônibus ou QG Sul.`
      });
      window.Play18Bus?.emit('accessibility:speak', {
        text: `Muito obrigado! Estou indo atrás de você!`
      });
    });

    if (count > 0) emitLifeSnapshot();
    return count;
  }

  // Embarca reféns que estão seguindo o jogador na Ambulância Humvee ou Ônibus Militar mais próximo
  function boardFollowingHostagesIntoMedevac() {
    const fleet = window.Play18Fleet?.getState?.()?.vehicles || [];
    if (!fleet.length) return 0;

    let boardedCount = 0;
    worldLifeState.hostages.forEach(h => {
      if (h.status !== 'FOLLOWING') return;

      // Procura viatura aliada num raio de 9 metros do refém ou do jogador
      const nearVeh = fleet.find(v =>
        (v.catalogId === 'humvee_med' || v.catalogId === 'bus_troop_6x6') &&
        v.hp > 0 &&
        Math.hypot(v.x - h.x, v.z - h.z) <= 9.5
      );

      if (nearVeh) {
        const res = window.Play18Fleet?.boardVehicle?.(nearVeh.instanceId, 'PASSENGER', h.id);
        if (res && res.ok) {
          h.status = 'BOARDED';
          h.boardedVehicleId = nearVeh.instanceId;
          if (h.rig3D) h.rig3D.root.visible = false;
          boardedCount++;
        }
      }
    });

    if (boardedCount > 0) {
      window.Play18Bus?.emit('ui:toast', {
        message: `${boardedCount} refém(ns) embarcado(s) com segurança para evacuação!`
      });
      emitLifeSnapshot();
    }
    return boardedCount;
  }

  function completeHostageExtraction(h) {
    if (h.status === 'EXTRACTED') return;
    if (h.boardedVehicleId) {
      window.Play18Fleet?.disembarkVehicle?.(h.id, true);
    }
    h.status = 'EXTRACTED';
    if (h.rig3D) h.rig3D.root.visible = false;

    worldLifeState.rescuedTotal++;
    saveLifeStats();

    window.Play18Bus?.emit('profile:add_respect', { amount: h.rewardRespect });
    window.Play18Bus?.emit('profile:add_balance', { amount: h.rewardBalance });
    window.Play18Bus?.emit('hostage:extracted', {
      id: h.id,
      name: h.name,
      rescuedTotal: worldLifeState.rescuedTotal
    });
    window.Play18Bus?.emit('ui:toast', {
      message: `Resgate Concluído: ${h.name} a salvo no QG Sul! (+${h.rewardRespect} Respeito)`
    });
    emitLifeSnapshot();
  }

  // Penalidade tática caso fogo descuidado atinja um refém/civil
  function applyCollateralDamage(hostageId, damage) {
    const h = worldLifeState.hostages.find(item => item.id === hostageId);
    if (!h || h.status === 'EXTRACTED' || h.status === 'DOWN') return;

    h.hp = Math.max(0, h.hp - (Number(damage) || 15));
    if (h.hp <= 0) {
      h.status = 'DOWN';
      window.Play18Bus?.emit('profile:add_respect', { amount: -60 });
      window.Play18Bus?.emit('ui:toast', {
        message: `ALERTA DE CONDUTA: Baixa civil (${h.name})! -60 Respeito`
      });
    }
    emitLifeSnapshot();
  }

  // Tick principal de Reféns + Fauna Articulada (Cães e Gatos reagindo ao ambiente da We 58)
  function updateHostagesAndFaunaTick(dt = 0.016) {
    const now = performance.now();
    const player = worldLifeState.playerPos;
    const inPanic = now < worldLifeState.gunfirePanicUntil;
    const fleet = window.Play18Fleet?.getState?.()?.vehicles || [];

    // 1. Atualiza Reféns
    worldLifeState.hostages.forEach((h, idx) => {
      if (h.status === 'EXTRACTED' || h.status === 'DOWN') {
        if (h.status === 'DOWN' && h.rig3D) {
          h.rig3D.root.rotation.x = -Math.PI / 2.1;
          h.rig3D.root.position.y = 0.15;
        }
        return;
      }

      if (h.status === 'BOARDED' && h.boardedVehicleId) {
        const veh = fleet.find(v => v.instanceId === h.boardedVehicleId);
        if (veh) {
          h.x = veh.x;
          h.z = veh.z;
          // Se a Ambulância ou Ônibus chegou ao Pátio do QG Sul (Z >= 100), conclui extração!
          if (veh.z >= 100) {
            completeHostageExtraction(h);
          }
        }
        return;
      }

      if (h.status === 'CAPTIVE') {
        h.crouched = true;
        h.isMoving = false;
        if (h.rig3D) {
          window.Play18Skeleton?.updateCharacterAnimation3D?.(h.rig3D, {
            isMoving: false,
            isCrouching: true,
            mouthOpenRatio: 0
          }, dt);
          // Mãos unidas à frente como refém aguardando resgate
          h.rig3D.joints.leftArm.shoulderPivot.rotation.x = -0.65;
          h.rig3D.joints.leftArm.shoulderPivot.rotation.z = -0.35;
          h.rig3D.joints.rightArm.shoulderPivot.rotation.x = -0.65;
          h.rig3D.joints.rightArm.shoulderPivot.rotation.z = 0.35;
        }
        return;
      }

      // Status 'FOLLOWING': acompanha o jogador mantendo recuo seguro e abaixa se houver tiroteio
      const followOffsetZ = 1.9 + idx * 1.1;
      const targetX = player.x + (idx % 2 === 0 ? -0.8 : 0.8);
      const targetZ = player.z + Math.cos(player.yaw) * followOffsetZ;
      const dx = targetX - h.x;
      const dz = targetZ - h.z;
      const dist = Math.hypot(dx, dz);

      h.crouched = inPanic || Boolean(player.crouched);

      if (dist > 0.75) {
        h.isMoving = true;
        const speed = (h.crouched ? 4.3 : 6.1) * dt;
        const step = Math.min(dist, speed);
        const nx = h.x + (dx / dist) * step;
        const nz = h.z + (dz / dist) * step;

        if (window.Play18MapWe58?.resolveMapCollision) {
          const res = window.Play18MapWe58.resolveMapCollision(nx, nz, 0.44);
          h.x = res.x;
          h.z = res.z;
        } else {
          h.x = nx;
          h.z = nz;
        }
        h.yaw = Math.atan2(-dx, -dz);
        h.walkPhase += dt * 8.6;
      } else {
        h.isMoving = false;
      }

      // Chegou a pé com o operador na zona segura do Pátio do QG Sul
      if (h.z >= 102) {
        completeHostageExtraction(h);
        return;
      }

      const speaking = now < h.speakingUntil;
      h.mouthOpenRatio = speaking ? 0.32 : 0;

      if (h.rig3D) {
        h.rig3D.root.visible = true;
        h.rig3D.root.position.set(h.x, 0, h.z);
        h.rig3D.root.rotation.set(0, h.yaw, 0);
        window.Play18Skeleton?.updateCharacterAnimation3D?.(h.rig3D, {
          walkPhase: h.walkPhase,
          isMoving: h.isMoving,
          isCrouching: h.crouched,
          weaponGrip: 'UNARMED',
          mouthOpenRatio: h.mouthOpenRatio
        }, dt);
      }
    });

    // 2. Atualiza Fauna Urbana Articulada (Cães e Gatos na Travessa We 58)
    worldLifeState.animals.forEach(a => {
      // Cães podem farejar/alertar sobre inimigos escondidos por perto
      let threatNear = null;
      if (a.species === 'DOG' && a.alertRadius > 0) {
        threatNear = worldLifeState.knownHostiles.find(
          e => e.hp > 0 && !e.surrendered && !e.arrested && Math.hypot(e.x - a.x, e.z - a.z) <= a.alertRadius
        );
      }

      if (inPanic) {
        // Durante tiroteio intenso, cães e gatos correm para a calçada/jardim seguro longe do meio do asfalto
        a.state = 'FLEE_SHELTER';
        a.goalX = a.homeX < 0 ? -5.8 : 5.8;
        a.goalZ = a.homeZ;
      } else if (threatNear) {
        a.state = 'BARK_ALERT';
        a.yaw = Math.atan2(-(threatNear.x - a.x), -(threatNear.z - a.z));
        a.isMoving = false;
        if (now - a.lastBarkAt > 4800) {
          a.lastBarkAt = now;
          const angle = Math.atan2(a.x - player.x, a.z - player.z);
          window.Play18Bus?.emit('accessibility:sound_event', { angleRad: angle, type: 'STEP' });
          window.Play18Bus?.emit('fauna:dog_bark_alert', {
            dogName: a.name,
            enemyX: threatNear.x,
            enemyZ: threatNear.z
          });
          if (Math.hypot(player.x - a.x, player.z - a.z) < 26) {
            window.Play18Bus?.emit('ui:toast', {
              message: `🐕 ${a.name} está latindo firme na direção de uma ameaça!`
            });
          }
        }
      } else if (now >= a.nextDecisionAt) {
        a.state = 'ROAM';
        a.nextDecisionAt = now + 3200 + Math.random() * 2800;
        const ang = Math.random() * Math.PI * 2;
        const rad = Math.random() * a.roamRadius;
        // Mantém passeio prioritariamente nas calçadas/jardins da We 58
        a.goalX = Math.max(-13.5, Math.min(8.5, a.homeX + Math.cos(ang) * (rad * 0.35)));
        a.goalZ = a.homeZ + Math.sin(ang) * rad;
      }

      if (a.state !== 'BARK_ALERT') {
        const dx = a.goalX - a.x;
        const dz = a.goalZ - a.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.35) {
          a.isMoving = true;
          const spd = (a.state === 'FLEE_SHELTER' ? a.baseSpeed * 1.45 : a.baseSpeed * 0.55) * dt;
          const step = Math.min(d, spd);
          const nx = a.x + (dx / d) * step;
          const nz = a.z + (dz / d) * step;

          if (window.Play18MapWe58?.resolveMapCollision) {
            const res = window.Play18MapWe58.resolveMapCollision(nx, nz, 0.28);
            a.x = res.x;
            a.z = res.z;
          } else {
            a.x = nx;
            a.z = nz;
          }
          a.yaw = Math.atan2(dx, dz);
          a.walkPhase += dt * (a.state === 'FLEE_SHELTER' ? 14.0 : 8.5);
        } else {
          a.isMoving = false;
        }
      }

      if (a.rig3D) {
        a.rig3D.root.position.set(a.x, 0, a.z);
        a.rig3D.root.rotation.y = a.yaw;
        window.Play18Skeleton?.updateCharacterAnimation3D?.(a.rig3D, {
          walkPhase: a.walkPhase,
          isMoving: a.isMoving
        }, dt);
      }
    });

    if (now - worldLifeState.lastEmitAt > 400) {
      worldLifeState.lastEmitAt = now;
      emitLifeSnapshot();
    }
  }

  function emitLifeSnapshot() {
    if (!window.Play18Bus) return;
    const snapshot = {
      rescuedTotal: worldLifeState.rescuedTotal,
      hostages: worldLifeState.hostages.map(h => ({
        id: h.id,
        name: h.name,
        status: h.status,
        hp: h.hp,
        x: +h.x.toFixed(2),
        z: +h.z.toFixed(2)
      })),
      animals: worldLifeState.animals.map(a => ({
        id: a.id,
        species: a.species,
        name: a.name,
        state: a.state,
        x: +a.x.toFixed(2),
        z: +a.z.toFixed(2)
      }))
    };
    window.Play18Bus.state.lifeWe58 = snapshot;
    window.Play18Bus.emit('life:updated', snapshot);
  }

  loadLifeStats();
  initHostagesAndFauna();
  emitLifeSnapshot();

  if (window.Play18Bus) {
    window.Play18Bus.on('player:transform', ({ x, z, yaw, crouched }) => {
      if (typeof x === 'number') worldLifeState.playerPos.x = x;
      if (typeof z === 'number') worldLifeState.playerPos.z = z;
      if (typeof yaw === 'number') worldLifeState.playerPos.yaw = yaw;
      if (typeof crouched === 'boolean') worldLifeState.playerPos.crouched = crouched;
    });

    window.Play18Bus.on('enemies:updated', ({ hostiles }) => {
      if (Array.isArray(hostiles)) worldLifeState.knownHostiles = hostiles;
    });

    // Tiros assustam os animais de rua e fazem reféns abaixarem a cabeça
    window.Play18Bus.on('combat:weapon_fired', () => {
      worldLifeState.gunfirePanicUntil = performance.now() + 4500;
    });
    window.Play18Bus.on('combat:enemy_shot', () => {
      worldLifeState.gunfirePanicUntil = performance.now() + 4500;
    });

    window.Play18Bus.on('hostage:rescue_nearby', () => interactRescueNearby());
    window.Play18Bus.on('hostage:board_medevac', () => boardFollowingHostagesIntoMedevac());
    window.Play18Bus.on('combat:collateral_hit', ({ hostageId, damage }) => applyCollateralDamage(hostageId, damage));

    window.Play18Bus.on('voice:command', ({ command }) => {
      const cmd = String(command || '').toLowerCase();
      if (
        cmd.includes('libertar') ||
        cmd.includes('soltar refem') ||
        cmd.includes('soltar refém') ||
        cmd.includes('vem comigo') ||
        cmd.includes('resgatar')
      ) {
        interactRescueNearby();
      } else if (
        cmd.includes('embarcar refem') ||
        cmd.includes('embarcar refém') ||
        cmd.includes('evacuar') ||
        cmd.includes('macas')
      ) {
        boardFollowingHostagesIntoMedevac();
      } else if (cmd.includes('caramelo') || cmd.includes('cachorro')) {
        const dog = worldLifeState.animals.find(a => a.id === 'dog_caramelo_we58');
        if (dog) {
          dog.goalX = worldLifeState.playerPos.x - 1.2;
          dog.goalZ = worldLifeState.playerPos.z + 1.2;
          window.Play18Bus?.emit('ui:toast', { message: '🐕 Caramelo da We 58 veio abanando o rabo!' });
        }
      }
    });

    window.Play18Bus.registerModule(
      '11_refens_civis_fauna',
      '11 • 11_refens_civis_fauna.js (Resgate de Reféns, Evacuação & Cães/Gatos Articulados)'
    );
  }

  window.Play18HostagesFauna = {
    HOSTAGE_ROSTER,
    FAUNA_ROSTER,
    spawnHostagesAndFauna3D,
    interactRescueNearby,
    boardFollowingHostagesIntoMedevac,
    updateHostagesAndFaunaTick,
    getState: () => ({
      rescuedTotal: worldLifeState.rescuedTotal,
      hostages: worldLifeState.hostages,
      animals: worldLifeState.animals
    })
  };
})();
