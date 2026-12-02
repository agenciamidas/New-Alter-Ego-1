(() => {
  // Módulo 20: Orquestrador Final do Play 18, Motor 3D Unificado & Validador dos 20 Módulos
  // Conecta todos os módulos (01 a 19) ao barramento Play18Bus, inicializa o palco 3D da Travessa We 58 /
  // Lote 1066 / QG Sul / Cidade Nova com fallback seguro caso Three.js esteja offline, e expõe diagnóstico completo.

  const EXPECTED_MODULES = [
    '01_shell_hud_base',
    '02_perfil_patentes',
    '03_arsenal_gradual',
    '04_frota_veiculos',
    '05_escaneamento_esqueleto',
    '06_acessibilidade_voz',
    '07_texturas_materiais',
    '08_mapa_cidade_nova_we58',
    '09_ia_pelotao_aliado',
    '10_ia_inimigos_taticos',
    '11_refens_civis_fauna',
    '12_visao_sensores_cam',
    '13_balistica_cobertura_danos',
    '14_audio_procedural_radio',
    '15_diretor_missoes_fases',
    '16_sala_treinamento_calibracao',
    '17_multiplayer_local_8p',
    '18_controles_hud_tatico',
    '19_guardiao_performance'
  ];

  const orchState = {
    booted: false,
    threeReady: false,
    renderer: null,
    scene: null,
    camera: null,
    playerRig: null,
    playerPos: { x: 0.8, z: 18.0, yaw: Math.PI, pitch: 0, crouched: false, walkPhase: 0, isMoving: false },
    moveIntent: { x: 0, z: 0, forward: 0, continuous: false },
    cameraMode: 'THIRD', // 'THIRD' | 'FIRST'
    lastFrameAt: performance.now()
  };

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function ensurePlay18BusFallback() {
    if (window.Play18Bus) return window.Play18Bus;

    const listeners = {};
    const registeredModules = [];
    const bus = {
      state: {},
      on(evt, fn) {
        if (!listeners[evt]) listeners[evt] = [];
        listeners[evt].push(fn);
      },
      off(evt, fn) {
        if (!listeners[evt]) return;
        listeners[evt] = listeners[evt].filter(f => f !== fn);
      },
      emit(evt, payload = {}) {
        (listeners[evt] || []).forEach(fn => {
          try { fn(payload); } catch (_) {}
        });
      },
      registerModule(id, label) {
        if (!registeredModules.some(m => m.id === id)) {
          registeredModules.push({ id, label });
        }
      },
      getRegisteredModules() {
        return [...registeredModules];
      }
    };
    window.Play18Bus = bus;
    return bus;
  }

  function initThreeStageIfAvailable() {
    const THREE = window.THREE;
    const canvas = document.getElementById('game-canvas');
    if (!THREE || !canvas || orchState.threeReady) return false;

    try {
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'low-power' });
      renderer.setSize(window.innerWidth, window.innerHeight, false);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x9ec5e8);
      scene.add(new THREE.AmbientLight(0xffffff, 0.82));

      const sun = new THREE.DirectionalLight(0xfff7e6, 0.95);
      sun.position.set(18, 34, 14);
      scene.add(sun);

      const camera = new THREE.PerspectiveCamera(
        68,
        Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight),
        0.15,
        240
      );

      if (window.Play18Materials?.applyHorizonToThreeScene) {
        window.Play18Materials.applyHorizonToThreeScene(THREE, scene, camera);
      }

      if (window.Play18MapWe58?.buildWe58Scene3D) {
        window.Play18MapWe58.buildWe58Scene3D(THREE, scene);
      }

      if (window.Play18Skeleton?.buildArticulatedCharacter3D) {
        const skelState = window.Play18Skeleton.getState?.();
        const playerRig = window.Play18Skeleton.buildArticulatedCharacter3D(THREE, {
          role: 'PLAYER',
          skinHex: skelState?.metrics?.skinHex,
          proportions: skelState?.proportions
        });
        playerRig.root.position.set(orchState.playerPos.x, 0, orchState.playerPos.z);
        playerRig.root.rotation.y = orchState.playerPos.yaw;
        scene.add(playerRig.root);
        orchState.playerRig = playerRig;
      }

      if (window.Play18SquadAI?.spawnSquadMeshes3D) {
        window.Play18SquadAI.spawnSquadMeshes3D(THREE, scene);
      }
      if (window.Play18EnemyAI?.spawnEnemiesMeshes3D) {
        window.Play18EnemyAI.spawnEnemiesMeshes3D(THREE, scene);
      }
      if (window.Play18HostagesFauna?.spawnHostagesAndFauna3D) {
        window.Play18HostagesFauna.spawnHostagesAndFauna3D(THREE, scene);
      }
      if (window.Play18Multiplayer8P?.spawnRemotePlayers3D) {
        window.Play18Multiplayer8P.spawnRemotePlayers3D(THREE, scene);
      }

      window.Play18Performance?.applyBudgetToRenderer?.(renderer);

      orchState.renderer = renderer;
      orchState.scene = scene;
      orchState.camera = camera;
      orchState.threeReady = true;

      window.addEventListener('resize', () => {
        if (!orchState.renderer || !orchState.camera) return;
        const w = window.innerWidth;
        const h = window.innerHeight;
        orchState.renderer.setSize(w, h, false);
        orchState.camera.aspect = Math.max(1, w) / Math.max(1, h);
        orchState.camera.updateProjectionMatrix();
        window.Play18Bus?.emit('stage:resize', { width: w, height: h });
      });

      return true;
    } catch (_) {
      return false;
    }
  }

  function stepPlayerAndCamera(dt) {
    const ctrlState = window.Play18ControlsHUD?.getState?.() || {};
    const combState = window.Play18Ballistics?.getState?.() || {};
    const p = orchState.playerPos;

    if (typeof ctrlState.yawDelta === 'number' && ctrlState.yawDelta !== 0) {
      p.yaw += ctrlState.yawDelta;
      ctrlState.yawDelta = 0;
    }
    if (typeof ctrlState.pitchDelta === 'number' && ctrlState.pitchDelta !== 0) {
      p.pitch = clamp(p.pitch + ctrlState.pitchDelta, -0.65, 0.65);
      ctrlState.pitchDelta = 0;
    }

    const yawWithRecoil = p.yaw + (combState.recoilYaw || 0);
    const pitchWithRecoil = clamp(p.pitch + (combState.recoilPitch || 0), -0.7, 0.7);

    let inX = typeof ctrlState.moveX === 'number' && ctrlState.moveX !== 0 ? ctrlState.moveX : (orchState.moveIntent.x || 0);
    let inZ = typeof ctrlState.moveZ === 'number' && ctrlState.moveZ !== 0 ? ctrlState.moveZ : (orchState.moveIntent.z || 0);

    if (orchState.moveIntent.continuous && orchState.moveIntent.forward > 0 && inZ === 0) {
      inZ = -orchState.moveIntent.forward;
    }

    const mag = Math.hypot(inX, inZ);
    const speed = (p.crouched ? 4.2 : 6.6) * dt;

    if (mag > 0.05) {
      p.isMoving = true;
      const nxInput = inX / Math.max(1, mag);
      const nzInput = inZ / Math.max(1, mag);

      const fwdX = -Math.sin(p.yaw);
      const fwdZ = -Math.cos(p.yaw);
      const rightX = Math.cos(p.yaw);
      const rightZ = -Math.sin(p.yaw);

      const worldDx = (rightX * nxInput - fwdX * nzInput) * speed;
      const worldDz = (rightZ * nxInput - fwdZ * nzInput) * speed;

      const candX = p.x + worldDx;
      const candZ = p.z + worldDz;

      if (window.Play18MapWe58?.resolveMapCollision) {
        const res = window.Play18MapWe58.resolveMapCollision(candX, candZ, 0.48);
        p.x = res.x;
        p.z = res.z;
      } else {
        p.x = candX;
        p.z = candZ;
      }

      p.walkPhase += dt * 9.5;
      const stealth = window.Play18MapWe58?.getConcealmentAt?.(p.x, p.z) || 0;
      const surface = stealth > 0.2 ? 'GRASS' : (Math.abs(p.x) > 4.4 ? 'SIDEWALK' : 'ASPHALT');
      window.Play18Bus?.emit('player:step', { surface, sprinting: false });
    } else {
      p.isMoving = false;
    }

    window.Play18Bus?.emit('player:transform', {
      x: p.x,
      z: p.z,
      yaw: p.yaw,
      pitch: p.pitch,
      crouched: p.crouched
    });

    if (orchState.threeReady && orchState.camera) {
      const eyeHeight = p.crouched ? 1.15 : 1.66;
      if (orchState.cameraMode === 'FIRST') {
        orchState.camera.position.set(p.x, eyeHeight, p.z);
        orchState.camera.rotation.order = 'YXZ';
        orchState.camera.rotation.y = yawWithRecoil;
        orchState.camera.rotation.x = pitchWithRecoil;
      } else {
        const distBack = 4.2;
        const camX = p.x + Math.sin(yawWithRecoil) * distBack;
        const camZ = p.z + Math.cos(yawWithRecoil) * distBack;
        orchState.camera.position.set(camX, eyeHeight + 0.65, camZ);
        orchState.camera.lookAt(p.x, eyeHeight - 0.15, p.z);
      }

      if (orchState.playerRig) {
        orchState.playerRig.root.visible = orchState.cameraMode !== 'FIRST';
        orchState.playerRig.root.position.set(p.x, 0, p.z);
        orchState.playerRig.root.rotation.y = p.yaw;
        const arsState = window.Play18Arsenal?.getState?.();
        const grip = window.Play18Arsenal?.getEquippedWeapon?.()?.thirdPersonGrip || 'TWO_HAND_RIFLE';
        window.Play18Skeleton?.updateCharacterAnimation3D?.(orchState.playerRig, {
          walkPhase: p.walkPhase,
          isMoving: p.isMoving,
          isCrouching: p.crouched,
          isReloading: Boolean(arsState?.isReloading),
          weaponGrip: grip
        }, dt);
      }
    }
  }

  function mainLoop(nowMs) {
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - orchState.lastFrameAt) / 1000));
    orchState.lastFrameAt = nowMs;

    if (!orchState.threeReady && window.THREE) {
      initThreeStageIfAvailable();
    }

    stepPlayerAndCamera(dt);
    window.Play18ControlsHUD?.updateControlsTick?.();
    window.Play18SquadAI?.updateSquadTick?.(dt);
    window.Play18EnemyAI?.updateEnemiesTick?.(dt);
    window.Play18HostagesFauna?.updateHostagesAndFaunaTick?.(dt);
    window.Play18Multiplayer8P?.updateMultiplayerTick?.(dt);
    window.Play18Ballistics?.updateCombatTick?.(dt);

    if (orchState.threeReady && orchState.renderer && orchState.scene && orchState.camera) {
      orchState.renderer.render(orchState.scene, orchState.camera);
      window.Play18Performance?.observeFrameTick?.(orchState.renderer, nowMs);
    } else {
      window.Play18Performance?.observeFrameTick?.(null, nowMs);
    }

    requestAnimationFrame(mainLoop);
  }

  function getAuditReport() {
    const registered = window.Play18Bus?.getRegisteredModules?.() || [];
    const registeredIds = registered.map(r => r.id);
    const missing = EXPECTED_MODULES.filter(id => !registeredIds.includes(id));
    return {
      totalExpectedWith20: 20,
      registeredCount: registered.length + 1, // + módulo 20
      missingBefore20: missing,
      threeReady: orchState.threeReady,
      activeSector: window.Play18Bus?.state?.mapWe58?.activeSector?.name || 'TRAVESSA_WE58'
    };
  }

  function bootPlay18() {
    if (orchState.booted) return;
    orchState.booted = true;
    ensurePlay18BusFallback();

    if (window.Play18Bus) {
      window.Play18Bus.on('player:move_intent', (payload = {}) => {
        if (typeof payload.x === 'number') orchState.moveIntent.x = payload.x;
        if (typeof payload.z === 'number') orchState.moveIntent.z = payload.z;
        if (typeof payload.forward === 'number') {
          orchState.moveIntent.forward = payload.forward;
          orchState.moveIntent.continuous = Boolean(payload.continuous);
          if (payload.forward === 0) orchState.moveIntent.z = 0;
          else orchState.moveIntent.z = -payload.forward;
        }
      });

      window.Play18Bus.on('player:stance', ({ crouched }) => {
        orchState.playerPos.crouched = Boolean(crouched);
      });

      window.Play18Bus.on('camera:mode', ({ mode }) => {
        if (mode === 'FIRST' || mode === 'THIRD') {
          orchState.cameraMode = mode;
          window.Play18Bus.state.cameraMode = mode;
        }
      });

      window.Play18Bus.on('training:complete_to_patio', () => {
        orchState.playerPos.x = 0.0;
        orchState.playerPos.z = 112.0;
        orchState.playerPos.yaw = Math.PI;
        window.Play18Bus?.emit('qg_sul:enter_patio');
      });

      window.Play18Bus.registerModule(
        '20_orquestrador_final',
        '20 • 20_orquestrador_final.js (Orquestrador Geral & Loop Play 18)'
      );
    }

    initThreeStageIfAvailable();
    requestAnimationFrame(mainLoop);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootPlay18, { once: true });
  } else {
    bootPlay18();
  }

  window.Play18Orchestrator = {
    bootPlay18,
    initThreeStageIfAvailable,
    getAuditReport,
    getState: () => ({
      booted: orchState.booted,
      threeReady: orchState.threeReady,
      cameraMode: orchState.cameraMode,
      playerPos: { ...orchState.playerPos }
    })
  };
})();
