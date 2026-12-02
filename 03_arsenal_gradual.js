(() => {
  // Módulo 03: Arsenal Gradual por Patente, 1ª/3ª Pessoa & Mira/Laser de Sniper com Alcance
  // Foco em performance frugal: sem expandir horizonte global da GPU; foco direcionado apenas na luneta.

  const WEAPONS_CATALOG = [
    {
      id: 'pistol_9mm',
      name: 'Pistola Tática 9mm',
      category: 'SIDEARM',
      minRankIndex: 0, // RECRUTA
      damage: 26,
      fireRateMs: 280,
      magSize: 12,
      reloadMs: 1400,
      maxRangeMeters: 85,
      zoomFov: 60,
      hasLaser: false,
      scopeType: 'IRON',
      thirdPersonGrip: 'ONE_HAND_TACTICAL'
    },
    {
      id: 'smg_compact',
      name: 'Submetralhadora Urbana',
      category: 'SMG',
      minRankIndex: 1, // SOLDADO
      damage: 22,
      fireRateMs: 115,
      magSize: 30,
      reloadMs: 1750,
      maxRangeMeters: 130,
      zoomFov: 56,
      hasLaser: true,
      laserColor: '#10b981',
      scopeType: 'RED_DOT',
      thirdPersonGrip: 'TWO_HAND_COMPACT'
    },
    {
      id: 'rifle_assault',
      name: 'Fuzil de Assalto 5.56',
      category: 'RIFLE',
      minRankIndex: 2, // CABO
      damage: 36,
      fireRateMs: 145,
      magSize: 30,
      reloadMs: 2000,
      maxRangeMeters: 280,
      zoomFov: 48,
      hasLaser: true,
      laserColor: '#22d3ee',
      scopeType: 'HOLO',
      thirdPersonGrip: 'TWO_HAND_RIFLE'
    },
    {
      id: 'sniper_500',
      name: 'Sniper Tática DMR (500m)',
      category: 'SNIPER',
      minRankIndex: 3, // SARGENTO
      damage: 92,
      fireRateMs: 850,
      magSize: 10,
      reloadMs: 2400,
      maxRangeMeters: 500, // Limite estrito de 500m sem abrir o horizonte todo
      zoomFov: 20,
      hasLaser: true,
      laserColor: '#ef4444',
      scopeType: 'SNIPER_500M',
      thirdPersonGrip: 'TWO_HAND_LONG_SNIPER'
    },
    {
      id: 'lmg_support',
      name: 'Metralhadora de Apoio Pesado',
      category: 'LMG',
      minRankIndex: 4, // TENENTE
      damage: 42,
      fireRateMs: 125,
      magSize: 75,
      reloadMs: 3200,
      maxRangeMeters: 340,
      zoomFov: 50,
      hasLaser: true,
      laserColor: '#f59e0b',
      scopeType: 'HOLO_HEAVY',
      thirdPersonGrip: 'TWO_HAND_HEAVY'
    },
    {
      id: 'sniper_2000',
      name: 'Sniper Antimaterial Long-Range (2000m)',
      category: 'SNIPER',
      minRankIndex: 5, // GENERAL
      damage: 185,
      fireRateMs: 1450,
      magSize: 5,
      reloadMs: 3100,
      maxRangeMeters: 2000, // Foca direto até 2000m na linha de visada sem pesar o mapa inteiro
      zoomFov: 9,
      hasLaser: true,
      laserColor: '#dc2626',
      scopeType: 'SNIPER_2000M',
      thirdPersonGrip: 'TWO_HAND_LONG_SNIPER'
    }
  ];

  const STORAGE_KEY = 'play18_mod03_arsenal_v1';

  const arsenalState = {
    equippedId: 'pistol_9mm',
    isAimingDownSights: false, // Mira aberta (ADS / Luneta em 1ª pessoa)
    isReloading: false,
    lastShotAt: 0,
    currentTargetDistMeters: 0,
    ammoByWeapon: {},
    unlockedIds: ['pistol_9mm']
  };

  function initAmmo() {
    WEAPONS_CATALOG.forEach(w => {
      if (typeof arsenalState.ammoByWeapon[w.id] !== 'number') {
        arsenalState.ammoByWeapon[w.id] = w.magSize;
      }
    });
  }

  function loadArsenal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (typeof parsed.equippedId === 'string') arsenalState.equippedId = parsed.equippedId;
      if (parsed.ammoByWeapon && typeof parsed.ammoByWeapon === 'object') {
        arsenalState.ammoByWeapon = { ...arsenalState.ammoByWeapon, ...parsed.ammoByWeapon };
      }
    } catch (_) {}
  }

  function saveArsenal() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        equippedId: arsenalState.equippedId,
        ammoByWeapon: arsenalState.ammoByWeapon
      }));
    } catch (_) {}
  }

  function getCurrentRankIndex() {
    if (window.Play18Profile?.getState) {
      return window.Play18Profile.getState().rankIndex || 0;
    }
    return window.Play18Bus?.state?.rankIndex || 0;
  }

  function syncUnlockedWeapons() {
    const rankIdx = getCurrentRankIndex();
    arsenalState.unlockedIds = WEAPONS_CATALOG
      .filter(w => w.minRankIndex <= rankIdx)
      .map(w => w.id);

    if (!arsenalState.unlockedIds.includes(arsenalState.equippedId)) {
      arsenalState.equippedId = arsenalState.unlockedIds[0] || 'pistol_9mm';
    }
    emitArsenalUpdate();
  }

  function getEquippedWeapon() {
    return WEAPONS_CATALOG.find(w => w.id === arsenalState.equippedId) || WEAPONS_CATALOG[0];
  }

  function equipWeapon(weaponId) {
    const weapon = WEAPONS_CATALOG.find(w => w.id === weaponId);
    if (!weapon) return false;
    if (!arsenalState.unlockedIds.includes(weaponId)) {
      window.Play18Bus?.emit('ui:toast', {
        message: `Arma bloqueada: requer patente superior para ${weapon.name}`
      });
      return false;
    }

    arsenalState.equippedId = weapon.id;
    arsenalState.isAimingDownSights = false;
    saveArsenal();
    emitArsenalUpdate();
    renderOverlayScope();

    window.Play18Bus?.emit('ui:toast', {
      message: `Equipado: ${weapon.name} (Alcance: ${weapon.maxRangeMeters}m)`
    });
    return true;
  }

  function cycleNextWeapon() {
    syncUnlockedWeapons();
    const list = arsenalState.unlockedIds;
    if (!list.length) return;
    const idx = list.indexOf(arsenalState.equippedId);
    const nextId = list[(idx + 1) % list.length];
    equipWeapon(nextId);
  }

  // Alterna mira telescópica / ADS:
  // Se estiver de Sniper e ativar a mira, muda para visão em 1ª pessoa com retículo + laser limitado ao alcance da arma
  function setAiming(active, targetDistanceMeters = null) {
    const weapon = getEquippedWeapon();
    arsenalState.isAimingDownSights = Boolean(active);

    if (typeof targetDistanceMeters === 'number') {
      arsenalState.currentTargetDistMeters = Math.min(weapon.maxRangeMeters, Math.max(0, targetDistanceMeters));
    } else {
      arsenalState.currentTargetDistMeters = weapon.maxRangeMeters;
    }

    if (window.Play18Bus) {
      if (arsenalState.isAimingDownSights && weapon.category === 'SNIPER') {
        // Foco cirúrgico na linha da luneta sem aumentar o horizonte global do celular
        window.Play18Bus.emit('camera:sniper_focus', {
          active: true,
          fov: weapon.zoomFov,
          maxRangeMeters: weapon.maxRangeMeters,
          laserColor: weapon.laserColor,
          keepGlobalHorizonCompact: true
        });
      } else {
        window.Play18Bus.emit('camera:sniper_focus', {
          active: false,
          fov: 68,
          maxRangeMeters: weapon.maxRangeMeters,
          keepGlobalHorizonCompact: true
        });
      }
    }

    emitArsenalUpdate();
    renderOverlayScope();
  }

  function fireWeapon(aimPayload = {}) {
    if (arsenalState.isReloading) return { ok: false, reason: 'RELOADING' };
    const weapon = getEquippedWeapon();
    const now = performance.now();
    if (now - arsenalState.lastShotAt < weapon.fireRateMs) {
      return { ok: false, reason: 'COOLDOWN' };
    }

    const curAmmo = arsenalState.ammoByWeapon[weapon.id] ?? weapon.magSize;
    if (curAmmo <= 0) {
      window.Play18Bus?.emit('ui:toast', { message: 'Sem munição! Diga "Recarregar" ou toque em Recarga.' });
      reloadWeapon();
      return { ok: false, reason: 'NO_AMMO' };
    }

    arsenalState.lastShotAt = now;
    arsenalState.ammoByWeapon[weapon.id] = curAmmo - 1;
    saveArsenal();

    const rawDist = typeof aimPayload.distanceMeters === 'number' ? aimPayload.distanceMeters : weapon.maxRangeMeters;
    const clampedLaserDist = Math.min(weapon.maxRangeMeters, Math.max(0, rawDist));
    const inRange = rawDist <= weapon.maxRangeMeters;

    const shotData = {
      weaponId: weapon.id,
      weaponName: weapon.name,
      category: weapon.category,
      damage: inRange ? weapon.damage : 0,
      inRange,
      maxRangeMeters: weapon.maxRangeMeters,
      laserEndMeters: clampedLaserDist,
      hasLaser: weapon.hasLaser,
      laserColor: weapon.laserColor || '#ef4444',
      ammoLeft: arsenalState.ammoByWeapon[weapon.id],
      magSize: weapon.magSize,
      thirdPersonGrip: weapon.thirdPersonGrip
    };

    emitArsenalUpdate();
    window.Play18Bus?.emit('combat:weapon_fired', shotData);
    renderOverlayScope();
    return { ok: true, ...shotData };
  }

  function reloadWeapon() {
    if (arsenalState.isReloading) return;
    const weapon = getEquippedWeapon();
    if (arsenalState.ammoByWeapon[weapon.id] >= weapon.magSize) return;

    arsenalState.isReloading = true;
    emitArsenalUpdate();
    window.Play18Bus?.emit('avatar:play_reload_anim', {
      weaponId: weapon.id,
      durationMs: weapon.reloadMs,
      thirdPersonGrip: weapon.thirdPersonGrip
    });

    setTimeout(() => {
      arsenalState.ammoByWeapon[weapon.id] = weapon.magSize;
      arsenalState.isReloading = false;
      saveArsenal();
      emitArsenalUpdate();
      renderOverlayScope();
      window.Play18Bus?.emit('ui:toast', {
        message: `${weapon.name} recarregada (${weapon.magSize}/${weapon.magSize})`
      });
    }, weapon.reloadMs);
  }

  // Desenha a luneta de Sniper + telemetria de alcance (500m / 2000m) + ponto laser no overlay-canvas
  function renderOverlayScope() {
    const canvas = document.getElementById('overlay-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);

    const weapon = getEquippedWeapon();
    const camMode = window.Play18Bus?.state?.cameraMode || 'THIRD';
    const showSniperScope = arsenalState.isAimingDownSights && (weapon.category === 'SNIPER' || camMode === 'FIRST');

    if (!showSniperScope) return;

    const cx = w / 2;
    const cy = h / 2;
    const radius = Math.min(w, h) * 0.36;

    if (weapon.category === 'SNIPER') {
      // Máscara escura externa da luneta tática (economiza percepção visual e foca só no alvo distante)
      ctx.save();
      ctx.fillStyle = 'rgba(2, 6, 14, 0.88)';
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.arc(cx, cy, radius, 0, Math.PI * 2, true);
      ctx.fill();

      // Aro metálico da luneta
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      // Linhas mil-dot do retículo
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.82)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx - radius, cy); ctx.lineTo(cx + radius, cy);
      ctx.moveTo(cx, cy - radius); ctx.lineTo(cx, cy + radius);
      ctx.stroke();

      for (let step = -4; step <= 4; step++) {
        if (step === 0) continue;
        const offset = step * (radius * 0.16);
        ctx.beginPath();
        ctx.moveTo(cx + offset, cy - 5); ctx.lineTo(cx + offset, cy + 5);
        ctx.moveTo(cx - 5, cy + offset); ctx.lineTo(cx + 5, cy + offset);
        ctx.stroke();
      }

      // Feixe e ponto central do laser até o limite da Sniper (ex: 500m ou 2000m)
      ctx.strokeStyle = weapon.laserColor || '#ef4444';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx, cy + radius * 0.65);
      ctx.lineTo(cx, cy);
      ctx.stroke();

      ctx.fillStyle = weapon.laserColor || '#ef4444';
      ctx.beginPath();
      ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // Telemetria da luneta
      ctx.fillStyle = '#22d3ee';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const distTxt = Math.round(arsenalState.currentTargetDistMeters || weapon.maxRangeMeters);
      ctx.fillText(
        `${weapon.name} • FOCO ATÉ ${weapon.maxRangeMeters}m (ALVO: ${distTxt}m)`,
        cx,
        cy + radius + 22
      );
      ctx.restore();
    } else {
      // Mira leve em 1ª pessoa para pistola/fuzil
      ctx.save();
      ctx.strokeStyle = weapon.laserColor || '#22d3ee';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy); ctx.lineTo(cx - 3, cy);
      ctx.moveTo(cx + 3, cy); ctx.lineTo(cx + 10, cy);
      ctx.moveTo(cx, cy - 10); ctx.lineTo(cx, cy - 3);
      ctx.moveTo(cx, cy + 3); ctx.lineTo(cx, cy + 10);
      ctx.stroke();
      ctx.restore();
    }
  }

  function emitArsenalUpdate() {
    if (!window.Play18Bus) return;
    const weapon = getEquippedWeapon();
    const payload = {
      equipped: weapon,
      ammo: arsenalState.ammoByWeapon[weapon.id] ?? weapon.magSize,
      magSize: weapon.magSize,
      isAimingDownSights: arsenalState.isAimingDownSights,
      isReloading: arsenalState.isReloading,
      unlockedIds: [...arsenalState.unlockedIds],
      // Dados para renderização em 3ª pessoa (ex: segurar sniper longa no corpo do boneco)
      thirdPersonVisual: {
        weaponId: weapon.id,
        category: weapon.category,
        grip: weapon.thirdPersonGrip,
        hasLaser: weapon.hasLaser,
        laserColor: weapon.laserColor || null,
        maxRangeMeters: weapon.maxRangeMeters
      }
    };
    window.Play18Bus.state.arsenal = payload;
    window.Play18Bus.emit('arsenal:updated', payload);
  }

  initAmmo();
  loadArsenal();
  syncUnlockedWeapons();

  if (window.Play18Bus) {
    window.Play18Bus.on('profile:updated', () => syncUnlockedWeapons());
    window.Play18Bus.on('arsenal:equip', ({ weaponId }) => equipWeapon(weaponId));
    window.Play18Bus.on('arsenal:cycle', () => cycleNextWeapon());
    window.Play18Bus.on('arsenal:aim', ({ active, distanceMeters }) => setAiming(active, distanceMeters));
    window.Play18Bus.on('arsenal:fire', (payload) => fireWeapon(payload));
    window.Play18Bus.on('arsenal:reload', () => reloadWeapon());
    window.Play18Bus.on('voice:command', ({ command }) => {
      const cmd = String(command || '').toLowerCase();
      if (cmd.includes('recarreg')) reloadWeapon();
      if (cmd.includes('trocar arma') || cmd.includes('proxima arma')) cycleNextWeapon();
      if (cmd.includes('mira') || cmd.includes('luneta')) setAiming(!arsenalState.isAimingDownSights);
    });
    window.Play18Bus.on('camera:mode', ({ mode }) => {
      if (mode === 'FIRST' && getEquippedWeapon().category === 'SNIPER') {
        setAiming(true);
      } else if (mode === 'THIRD' && arsenalState.isAimingDownSights) {
        setAiming(false);
      } else {
        renderOverlayScope();
      }
    });
    window.Play18Bus.on('stage:resize', () => renderOverlayScope());

    window.Play18Bus.registerModule(
      '03_arsenal_gradual',
      '03 • 03_arsenal_gradual.js (Armas, Sniper 500m/2000m & Laser)'
    );
  }

  window.Play18Arsenal = {
    WEAPONS_CATALOG,
    getEquippedWeapon,
    equipWeapon,
    cycleNextWeapon,
    setAiming,
    fireWeapon,
    reloadWeapon,
    getState: () => ({ ...arsenalState })
  };
})();
