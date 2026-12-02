(() => {
  // Módulo 13: Balística, Cobertura Tática, Recuo & Danos (Jogador, Aliados, Inimigos & Reféns)
  // Integra:
  // - Módulo 03 (Armas, alcances de 500m / 2000m, dano, categoria e laser)
  // - Módulo 08 (Colisores físicos de prédios, muros, carros e zonas de camuflagem da Travessa We 58)
  // - Módulo 09 (Pelotão aliado: cura médica, reanimação e fogo aliado)
  // - Módulo 10 (IA Inimiga: dano, quebra de moral e rendição)
  // - Módulo 11 (Reféns e civis: proteção contra fogo amigo e penalidade de conduta)

  const STORAGE_KEY = 'play18_mod13_balistica_v1';

  const combatState = {
    playerHp: 100,
    playerMaxHp: 100,
    playerArmor: 60,
    playerMaxArmor: 100,
    downed: false,
    recoilPitch: 0,
    recoilYaw: 0,
    hitMarkers: [], // { x, y, isCritical, expiresAt }
    tracers: [],    // { fromX, fromZ, toX, toZ, color, expiresAt }
    playerPos: { x: 0.8, z: 18.0, yaw: Math.PI, pitch: 0, crouched: false }
  };

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function saveCombatState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        playerHp: combatState.playerHp,
        playerArmor: combatState.playerArmor
      }));
    } catch (_) {}
  }

  function loadCombatState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (typeof parsed.playerHp === 'number') combatState.playerHp = clamp(parsed.playerHp, 10, combatState.playerMaxHp);
      if (typeof parsed.playerArmor === 'number') combatState.playerArmor = clamp(parsed.playerArmor, 0, combatState.playerMaxArmor);
    } catch (_) {}
  }

  // Checa se um projétil ou linha de tiro atinge uma caixa sólida antes de alcançar o alvo
  // Retorna { blocked: boolean, hitDist: number, hitX: number, hitZ: number, coverTag: string|null }
  function traceLineOfFire(x1, z1, angleYaw, maxRangeMeters) {
    const dirX = -Math.sin(angleYaw);
    const dirZ = -Math.cos(angleYaw);
    const mapColliders = window.Play18MapWe58?.getState?.()?.colliders || [];

    const maxDist = Math.max(5, Number(maxRangeMeters) || 120);
    const stepSize = 1.25;
    const steps = Math.min(420, Math.ceil(maxDist / stepSize));

    for (let i = 1; i <= steps; i++) {
      const dist = Math.min(maxDist, i * stepSize);
      const px = x1 + dirX * dist;
      const pz = z1 + dirZ * dist;

      for (let cIdx = 0; cIdx < mapColliders.length; cIdx++) {
        const c = mapColliders[cIdx];
        if (!c || !c.active) continue;
        if (px >= c.minX && px <= c.maxX && pz >= c.minZ && pz <= c.maxZ) {
          return {
            blocked: true,
            hitDist: dist,
            hitX: px,
            hitZ: pz,
            coverTag: c.tag || 'solid'
          };
        }
      }
    }

    return {
      blocked: false,
      hitDist: maxDist,
      hitX: x1 + dirX * maxDist,
      hitZ: z1 + dirZ * maxDist,
      coverTag: null
    };
  }

  // Resolve disparo do jogador contra inimigos visíveis na linha de visada (respeitando alcance da arma e cobertura!)
  function resolvePlayerShot(shotPayload = {}) {
    const now = performance.now();
    const arsenal = window.Play18Bus?.state?.arsenal;
    const weapon = arsenal?.equipped || {
      id: 'pistol_9mm',
      name: 'Pistola Tática 9mm',
      category: 'SIDEARM',
      damage: shotPayload.damage || 26,
      maxRangeMeters: shotPayload.maxRangeMeters || 85,
      laserColor: '#22d3ee'
    };

    const p = combatState.playerPos;
    const trace = traceLineOfFire(p.x, p.z, p.yaw, weapon.maxRangeMeters);

    // Recuo leve e controlado para manter jogabilidade gostosa no mobile
    const recoilScale = weapon.category === 'SNIPER' ? 0.045 : (weapon.category === 'LMG' ? 0.022 : 0.015);
    combatState.recoilPitch = clamp(combatState.recoilPitch + recoilScale, 0, 0.16);
    combatState.recoilYaw += (Math.random() - 0.5) * (recoilScale * 0.45);

    const hostiles = window.Play18EnemyAI?.getState?.()?.hostiles || [];
    let bestHit = null;
    let bestDist = trace.hitDist;

    const dirX = -Math.sin(p.yaw);
    const dirZ = -Math.cos(p.yaw);
    const aimToleranceRad = weapon.category === 'SNIPER' ? 0.045 : (arsenal?.isAimingDownSights ? 0.085 : 0.13);

    for (let i = 0; i < hostiles.length; i++) {
      const h = hostiles[i];
      if (!h || h.hp <= 0 || h.arrested) continue;

      const toX = h.x - p.x;
      const toZ = h.z - p.z;
      const dist = Math.hypot(toX, toZ);

      if (dist > weapon.maxRangeMeters || dist > bestDist) continue;

      // Calcula ângulo relativo entre a mira do jogador e o inimigo
      const worldAngleToEnemy = Math.atan2(-toX, -toZ);
      let diffAngle = worldAngleToEnemy - p.yaw;
      while (diffAngle > Math.PI) diffAngle -= Math.PI * 2;
      while (diffAngle < -Math.PI) diffAngle += Math.PI * 2;

      const angularRadius = Math.atan2(0.55, Math.max(1.0, dist)) + aimToleranceRad;
      if (Math.abs(diffAngle) <= angularRadius) {
        bestDist = dist;
        bestHit = h;
      }
    }

    const endX = bestHit ? bestHit.x : trace.hitX;
    const endZ = bestHit ? bestHit.z : trace.hitZ;

    combatState.tracers.push({
      fromX: p.x,
      fromZ: p.z,
      toX: endX,
      toZ: endZ,
      color: weapon.laserColor || '#fde047',
      expiresAt: now + 130
    });

    if (bestHit) {
      const isHeadshot = arsenal?.isAimingDownSights && weapon.category === 'SNIPER';
      const mult = isHeadshot ? 1.65 : 1.0;
      const finalDamage = Math.round((shotPayload.damage || weapon.damage) * mult);

      combatState.hitMarkers.push({
        x: window.innerWidth * 0.5,
        y: window.innerHeight * 0.5,
        isCritical: isHeadshot,
        expiresAt: now + 220
      });

      window.Play18Bus?.emit('combat:damage_enemy', {
        targetId: bestHit.id,
        damage: finalDamage,
        isCritical: isHeadshot,
        distanceMeters: +bestDist.toFixed(1),
        by: 'PLAYER'
      });

      return { hit: true, targetId: bestHit.id, damage: finalDamage, distance: bestDist };
    }

    if (trace.blocked) {
      window.Play18Bus?.emit('combat:impact_cover', {
        x: trace.hitX,
        z: trace.hitZ,
        coverTag: trace.coverTag
      });
    }

    return { hit: false, blockedByCover: trace.blocked, distance: trace.hitDist };
  }

  // Aplica dano inimigo ao jogador (respeitando colete, cobertura, agachamento e camuflagem no jardim)
  function applyDamageToPlayer(rawDamage, meta = {}) {
    if (combatState.downed) return;

    // Nunca toma dano enquanto está na Sala de Treinamento fechada
    const sector = String(window.Play18Bus?.state?.sector || '');
    if (sector.includes('SALA DE TREINAMENTO')) return;

    const p = combatState.playerPos;
    const stealth = window.Play18MapWe58?.getConcealmentAt?.(p.x, p.z) || 0;
    const stanceMult = p.crouched ? 0.72 : 1.0;
    const stealthMult = 1 - stealth * 0.55;

    let dmg = Math.max(1, Math.round((Number(rawDamage) || 10) * stanceMult * stealthMult));

    // Colete tático absorve 55% do dano enquanto houver blindagem
    if (combatState.playerArmor > 0) {
      const absorbed = Math.min(combatState.playerArmor, Math.round(dmg * 0.55));
      combatState.playerArmor = Math.max(0, combatState.playerArmor - absorbed);
      dmg = Math.max(1, dmg - absorbed);
    }

    combatState.playerHp = Math.max(0, combatState.playerHp - dmg);
    saveCombatState();

    window.Play18Bus?.emit('player:damaged', {
      hp: combatState.playerHp,
      armor: combatState.playerArmor,
      damageTaken: dmg,
      from: meta.enemyLabel || 'HOSTIL'
    });

    if (combatState.playerHp <= 0 && !combatState.downed) {
      combatState.downed = true;
      window.Play18Bus?.emit('ui:toast', {
        message: 'Operador ferido em combate! Peça socorro ao Médico (01 Julius) ou reanime no QG.'
      });
    }

    emitCombatSnapshot();
  }

  function healPlayer(amount = 35, restoreArmor = 20) {
    combatState.downed = false;
    combatState.playerHp = clamp(combatState.playerHp + (Number(amount) || 35), 0, combatState.playerMaxHp);
    combatState.playerArmor = clamp(combatState.playerArmor + (Number(restoreArmor) || 0), 0, combatState.playerMaxArmor);
    saveCombatState();
    emitCombatSnapshot();
    window.Play18Bus?.emit('ui:toast', {
      message: `Saúde recuperada: ${combatState.playerHp} HP • Colete: ${combatState.playerArmor}`
    });
  }

  // Limpa marcadores expirados e decai recuo suavemente
  function updateCombatTick(dt = 0.016) {
    const now = performance.now();
    combatState.recoilPitch = Math.max(0, combatState.recoilPitch - dt * 0.24);
    combatState.recoilYaw += (0 - combatState.recoilYaw) * Math.min(1, dt * 8);

    combatState.hitMarkers = combatState.hitMarkers.filter(m => m.expiresAt > now);
    combatState.tracers = combatState.tracers.filter(t => t.expiresAt > now);

    renderHitMarkersOverlay();
  }

  function renderHitMarkersOverlay() {
    const canvas = document.getElementById('overlay-canvas');
    if (!canvas || !combatState.hitMarkers.length) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    combatState.hitMarkers.forEach(m => {
      ctx.save();
      ctx.strokeStyle = m.isCritical ? '#ef4444' : '#f8fafc';
      ctx.lineWidth = m.isCritical ? 2.6 : 2.0;
      const gap = 5;
      const len = m.isCritical ? 14 : 10;

      // X tático de acerto
      ctx.beginPath();
      ctx.moveTo(m.x - gap - len, m.y - gap - len); ctx.lineTo(m.x - gap, m.y - gap);
      ctx.moveTo(m.x + gap + len, m.y - gap - len); ctx.lineTo(m.x + gap, m.y - gap);
      ctx.moveTo(m.x - gap - len, m.y + gap + len); ctx.lineTo(m.x - gap, m.y + gap);
      ctx.moveTo(m.x + gap + len, m.y + gap + len); ctx.lineTo(m.x + gap, m.y + gap);
      ctx.stroke();
      ctx.restore();
    });
  }

  function emitCombatSnapshot() {
    if (!window.Play18Bus) return;
    const snapshot = {
      hp: combatState.playerHp,
      maxHp: combatState.playerMaxHp,
      armor: combatState.playerArmor,
      maxArmor: combatState.playerMaxArmor,
      downed: combatState.downed,
      recoilPitch: combatState.recoilPitch,
      recoilYaw: combatState.recoilYaw
    };
    window.Play18Bus.state.combat = snapshot;
    window.Play18Bus.emit('combat:updated', snapshot);
  }

  loadCombatState();
  emitCombatSnapshot();

  if (window.Play18Bus) {
    window.Play18Bus.on('player:transform', ({ x, z, yaw, pitch, crouched }) => {
      if (typeof x === 'number') combatState.playerPos.x = x;
      if (typeof z === 'number') combatState.playerPos.z = z;
      if (typeof yaw === 'number') combatState.playerPos.yaw = yaw;
      if (typeof pitch === 'number') combatState.playerPos.pitch = pitch;
      if (typeof crouched === 'boolean') combatState.playerPos.crouched = crouched;
    });

    window.Play18Bus.on('combat:weapon_fired', (payload) => {
      resolvePlayerShot(payload);
    });

    window.Play18Bus.on('combat:enemy_shot', ({ isPlayerTarget, damage, enemyLabel }) => {
      if (isPlayerTarget) {
        applyDamageToPlayer(damage, { enemyLabel });
      }
    });

    window.Play18Bus.on('squad:medic_heal_leader', ({ amount }) => {
      healPlayer(amount || 45, 15);
    });

    window.Play18Bus.on('combat:heal_player', ({ amount, armor }) => {
      healPlayer(amount, armor);
    });

    window.Play18Bus.registerModule(
      '13_balistica_cobertura_danos',
      '13 • 13_balistica_cobertura_danos.js (Balística, Cobertura We 58, Recuo & Danos)'
    );
  }

  window.Play18Ballistics = {
    traceLineOfFire,
    resolvePlayerShot,
    applyDamageToPlayer,
    healPlayer,
    updateCombatTick,
    getState: () => ({
      hp: combatState.playerHp,
      armor: combatState.playerArmor,
      downed: combatState.downed,
      recoilPitch: combatState.recoilPitch,
      recoilYaw: combatState.recoilYaw,
      tracers: combatState.tracers
    })
  };
})();
