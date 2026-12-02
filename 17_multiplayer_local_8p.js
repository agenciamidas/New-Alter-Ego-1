(() => {
  // Módulo 17: Multiplayer Local 8 Jogadores (4v4 / Pelotão) & Pareamento Offline (BroadcastChannel / WebRTC Local)
  // Permite até 8 jogadores conectados na mesma rede local / hotspot / abas offline sem servidor caro:
  // - Suporta até 8 slots (P1..P8), times ALPHA / BRAVO ou CO-OP
  // - Sincronização leve de posição, rotação, postura, arma e disparos via BroadcastChannel + RTCPeerConnection/DataChannel manual/LAN
  // - Completa vagas vazias com companheiros/bots para testes rápidos de 8 slots sem exigir 8 aparelhos ligados na hora

  const STORAGE_KEY = 'play18_mod17_mp8_v1';
  const CHANNEL_NAME = 'play18_local_8p_bus_v1';
  const MAX_SLOTS = 8;

  const mpState = {
    roomCode: 'WE58-LOCAL',
    mode: 'SQUAD_4V4', // 'SQUAD_4V4' | 'COOP_8P'
    localPeerId: 'P1_LOCAL',
    localTeam: 'ALPHA', // 'ALPHA' | 'BRAVO'
    isHost: true,
    lanConnected: false,
    fillBotsTo8: false,
    slots: [], // Até 8 slots: { slotIndex, peerId, label, team, isLocal, isBot, connected, x, z, yaw, crouched, hp, weaponId, rig3D }
    rtcPeer: null,
    rtcChannel: null,
    threeGroup: null,
    lastSyncSentAt: 0
  };

  let bcChannel = null;

  function loadMpPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (typeof parsed.roomCode === 'string' && parsed.roomCode.trim()) mpState.roomCode = parsed.roomCode.trim().toUpperCase();
      if (parsed.mode === 'SQUAD_4V4' || parsed.mode === 'COOP_8P') mpState.mode = parsed.mode;
      if (typeof parsed.localTeam === 'string') mpState.localTeam = parsed.localTeam;
      if (typeof parsed.fillBotsTo8 === 'boolean') mpState.fillBotsTo8 = parsed.fillBotsTo8;
    } catch (_) {}
  }

  function saveMpPrefs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        roomCode: mpState.roomCode,
        mode: mpState.mode,
        localTeam: mpState.localTeam,
        fillBotsTo8: mpState.fillBotsTo8
      }));
    } catch (_) {}
  }

  function buildInitialSlots() {
    const slots = [];
    for (let i = 0; i < MAX_SLOTS; i++) {
      const slotNum = i + 1;
      const isLocal = i === 0;
      const team = mpState.mode === 'COOP_8P' ? 'ALPHA' : (i < 4 ? 'ALPHA' : 'BRAVO');
      const isBot = !isLocal && mpState.fillBotsTo8;

      slots.push({
        slotIndex: i,
        peerId: isLocal ? mpState.localPeerId : (isBot ? `BOT_P${slotNum}` : null),
        label: isLocal
          ? `P1 • Você (${mpState.localTeam})`
          : (isBot ? `P${slotNum} • Operador Simulado (${team})` : `Vaga P${slotNum} (${team})`),
        team,
        isLocal,
        isBot,
        connected: isLocal || isBot,
        x: 0.8 + ((i % 4) - 1.5) * 1.6,
        z: 18.0 + Math.floor(i / 4) * 2.2,
        yaw: Math.PI,
        crouched: false,
        hp: 100,
        weaponId: 'pistol_9mm',
        walkPhase: i * 0.7,
        rig3D: null
      });
    }
    mpState.slots = slots;
  }

  function setFillBotsTo8(enable) {
    mpState.fillBotsTo8 = Boolean(enable);
    saveMpPrefs();
    buildInitialSlots();
    emitMpSnapshot();
    window.Play18Bus?.emit('ui:toast', {
      message: mpState.fillBotsTo8
        ? 'Sala 8 Jogadores preenchida com operadores simulados p/ teste local'
        : 'Sala 8 Jogadores pronta para pareamento real (até 8 aparelhos)'
    });
  }

  function setRoomMode(newMode, roomCode = null) {
    if (newMode === 'SQUAD_4V4' || newMode === 'COOP_8P') {
      mpState.mode = newMode;
    }
    if (typeof roomCode === 'string' && roomCode.trim()) {
      mpState.roomCode = roomCode.trim().toUpperCase().slice(0, 16);
    }
    saveMpPrefs();
    buildInitialSlots();
    emitMpSnapshot();
    window.Play18Bus?.emit('ui:toast', {
      message: `Sala ${mpState.roomCode} • Modo ${mpState.mode === 'COOP_8P' ? 'Pelotão 8P' : 'Tático 4v4'}`
    });
  }

  // Pareamento local instantâneo entre abas/janelas offline via BroadcastChannel
  function initBroadcastChannel() {
    if (!('BroadcastChannel' in window)) return;
    try {
      if (bcChannel) bcChannel.close();
      bcChannel = new BroadcastChannel(`${CHANNEL_NAME}_${mpState.roomCode}`);
      mpState.lanConnected = true;

      bcChannel.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg.senderId === mpState.localPeerId) return;
        handleIncomingPeerMessage(msg);
      };
    } catch (_) {
      mpState.lanConnected = false;
    }
  }

  // Cria oferta SDP manual para pareamento direto P2P (WebRTC) sem servidor central externo
  async function createManualLanOffer() {
    if (typeof RTCPeerConnection === 'undefined') {
      window.Play18Bus?.emit('ui:toast', { message: 'WebRTC indisponível; use BroadcastChannel local ou 8 slots.' });
      return null;
    }
    const pc = new RTCPeerConnection({ iceServers: [] });
    mpState.rtcPeer = pc;
    const dc = pc.createDataChannel('play18_8p');
    mpState.rtcChannel = dc;
    dc.onmessage = (e) => {
      try { handleIncomingPeerMessage(JSON.parse(e.data)); } catch (_) {}
    };
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    return JSON.stringify(pc.localDescription);
  }

  function sendPacketToPeers(packet) {
    const payload = { ...packet, senderId: mpState.localPeerId, roomCode: mpState.roomCode, ts: Date.now() };
    if (bcChannel) {
      try { bcChannel.postMessage(payload); } catch (_) {}
    }
    if (mpState.rtcChannel && mpState.rtcChannel.readyState === 'open') {
      try { mpState.rtcChannel.send(JSON.stringify(payload)); } catch (_) {}
    }
  }

  function handleIncomingPeerMessage(msg) {
    if (msg.type === 'HELLO') {
      const freeSlot = mpState.slots.find(s => !s.isLocal && !s.connected);
      if (freeSlot) {
        freeSlot.peerId = msg.senderId;
        freeSlot.label = msg.label || `Operador (${msg.senderId.slice(0, 6)})`;
        freeSlot.connected = true;
        freeSlot.isBot = false;
        emitMpSnapshot();
        window.Play18Bus?.emit('ui:toast', { message: `${freeSlot.label} entrou na sala ${mpState.roomCode}!` });
      }
    } else if (msg.type === 'STATE') {
      const slot = mpState.slots.find(s => s.peerId === msg.senderId);
      if (slot && typeof msg.x === 'number' && typeof msg.z === 'number') {
        slot.x = msg.x;
        slot.z = msg.z;
        slot.yaw = msg.yaw || 0;
        slot.crouched = Boolean(msg.crouched);
        if (typeof msg.hp === 'number') slot.hp = msg.hp;
        if (typeof msg.weaponId === 'string') slot.weaponId = msg.weaponId;
      }
    } else if (msg.type === 'FIRE') {
      window.Play18Bus?.emit('mp:remote_shot', {
        senderId: msg.senderId,
        x: msg.x,
        z: msg.z,
        yaw: msg.yaw,
        damage: msg.damage || 18
      });
    }
  }

  // Constrói avatares 3D leves para os demais slots ocupados/simulados da sala (até 7 peers além do P1)
  function spawnRemotePlayers3D(THREE, parentScene) {
    if (!THREE || !parentScene || !window.Play18Skeleton?.buildArticulatedCharacter3D) return null;

    if (mpState.threeGroup) {
      parentScene.remove(mpState.threeGroup);
    }

    const group = new THREE.Group();
    group.name = 'mp_local_8p_peers_3d';

    mpState.slots.forEach(slot => {
      if (slot.isLocal || !slot.connected) return;
      const role = (mpState.mode === 'SQUAD_4V4' && slot.team === 'BRAVO') ? 'ENEMY' : 'ALLY';
      const rig = window.Play18Skeleton.buildArticulatedCharacter3D(THREE, {
        role,
        skinHex: role === 'ENEMY' ? '#8d5524' : '#c68642',
        uniformId: slot.team === 'ALPHA' ? 'jungle_multicam' : 'desert_recon'
      });
      rig.root.position.set(slot.x, 0, slot.z);
      rig.root.rotation.y = slot.yaw;
      slot.rig3D = rig;
      group.add(rig.root);
    });

    mpState.threeGroup = group;
    parentScene.add(group);
    return group;
  }

  function updateMultiplayerTick(dt = 0.016) {
    const now = performance.now();
    const p1 = mpState.slots[0];

    // Envia estado do jogador local em intervalo leve (~15Hz) para não saturar rede local nem CPU
    if (p1 && now - mpState.lastSyncSentAt >= 66) {
      mpState.lastSyncSentAt = now;
      sendPacketToPeers({
        type: 'STATE',
        x: p1.x,
        z: p1.z,
        yaw: p1.yaw,
        crouched: p1.crouched,
        hp: p1.hp,
        weaponId: p1.weaponId
      });
    }

    // Atualiza bots simulados (se ativados) e anima rigs dos colegas de sala
    for (let i = 1; i < mpState.slots.length; i++) {
      const s = mpState.slots[i];
      if (!s.connected) continue;

      let moving = false;
      if (s.isBot && p1) {
        const angle = (i * 0.9) + now * 0.0004;
        const desiredX = p1.x + Math.cos(angle) * (2.5 + (i % 3) * 1.4);
        const desiredZ = p1.z + Math.sin(angle) * (2.5 + (i % 3) * 1.4);
        const dx = desiredX - s.x;
        const dz = desiredZ - s.z;
        const dist = Math.hypot(dx, dz);

        if (dist > 0.35) {
          moving = true;
          const step = Math.min(dist, 4.2 * dt);
          const nx = s.x + (dx / dist) * step;
          const nz = s.z + (dz / dist) * step;
          if (window.Play18MapWe58?.resolveMapCollision) {
            const res = window.Play18MapWe58.resolveMapCollision(nx, nz, 0.45);
            s.x = res.x;
            s.z = res.z;
          } else {
            s.x = nx;
            s.z = nz;
          }
          s.yaw = Math.atan2(-dx, -dz);
          s.walkPhase += dt * 8.0;
        }
      }

      if (s.rig3D) {
        s.rig3D.root.position.set(s.x, 0, s.z);
        s.rig3D.root.rotation.y = s.yaw;
        window.Play18Skeleton?.updateCharacterAnimation3D?.(s.rig3D, {
          walkPhase: s.walkPhase,
          isMoving: moving,
          isCrouching: s.crouched,
          weaponGrip: 'TWO_HAND_RIFLE',
          mouthOpenRatio: 0
        }, dt);
      }
    }
  }

  function emitMpSnapshot() {
    if (!window.Play18Bus) return;
    const activeCount = mpState.slots.filter(s => s.connected).length;
    const snapshot = {
      roomCode: mpState.roomCode,
      mode: mpState.mode,
      maxSlots: MAX_SLOTS,
      activeCount,
      lanConnected: mpState.lanConnected,
      fillBotsTo8: mpState.fillBotsTo8,
      slots: mpState.slots.map(s => ({
        slotIndex: s.slotIndex,
        peerId: s.peerId,
        label: s.label,
        team: s.team,
        isLocal: s.isLocal,
        isBot: s.isBot,
        connected: s.connected,
        x: +s.x.toFixed(2),
        z: +s.z.toFixed(2),
        hp: s.hp
      }))
    };
    window.Play18Bus.state.multiplayer8P = snapshot;
    window.Play18Bus.emit('mp8:updated', snapshot);
  }

  loadMpPrefs();
  buildInitialSlots();
  initBroadcastChannel();
  sendPacketToPeers({ type: 'HELLO', label: mpState.slots[0]?.label || 'P1 • Operador' });
  emitMpSnapshot();

  if (window.Play18Bus) {
    window.Play18Bus.on('player:transform', ({ x, z, yaw, crouched }) => {
      const p1 = mpState.slots[0];
      if (!p1) return;
      if (typeof x === 'number') p1.x = x;
      if (typeof z === 'number') p1.z = z;
      if (typeof yaw === 'number') p1.yaw = yaw;
      if (typeof crouched === 'boolean') p1.crouched = crouched;
    });

    window.Play18Bus.on('combat:updated', ({ hp }) => {
      if (mpState.slots[0] && typeof hp === 'number') mpState.slots[0].hp = hp;
    });

    window.Play18Bus.on('arsenal:updated', ({ equipped }) => {
      if (mpState.slots[0] && equipped?.id) mpState.slots[0].weaponId = equipped.id;
    });

    window.Play18Bus.on('combat:weapon_fired', ({ damage }) => {
      const p1 = mpState.slots[0];
      if (!p1) return;
      sendPacketToPeers({
        type: 'FIRE',
        x: p1.x,
        z: p1.z,
        yaw: p1.yaw,
        damage: damage || 20
      });
    });

    window.Play18Bus.on('mp8:set_mode', ({ mode, roomCode }) => setRoomMode(mode, roomCode));
    window.Play18Bus.on('mp8:fill_bots', ({ enable }) => setFillBotsTo8(enable));

    window.Play18Bus.registerModule(
      '17_multiplayer_local_8p',
      '17 • 17_multiplayer_local_8p.js (Multiplayer Local 8 Jogadores 4v4 / Co-op)'
    );
  }

  window.Play18Multiplayer8P = {
    MAX_SLOTS,
    setRoomMode,
    setFillBotsTo8,
    createManualLanOffer,
    spawnRemotePlayers3D,
    updateMultiplayerTick,
    getState: () => ({
      roomCode: mpState.roomCode,
      mode: mpState.mode,
      activeCount: mpState.slots.filter(s => s.connected).length,
      slots: mpState.slots
    })
  };
})();
