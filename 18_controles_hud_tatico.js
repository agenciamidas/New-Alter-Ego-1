(() => {
  // Módulo 18: Controles Mobile Adaptativos, HUD Tático & Suporte TV / Gamepad
  // Cria um controle tátil leve e não-invasivo sobre o #play18-root:
  // - Analógico direcional esquerdo (mover/andar) + arraste de mira no palco
  // - Botões rápidos de Fogo, Mira/Luneta (1ª pessoa / Sniper), Agachar, Recarregar, Embarcar/Portão e Voz
  // - Suporte nativo a Gamepad / controle Bluetooth / setas de TV box e teclado
  // - HUD limpo que respeita o modo Foco (TDAH) e Alto Contraste do Módulo 06

  const STORAGE_KEY = 'play18_mod18_controles_v1';

  const controlState = {
    moveX: 0, // -1 (esquerda) .. +1 (direita)
    moveZ: 0, // -1 (frente/avançar) .. +1 (trás/recuar)
    yawDelta: 0,
    pitchDelta: 0,
    sprinting: false,
    crouched: false,
    aiming: false,
    gamepadIndex: null,
    lastGamepadButtonAt: 0,
    hudVisible: true
  };

  let stickBase = null;
  let stickKnob = null;
  let activeStickPointerId = null;
  let activeAimPointerId = null;
  let lastAimPos = { x: 0, y: 0 };

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function loadControlPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (typeof parsed.hudVisible === 'boolean') controlState.hudVisible = parsed.hudVisible;
    } catch (_) {}
  }

  function saveControlPrefs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        hudVisible: controlState.hudVisible
      }));
    } catch (_) {}
  }

  function injectTacticalPadUI() {
    const root = document.getElementById('play18-root');
    if (!root || document.getElementById('play18-tactical-pad')) return;

    const style = document.createElement('style');
    style.id = 'play18-mod18-style';
    style.textContent = `
      #play18-tactical-pad {
        position: absolute; inset: 0; z-index: 15; pointer-events: none;
      }
      #pad-stick-zone {
        position: absolute; bottom: calc(max(12px, env(safe-area-inset-bottom)) + 54px); left: 14px;
        width: 104px; height: 104px; border-radius: 999px;
        background: rgba(10, 16, 29, 0.52); border: 1.5px solid rgba(34, 211, 238, 0.35);
        pointer-events: auto; touch-action: none;
      }
      #pad-stick-knob {
        position: absolute; width: 42px; height: 42px; border-radius: 999px;
        left: 31px; top: 31px;
        background: rgba(16, 185, 129, 0.78); border: 2px solid #ecfdf5;
        pointer-events: none;
      }
      #pad-actions-right {
        position: absolute; bottom: calc(max(12px, env(safe-area-inset-bottom)) + 136px); right: 12px;
        display: grid; grid-template-columns: repeat(2, 54px); gap: 7px;
        pointer-events: auto;
      }
      .tpad-btn {
        height: 44px; border-radius: 12px;
        background: rgba(10, 16, 29, 0.84); color: #f8fafc;
        border: 1px solid rgba(34, 211, 238, 0.45);
        font-size: 10px; font-weight: 800; cursor: pointer; touch-action: manipulation;
      }
      .tpad-btn:active { transform: scale(0.96); }
      .tpad-fire {
        background: rgba(220, 38, 38, 0.88); border-color: #fca5a5; color: #ffffff;
      }
      .tpad-aim {
        background: rgba(14, 116, 144, 0.88); border-color: #67e8f9; color: #ecfeff;
      }
      #pad-telemetry-strip {
        position: absolute; top: calc(max(10px, env(safe-area-inset-top)) + 38px); left: 10px; right: 10px;
        display: flex; justify-content: space-between; align-items: center; gap: 6px;
        font-size: 10px; font-weight: 800; color: #cbd5e1; pointer-events: none;
      }
      .tpad-tag {
        background: rgba(10, 16, 29, 0.78); border: 1px solid rgba(148, 163, 184, 0.28);
        border-radius: 999px; padding: 3px 9px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
    `;
    document.head.appendChild(style);

    const wrap = document.createElement('div');
    wrap.id = 'play18-tactical-pad';
    wrap.innerHTML = `
      <div id="pad-telemetry-strip">
        <span class="tpad-tag" id="tpad-mission-tag">OP-01 • We 58</span>
        <span class="tpad-tag" id="tpad-weapon-tag">9mm • 12/12</span>
        <span class="tpad-tag" id="tpad-hp-tag">HP 100 • COL 60</span>
      </div>

      <div id="pad-stick-zone" aria-label="Controle direcional">
        <div id="pad-stick-knob"></div>
      </div>

      <div id="pad-actions-right">
        <button type="button" class="tpad-btn tpad-fire" id="btn-tpad-fire">FOGO</button>
        <button type="button" class="tpad-btn tpad-aim" id="btn-tpad-aim">MIRA / 1ª</button>
        <button type="button" class="tpad-btn" id="btn-tpad-crouch">AGACHAR</button>
        <button type="button" class="tpad-btn" id="btn-tpad-reload">RECARGA</button>
        <button type="button" class="tpad-btn" id="btn-tpad-board">VEÍCULO</button>
        <button type="button" class="tpad-btn" id="btn-tpad-voice">VOZ / CAM</button>
      </div>
    `;

    root.appendChild(wrap);
    stickBase = document.getElementById('pad-stick-zone');
    stickKnob = document.getElementById('pad-stick-knob');

    bindTouchAndPointerControls(wrap);
    refreshHudStrips();
  }

  function setKnobVisual(nx, ny) {
    if (!stickKnob) return;
    const maxOffset = 30;
    const px = 31 + nx * maxOffset;
    const py = 31 + ny * maxOffset;
    stickKnob.style.left = `${px}px`;
    stickKnob.style.top = `${py}px`;
  }

  function bindTouchAndPointerControls(wrap) {
    if (stickBase) {
      stickBase.addEventListener('pointerdown', (e) => {
        activeStickPointerId = e.pointerId;
        stickBase.setPointerCapture(e.pointerId);
        updateStickFromEvent(e);
      });
      stickBase.addEventListener('pointermove', (e) => {
        if (e.pointerId === activeStickPointerId) updateStickFromEvent(e);
      });
      const releaseStick = (e) => {
        if (e.pointerId === activeStickPointerId) {
          activeStickPointerId = null;
          controlState.moveX = 0;
          controlState.moveZ = 0;
          setKnobVisual(0, 0);
          window.Play18Bus?.emit('player:move_intent', { x: 0, z: 0, forward: 0 });
        }
      };
      stickBase.addEventListener('pointerup', releaseStick);
      stickBase.addEventListener('pointercancel', releaseStick);
    }

    // Arraste livre na tela para girar mira/câmera em 1ª ou 3ª pessoa
    wrap.addEventListener('pointerdown', (e) => {
      if (e.target.closest('#pad-stick-zone') || e.target.closest('#pad-actions-right') || e.target.closest('button')) return;
      activeAimPointerId = e.pointerId;
      lastAimPos = { x: e.clientX, y: e.clientY };
    });

    wrap.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activeAimPointerId) return;
      const dx = e.clientX - lastAimPos.x;
      const dy = e.clientY - lastAimPos.y;
      lastAimPos = { x: e.clientX, y: e.clientY };
      controlState.yawDelta += -dx * 0.0065;
      controlState.pitchDelta = clamp(controlState.pitchDelta - dy * 0.0045, -0.65, 0.65);
    });

    const releaseAim = (e) => {
      if (e.pointerId === activeAimPointerId) activeAimPointerId = null;
    };
    wrap.addEventListener('pointerup', releaseAim);
    wrap.addEventListener('pointercancel', releaseAim);

    document.getElementById('btn-tpad-fire')?.addEventListener('click', () => {
      window.Play18Bus?.emit('arsenal:fire', {});
    });

    document.getElementById('btn-tpad-aim')?.addEventListener('click', () => {
      controlState.aiming = !controlState.aiming;
      window.Play18Bus?.emit('arsenal:aim', { active: controlState.aiming });
      window.Play18Bus?.emit('camera:mode', { mode: controlState.aiming ? 'FIRST' : 'THIRD' });
    });

    document.getElementById('btn-tpad-crouch')?.addEventListener('click', () => {
      controlState.crouched = !controlState.crouched;
      window.Play18Bus?.emit('player:stance', { crouched: controlState.crouched });
    });

    document.getElementById('btn-tpad-reload')?.addEventListener('click', () => {
      window.Play18Bus?.emit('arsenal:reload', {});
    });

    document.getElementById('btn-tpad-board')?.addEventListener('click', () => {
      const fleetState = window.Play18Fleet?.getState?.();
      if (fleetState?.activeVehicleId) {
        window.Play18Bus?.emit('fleet:disembark', {});
      } else {
        window.Play18Bus?.emit('fleet:board', { preferredRole: 'AUTO' });
      }
    });

    document.getElementById('btn-tpad-voice')?.addEventListener('click', () => {
      const acc = window.Play18Accessibility?.getState?.();
      window.Play18Bus?.emit('accessibility:voice_toggle', { active: !acc?.voiceActive });
      const vis = window.Play18Vision?.getState?.();
      if (!vis?.camActive) {
        window.Play18Bus?.emit('vision:cam_toggle', { active: true, facingMode: 'user' });
      }
    });
  }

  function updateStickFromEvent(e) {
    if (!stickBase) return;
    const rect = stickBase.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = rect.width * 0.42;

    const rawX = clamp((e.clientX - cx) / maxR, -1, 1);
    const rawY = clamp((e.clientY - cy) / maxR, -1, 1);
    const mag = Math.hypot(rawX, rawY);
    const normX = mag > 1 ? rawX / mag : rawX;
    const normY = mag > 1 ? rawY / mag : rawY;

    controlState.moveX = Math.abs(normX) < 0.14 ? 0 : normX;
    controlState.moveZ = Math.abs(normY) < 0.14 ? 0 : normY;
    setKnobVisual(normX, normY);

    window.Play18Bus?.emit('player:move_intent', {
      x: controlState.moveX,
      z: controlState.moveZ,
      forward: -controlState.moveZ
    });
  }

  // Suporte a teclado (WASD / setas de TV Box) e Gamepad Bluetooth
  function bindKeyboardAndGamepad() {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') controlState.moveZ = -1;
      else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') controlState.moveZ = 1;
      else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') controlState.moveX = -1;
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') controlState.moveX = 1;
      else if (e.key === 'c' || e.key === 'C') {
        controlState.crouched = !controlState.crouched;
        window.Play18Bus?.emit('player:stance', { crouched: controlState.crouched });
      } else if (e.key === 'r' || e.key === 'R') {
        window.Play18Bus?.emit('arsenal:reload', {});
      } else if (e.key === ' ') {
        window.Play18Bus?.emit('arsenal:fire', {});
      }
    });

    window.addEventListener('keyup', (e) => {
      if (['ArrowUp', 'w', 'W', 'ArrowDown', 's', 'S'].includes(e.key)) controlState.moveZ = 0;
      if (['ArrowLeft', 'a', 'A', 'ArrowRight', 'd', 'D'].includes(e.key)) controlState.moveX = 0;
    });

    window.addEventListener('gamepadconnected', (e) => {
      controlState.gamepadIndex = e.gamepad.index;
      window.Play18Bus?.emit('ui:toast', { message: `Controle conectado: ${e.gamepad.id.slice(0, 28)}` });
    });
  }

  function pollGamepadTick() {
    if (!('getGamepads' in navigator)) return;
    const pads = navigator.getGamepads();
    const gp = controlState.gamepadIndex !== null ? pads[controlState.gamepadIndex] : Array.from(pads).find(Boolean);
    if (!gp) return;

    const lx = Math.abs(gp.axes[0] || 0) > 0.18 ? gp.axes[0] : 0;
    const ly = Math.abs(gp.axes[1] || 0) > 0.18 ? gp.axes[1] : 0;
    const rx = Math.abs(gp.axes[2] || 0) > 0.18 ? gp.axes[2] : 0;

    controlState.moveX = lx;
    controlState.moveZ = ly;
    controlState.yawDelta += -rx * 0.045;

    const now = performance.now();
    if (now - controlState.lastGamepadButtonAt > 240) {
      if (gp.buttons[0]?.pressed) { // A / Cruz -> Fogo
        controlState.lastGamepadButtonAt = now;
        window.Play18Bus?.emit('arsenal:fire', {});
      } else if (gp.buttons[2]?.pressed) { // X / Quadrado -> Recarga
        controlState.lastGamepadButtonAt = now;
        window.Play18Bus?.emit('arsenal:reload', {});
      } else if (gp.buttons[3]?.pressed) { // Y / Triângulo -> Mira
        controlState.lastGamepadButtonAt = now;
        controlState.aiming = !controlState.aiming;
        window.Play18Bus?.emit('arsenal:aim', { active: controlState.aiming });
      }
    }
  }

  function refreshHudStrips() {
    const mTag = document.getElementById('tpad-mission-tag');
    const wTag = document.getElementById('tpad-weapon-tag');
    const hTag = document.getElementById('tpad-hp-tag');

    const mission = window.Play18Bus?.state?.mission;
    if (mTag && mission?.activeMission) {
      mTag.textContent = `${mission.activeMission.code} (${mission.progress}/${mission.targetCount})`;
    }

    const ars = window.Play18Bus?.state?.arsenal;
    if (wTag && ars?.equipped) {
      wTag.textContent = `${ars.equipped.name.split(' ')[0]} • ${ars.ammo}/${ars.magSize}`;
    }

    const comb = window.Play18Bus?.state?.combat;
    if (hTag && comb) {
      hTag.textContent = `HP ${comb.hp} • COL ${comb.armor}`;
    }

    // Respeita modo Foco Limpo (TDAH) do Módulo 06
    const adhd = Boolean(window.Play18Bus?.state?.accessibility?.settings?.minimalHudADHD);
    if (mTag) mTag.style.display = adhd ? 'none' : 'inline-block';
  }

  function updateControlsTick() {
    pollGamepadTick();
  }

  loadControlPrefs();
  bindKeyboardAndGamepad();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectTacticalPadUI, { once: true });
  } else {
    injectTacticalPadUI();
  }

  if (window.Play18Bus) {
    window.Play18Bus.on('mission:updated', refreshHudStrips);
    window.Play18Bus.on('arsenal:updated', refreshHudStrips);
    window.Play18Bus.on('combat:updated', refreshHudStrips);
    window.Play18Bus.on('accessibility:updated', refreshHudStrips);

    window.Play18Bus.registerModule(
      '18_controles_hud_tatico',
      '18 • 18_controles_hud_tatico.js (Controles Mobile, HUD & Gamepad/TV)'
    );
  }

  window.Play18ControlsHUD = {
    injectTacticalPadUI,
    refreshHudStrips,
    updateControlsTick,
    getState: () => ({ ...controlState })
  };
})();
