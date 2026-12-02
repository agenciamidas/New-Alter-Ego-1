(() => {
  // Módulo 10: IA Inimiga Tática (Patrulha, Emboscada no Mato/Esquinas, Flanqueio, Supressão & Rendição)
  // Integrado com:
  // - Módulo 05 (Fábrica Esquelética Articulada 3D — zero blocos quadrados)
  // - Módulo 08 (Colisores físicos e zonas de camuflagem da Travessa We 58 / Cidade Nova)
  // - Módulo 09 (Pelotão Aliado — troca de tiros, supressão mútua e alerta tático)
  // - Módulo 02 (Recompensas de Respeito e Saldo por neutralização ou captura limpa)

  const STORAGE_KEY = 'play18_mod10_inimigos_v1';

  const ENEMY_ARCHETYPES = {
    SCOUT_SMG: {
      id: 'SCOUT_SMG',
      label: 'Batedor Urbano (SMG)',
      maxHp: 85,
      moveSpeed: 6.1,
      sightRange: 72,
      engageRange: 54,
      burstDamage: 11,
      fireCooldownMs: 480,
      weaponGrip: 'TWO_HAND_COMPACT',
      moraleThreshold: 0.28, // Mais propenso a se render se cercado/ferido
      respectRewardKill: 18,
      respectRewardArrest: 32,
      skinHex: '#b87a4b',
      proportions: {
        heightScale: 0.98,
        shoulderScale: 0.98,
        torsoDepthScale: 0.96,
        limbThickness: 0.97,
        legLengthScale: 0.99
      }
    },
    ASSAULT_RIFLE: {
      id: 'ASSAULT_RIFLE',
      label: 'Operador Hostil (Fuzil)',
      maxHp: 115,
      moveSpeed: 5.5,
      sightRange: 96,
      engageRange: 78,
      burstDamage: 16,
      fireCooldownMs: 560,
      weaponGrip: 'TWO_HAND_RIFLE',
      moraleThreshold: 0.20,
      respectRewardKill: 26,
      respectRewardArrest: 45,
      skinHex: '#7a4b2a',
      proportions: {
        heightScale: 1.02,
        shoulderScale: 1.08,
        torsoDepthScale: 1.05,
        limbThickness: 1.06,
        legLengthScale: 1.01
      }
    },
    AMBUSHER_MARKSMAN: {
      id: 'AMBUSHER_MARKSMAN',
      label: 'Atirador de Tocaia (DMR)',
      maxHp: 95,
      moveSpeed: 5.0,
      sightRange: 145,
      engageRange: 130,
      burstDamage: 32,
      fireCooldownMs: 1250,
      weaponGrip: 'TWO_HAND_LONG_SNIPER',
      moraleThreshold: 0.24,
      respectRewardKill: 35,
      respectRewardArrest: 58,
      skinHex: '#c98b5b',
      proportions: {
        heightScale: 1.01,
        shoulderScale: 0.95,
        torsoDepthScale: 0.94,
        limbThickness: 0.94,
        legLengthScale: 1.02
      }
    },
    HEAVY_ENFORCER: {
      id: 'HEAVY_ENFORCER',
      label: 'Blindado de Contenção (LMG)',
      maxHp: 175,
      moveSpeed: 4.4,
      sightRange: 88,
      engageRange: 70,
      burstDamage: 22,
      fireCooldownMs: 390,
      weaponGrip: 'TWO_HAND_HEAVY',
      moraleThreshold: 0.10,
      respectRewardKill: 48,
      respectRewardArrest: 75,
      skinHex: '#593720',
      proportions: {
        heightScale: 1.06,
        shoulderScale: 1.18,
        torsoDepthScale: 1.16,
        limbThickness: 1.16,
        legLengthScale: 1.03
      }
    }
  };

  const enemyState = {
    difficulty: 'TACTICAL', // 'ACCESSIBLE' | 'TACTICAL' | 'ELITE'
    alertLevel: 'CALM',     // 'CALM' | 'SUSPICIOUS' | 'COMBAT'
    hostiles: [],
    playerRef: { x: 0.8, z: 18.0, yaw: Math.PI, crouched: false, stealthFactor: 0 },
    squadUnitsRef: [],
    threeGroup: null,
    lastBroadcastAt: 0
  };

  function loadEnemyPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.difficulty) enemyState.difficulty = parsed.difficulty;
    } catch (_) {}
  }

  function saveEnemyPrefs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        difficulty: enemyState.difficulty
      }));
    } catch (_) {}
  }

  // Gera patrulhas e tocaias padrão ao longo da Travessa We 58 e Cruzamento Arterial da Cidade Nova
  // Nota: Mantém distância segura do Pátio do QG Sul (Z > 95) para nunca atirar na base inicial!
  function spawnDefaultWe58Hostiles() {
    const layout = [
      {
        id: 'hostile_we58_01',
        archetype: 'SCOUT_SMG',
        x: 2.6,
        z: -12.0,
        patrolA: { x: 2.6, z: -8.0 },
        patrolB: { x: 2.6, z: -28.0 },
        initialState: 'PATROL'
      },
      {
        id: 'hostile_we58_02',
        archetype: 'ASSAULT_RIFLE',
        x: -3.2,
        z: -34.0,
        patrolA: { x: -3.2, z: -26.0 },
        patrolB: { x: -3.2, z: -48.0 },
        initialState: 'PATROL'
      },
      {
        id: 'hostile_we58_03',
        archetype: 'AMBUSHER_MARKSMAN',
        x: 3.4,
        z: -62.0,
        patrolA: { x: 3.4, z: -62.0 },
        patrolB: { x: -2.8, z: -66.0 },
        initialState: 'AMBUSH' // Escondido agachado vigiando o corredor longo da travessa
      },
      {
        id: 'hostile_we58_04',
        archetype: 'ASSAULT_RIFLE',
        x: -2.9,
        z: -84.0,
        patrolA: { x: -2.9, z: -76.0 },
        patrolB: { x: 3.1, z: -92.0 },
        initialState: 'PATROL'
      },
      {
        id: 'hostile_we58_05',
        archetype: 'HEAVY_ENFORCER',
        x: 0.5,
        z: -106.0,
        patrolA: { x: -4.0, z: -104.0 },
        patrolB: { x: 6.0, z: -110.0 },
        initialState: 'PATROL' // Guardando o cruzamento diagonal da Cidade Nova
      }
    ];

    enemyState.hostiles = layout.map((cfg, idx) => {
      const spec = ENEMY_ARCHETYPES[cfg.archetype] || ENEMY_ARCHETYPES.SCOUT_SMG;
      return {
        id: cfg.id,
        archetype: spec.id,
        label: spec.label,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        x: cfg.x,
        z: cfg.z,
        yaw: 0,
        crouched: cfg.initialState === 'AMBUSH',
        isMoving: false,
        isReloading: false,
        surrendered: false,
        arrested: false,
        aiState: cfg.initialState, // 'PATROL' | 'AMBUSH' | 'ALERT' | 'COVER' | 'FLANK' | 'SUPPRESSED' | 'SURRENDERED' | 'DOWN'
        patrolA: cfg.patrolA,
        patrolB: cfg.patrolB,
        patrolToB: true,
        coverGoal: null,
        flankSide: idx % 2 === 0 ? 1 : -1,
        suppressionMeter: 0,
        lastShotAt: 0,
        walkPhase: idx * 0.9,
        spec,
        rig3D: null
      };
    });

    enemyState.alertLevel = 'CALM';
    broadcastHostilesSnapshot();
  }

  // Checa linha de visada contra prédios e muros do Módulo 08 (impede tiro ou visão varando parede!)
  function hasClearLineOfSight(x1, z1, x2, z2) {
    const mapMod = window.Play18MapWe58?.getState?.();
    if (!mapMod || !Array.isArray(mapMod.colliders)) return true;

    const steps = 10;
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const px = x1 + (x2 - x1) * t;
      const pz = z1 + (z2 - z1) * t;

      for (let i = 0; i < mapMod.colliders.length; i++) {
        const c = mapMod.colliders[i];
        if (!c.active || !c.blocksSight) continue;
        if (px >= c.minX && px <= c.maxX && pz >= c.minZ && pz <= c.maxZ) {
          return false;
        }
      }
    }
    return true;
  }

  function findTacticalCoverNear(x, z, threatX, threatZ) {
    const mapMod = window.Play18MapWe58?.getState?.();
    if (!mapMod || !Array.isArray(mapMod.colliders)) {
      return { x: x + (x < 0 ? -1.4 : 1.4), z: z - 1.5 };
    }

    let best = null;
    let bestDist = Infinity;

    for (let i = 0; i < mapMod.colliders.length; i++) {
      const c = mapMod.colliders[i];
      if (!c.active) continue;
      if (c.tag !== 'car_cover' && c.tag !== 'wall' && c.tag !== 'pole') continue;

      const cx = (c.minX + c.maxX) * 0.5;
      const cz = (c.minZ + c.maxZ) * 0.5;
      const d = Math.hypot(cx - x, cz - z);
      if (d < bestDist && d < 22) {
        bestDist = d;
        // Fica do lado oposto à ameaça (atrás do carro ou muro)
        const dirZ = cz <= threatZ ? -0.85 : 0.85;
        best = {
          x: Math.max(-5.2, Math.min(5.2, cx)),
          z: cz + dirZ * ((c.maxZ - c.minZ) * 0.5 + 0.65)
        };
      }
    }
    return best || { x, z: z - 2.0 };
  }

  // Constrói os bots inimigos articulados em 3D usando a fábrica do Módulo 05
  function spawnEnemiesMeshes3D(THREE, parentScene) {
    if (!THREE || !parentScene || !window.Play18Skeleton?.buildArticulatedCharacter3D) return null;

    if (enemyState.threeGroup) {
      parentScene.remove(enemyState.threeGroup);
    }

    const group = new THREE.Group();
    group.name = 'tactical_enemies_3d';

    enemyState.hostiles.forEach(h => {
      const rig = window.Play18Skeleton.buildArticulatedCharacter3D(THREE, {
        role: 'ENEMY',
        skinHex: h.spec.skinHex,
        proportions: h.spec.proportions
      });
      rig.root.position.set(h.x, 0, h.z);
      rig.root.rotation.y = h.yaw;
      h.rig3D = rig;
      group.add(rig.root);
    });

    enemyState.threeGroup = group;
    parentScene.add(group);
    return group;
  }

  // Recebe dano vindo do Player (Módulo 03/13) ou do Pelotão Aliado (Módulo 09)
  function applyDamageToEnemy(targetId, damageAmount, meta = {}) {
    const h = enemyState.hostiles.find(e => e.id === targetId);
    if (!h || h.hp <= 0 || h.arrested) return false;

    const dmg = Math.max(1, Number(damageAmount) || 10);
    h.hp = Math.max(0, h.hp - dmg);
    h.suppressionMeter = Math.min(100, h.suppressionMeter + 38);
    enemyState.alertLevel = 'COMBAT';

    if (h.hp <= 0) {
      h.aiState = 'DOWN';
      h.crouched = true;
      h.isMoving = false;
      window.Play18Bus?.emit('profile:add_respect', { amount: h.spec.respectRewardKill });
      window.Play18Bus?.emit('profile:add_balance', { amount: 25 });
      window.Play18Bus?.emit('enemy:neutralized', { id: h.id, label: h.label, method: 'LETHAL', by: meta.by || 'PLAYER' });
      window.Play18Bus?.emit('ui:toast', { message: `Hostil neutralizado: ${h.label} (+${h.spec.respectRewardKill} Respeito)` });
      broadcastHostilesSnapshot();
      return true;
    }

    // Verifica quebra de moral -> Rendição tática realista!
    const hpRatio = h.hp / h.maxHp;
    if (!h.surrendered && hpRatio <= h.spec.moraleThreshold && h.suppressionMeter >= 55) {
      triggerEnemySurrender(h);
    } else if (h.aiState === 'PATROL' || h.aiState === 'AMBUSH') {
      h.aiState = 'COVER';
      h.coverGoal = findTacticalCoverNear(h.x, h.z, enemyState.playerRef.x, enemyState.playerRef.z);
    }

    broadcastHostilesSnapshot();
    return true;
  }

  function triggerEnemySurrender(h) {
    h.surrendered = true;
    h.aiState = 'SURRENDERED';
    h.crouched = true;
    h.isMoving = false;
    window.Play18Bus?.emit('ui:toast', {
      message: `${h.label} largou a arma e se rendeu! Aproxime-se ou diga "Render / Prender".`
    });
    broadcastHostilesSnapshot();
  }

  // Intimidação por voz ("Parado!", "Renda-se!", "Larga a arma!") ou contenção de rendido próximo
  function intimidateOrArrestNearby(playerX, playerZ) {
    let acted = false;
    enemyState.hostiles.forEach(h => {
      if (h.hp <= 0 || h.arrested) return;
      const dist = Math.hypot(h.x - playerX, h.z - playerZ);

      if (h.surrendered && dist <= 6.5) {
        h.arrested = true;
        if (h.rig3D) h.rig3D.root.visible = false;
        window.Play18Bus?.emit('profile:add_respect', { amount: h.spec.respectRewardArrest });
        window.Play18Bus?.emit('profile:add_balance', { amount: 50 });
        window.Play18Bus?.emit('enemy:neutralized', { id: h.id, label: h.label, method: 'ARREST' });
        window.Play18Bus?.emit('ui:toast', {
          message: `Captura limpa realizada! (+${h.spec.respectRewardArrest} Respeito)`
        });
        acted = true;
      } else if (!h.surrendered && dist <= 16.0 && (h.hp / h.maxHp <= 0.55 || h.suppressionMeter >= 45)) {
        triggerEnemySurrender(h);
        acted = true;
      }
    });

    if (acted) broadcastHostilesSnapshot();
    return acted;
  }

  // Tick principal da IA Inimiga (leve para celular: trigonometria pura + raycast discreto de 10 amostras)
  function updateEnemiesTick(dt = 0.016) {
    const now = performance.now();
    const player = enemyState.playerRef;

    // Camuflagem real do jogador no jardim/mato do Lote 1066 (Módulo 08) reduz alcance de detecção inimiga!
    const mapStealth = window.Play18MapWe58?.getConcealmentAt?.(player.x, player.z) || 0;
    const stanceStealth = player.crouched ? 0.22 : 0;
    const totalStealth = Math.min(0.85, mapStealth + stanceStealth);

    const diffFireMult = enemyState.difficulty === 'ACCESSIBLE'
      ? 1.45
      : (enemyState.difficulty === 'ELITE' ? 0.82 : 1.0);

    enemyState.hostiles.forEach(h => {
      if (h.hp <= 0 || h.arrested) {
        if (h.rig3D && h.hp <= 0) {
          h.rig3D.root.rotation.x = -Math.PI / 2.1; // Queda no solo
          h.rig3D.root.position.y = 0.16;
        }
        return;
      }

      if (h.surrendered) {
        if (h.rig3D) {
          window.Play18Skeleton?.updateCharacterAnimation3D?.(h.rig3D, {
            isMoving: false,
            isCrouching: true,
            weaponGrip: 'SURRENDER_HANDS_UP'
          }, dt);
          // Levanta os dois braços em rendição
          h.rig3D.joints.leftArm.shoulderPivot.rotation.x = -2.5;
          h.rig3D.joints.rightArm.shoulderPivot.rotation.x = -2.5;
        }
        return;
      }

      h.suppressionMeter = Math.max(0, h.suppressionMeter - dt * 12);

      // Escolhe o alvo mais próximo visível (Jogador ou um dos 3 soldados aliados do Módulo 09)
      let target = { id: 'LOCAL_PLAYER', x: player.x, z: player.z, isPlayer: true };
      let distToTarget = Math.hypot(player.x - h.x, player.z - h.z);
      const effectiveSight = h.spec.sightRange * (1 - totalStealth * 0.65);

      let canSeeTarget = distToTarget <= effectiveSight && hasClearLineOfSight(h.x, h.z, player.x, player.z);

      // Checa também unidades do Pelotão Aliado
      for (let i = 0; i < enemyState.squadUnitsRef.length; i++) {
        const ally = enemyState.squadUnitsRef[i];
        if (!ally || ally.downed) continue;
        const dAlly = Math.hypot(ally.x - h.x, ally.z - h.z);
        if (dAlly < distToTarget && dAlly <= h.spec.sightRange && hasClearLineOfSight(h.x, h.z, ally.x, ally.z)) {
          target = { id: `ALLY_${ally.unitCode}`, unitCode: ally.unitCode, x: ally.x, z: ally.z, isPlayer: false };
          distToTarget = dAlly;
          canSeeTarget = true;
        }
      }

      if (canSeeTarget && (h.aiState === 'PATROL' || h.aiState === 'AMBUSH')) {
        enemyState.alertLevel = 'COMBAT';
        h.aiState = h.suppressionMeter > 40 ? 'COVER' : 'FLANK';
        h.coverGoal = findTacticalCoverNear(h.x, h.z, target.x, target.z);
      }

      // Máquina de estados de movimento
      let goalX = h.x;
      let goalZ = h.z;
      let speedMult = 1.0;

      if (h.aiState === 'PATROL') {
        const wp = h.patrolToB ? h.patrolB : h.patrolA;
        goalX = wp.x;
        goalZ = wp.z;
        speedMult = 0.52;
        h.crouched = false;
        if (Math.hypot(goalX - h.x, goalZ - h.z) < 0.65) {
          h.patrolToB = !h.patrolToB;
        }
      } else if (h.aiState === 'AMBUSH') {
        h.crouched = true;
        speedMult = 0;
      } else if (h.aiState === 'COVER' || h.suppressionMeter > 50) {
        if (!h.coverGoal) h.coverGoal = findTacticalCoverNear(h.x, h.z, target.x, target.z);
        goalX = h.coverGoal.x;
        goalZ = h.coverGoal.z;
        h.crouched = true;
        speedMult = 0.85;
      } else if (h.aiState === 'FLANK') {
        // Flanqueia pelas calçadas laterais da Travessa We 58 mantendo distância de tiro
        const desiredZ = target.z - 18;
        goalX = h.flankSide * 3.8;
        goalZ = desiredZ;
        h.crouched = distToTarget < 28;
        speedMult = 0.92;
      }

      const dx = goalX - h.x;
      const dz = goalZ - h.z;
      const moveDist = Math.hypot(dx, dz);

      if (moveDist > 0.45 && speedMult > 0) {
        h.isMoving = true;
        const step = Math.min(moveDist, h.spec.moveSpeed * speedMult * dt);
        const nx = h.x + (dx / moveDist) * step;
        const nz = h.z + (dz / moveDist) * step;

        if (window.Play18MapWe58?.resolveMapCollision) {
          const res = window.Play18MapWe58.resolveMapCollision(nx, nz, 0.46);
          h.x = res.x;
          h.z = res.z;
        } else {
          h.x = nx;
          h.z = nz;
        }
        h.yaw = Math.atan2(-dx, -dz);
        h.walkPhase += dt * 8.2;
      } else {
        h.isMoving = false;
      }

      // Disparo tático quando vê o alvo dentro do alcance efetivo
      if (canSeeTarget && distToTarget <= h.spec.engageRange) {
        h.yaw = Math.atan2(-(target.x - h.x), -(target.z - h.z));
        const cd = h.spec.fireCooldownMs * diffFireMult;
        if (now - h.lastShotAt >= cd) {
          h.lastShotAt = now;
          const angleFromPlayer = Math.atan2(h.x - player.x, h.z - player.z);
          window.Play18Bus?.emit('accessibility:sound_event', { angleRad: angleFromPlayer, type: 'SHOT' });
          window.Play18Bus?.emit('combat:enemy_shot', {
            enemyId: h.id,
            enemyLabel: h.label,
            targetId: target.id,
            isPlayerTarget: target.isPlayer,
            damage: h.spec.burstDamage,
            distanceMeters: distToTarget,
            originX: h.x,
            originZ: h.z
          });
        }
      }

      if (h.rig3D) {
        h.rig3D.root.position.set(h.x, 0, h.z);
        h.rig3D.root.rotation.set(0, h.yaw, 0);
        window.Play18Skeleton?.updateCharacterAnimation3D?.(h.rig3D, {
          walkPhase: h.walkPhase,
          isMoving: h.isMoving,
          isCrouching: h.crouched,
          weaponGrip: h.spec.weaponGrip,
          mouthOpenRatio: 0
        }, dt);
      }
    });

    if (now - enemyState.lastBroadcastAt > 260) {
      enemyState.lastBroadcastAt = now;
      broadcastHostilesSnapshot();
    }
  }

  function broadcastHostilesSnapshot() {
    if (!window.Play18Bus) return;
    const list = enemyState.hostiles.map(h => ({
      id: h.id,
      archetype: h.archetype,
      label: h.label,
      hp: h.hp,
      maxHp: h.maxHp,
      x: +h.x.toFixed(2),
      z: +h.z.toFixed(2),
      crouched: h.crouched,
      surrendered: h.surrendered,
      arrested: h.arrested,
      aiState: h.aiState
    }));

    window.Play18Bus.state.enemies = {
      alertLevel: enemyState.alertLevel,
      difficulty: enemyState.difficulty,
      hostiles: list
    };
    window.Play18Bus.emit('enemies:updated', {
      alertLevel: enemyState.alertLevel,
      hostiles: list
    });
  }

  loadEnemyPrefs();
  spawnDefaultWe58Hostiles();

  if (window.Play18Bus) {
    window.Play18Bus.on('player:transform', ({ x, z, yaw, crouched }) => {
      if (typeof x === 'number') enemyState.playerRef.x = x;
      if (typeof z === 'number') enemyState.playerRef.z = z;
      if (typeof yaw === 'number') enemyState.playerRef.yaw = yaw;
      if (typeof crouched === 'boolean') enemyState.playerRef.crouched = crouched;
    });

    window.Play18Bus.on('squad:updated', ({ units }) => {
      if (Array.isArray(units)) enemyState.squadUnitsRef = units;
    });

    window.Play18Bus.on('combat:ally_shot', ({ targetId, damage, callsign }) => {
      applyDamageToEnemy(targetId, damage, { by: callsign || 'ALLY' });
    });

    window.Play18Bus.on('combat:damage_enemy', ({ targetId, damage, by }) => {
      applyDamageToEnemy(targetId, damage, { by: by || 'PLAYER' });
    });

    window.Play18Bus.on('combat:weapon_fired', ({ damage, maxRangeMeters }) => {
      // Suprime inimigos próximos à linha de tiro do jogador
      enemyState.hostiles.forEach(h => {
        if (h.hp <= 0 || h.surrendered) return;
        const d = Math.hypot(h.x - enemyState.playerRef.x, h.z - enemyState.playerRef.z);
        if (d <= (maxRangeMeters || 120)) {
          h.suppressionMeter = Math.min(100, h.suppressionMeter + 22);
        }
      });
    });

    window.Play18Bus.on('enemies:reset_sector', () => {
      spawnDefaultWe58Hostiles();
    });

    window.Play18Bus.on('voice:command', ({ command }) => {
      const cmd = String(command || '').toLowerCase();
      if (
        cmd.includes('renda') ||
        cmd.includes('render') ||
        cmd.includes('parado') ||
        cmd.includes('larga a arma') ||
        cmd.includes('prender')
      ) {
        intimidateOrArrestNearby(enemyState.playerRef.x, enemyState.playerRef.z);
      }
    });

    window.Play18Bus.registerModule(
      '10_ia_inimigos_taticos',
      '10 • 10_ia_inimigos_taticos.js (Patrulha, Tocaia We 58, Flanqueio & Rendição)'
    );
  }

  window.Play18EnemyAI = {
    ENEMY_ARCHETYPES,
    spawnDefaultWe58Hostiles,
    spawnEnemiesMeshes3D,
    applyDamageToEnemy,
    intimidateOrArrestNearby,
    updateEnemiesTick,
    getState: () => ({
      alertLevel: enemyState.alertLevel,
      difficulty: enemyState.difficulty,
      hostiles: enemyState.hostiles
    })
  };
})();
