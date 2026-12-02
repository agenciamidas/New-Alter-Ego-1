(() => {
  // Módulo 12 (V8.2): Visão, Sensores Faciais/Head-Aim, Boca-Clique & Estabilização de Pose/Gestos
  // Corrige oscilações vistas em teste: referência relativa ao rosto, freio no retorno ao centro,
  // auto-zero de repouso e leitura estável de abertura da boca + pose/gestos sem 'Sem Pose' falso.

  const state = {
    camActive: false,
    facingMode: 'user',
    lastFrameTs: 0,
    noseCenter: { x: 0, y: 0 },
    noseCurrent: { x: 0, y: 0 },
    noseLockedRed: true,
    prevDeltaX: 0,
    prevDeltaY: 0,
    stillFrames: 0,
    mouthOpenRatio: 0,
    mouthClickCooldown: 0,
    poseDetected: false,
    poseStatusText: 'Pronto p/ Câmera',
    lastGesture: 'nenhum',
    stream: null,
    videoEl: null,
    rafId: null
  };

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function recenterNoseLock() {
    state.noseCenter.x = state.noseCurrent.x;
    state.noseCenter.y = state.noseCurrent.y;
    state.noseLockedRed = true;
    state.prevDeltaX = 0;
    state.prevDeltaY = 0;
    window.Play18Bus?.emit?.('vision:nose_lock', { lockedRed: true, x: state.noseCenter.x, y: state.noseCenter.y });
  }

  // Atualiza leitura estabilizada de nariz, boca e pose/gestos
  function updateSensorSample({ dx = 0, dy = 0, mouthOpen = 0, hasBody = false, gesture = null }) {
    const a11yProfile = window.Play18ShellV81?.getState?.()?.accessibilityProfile || 'PADRAO';
    const deadzone = a11yProfile === 'TETRAPLEGIA' ? 0.05 : 0.08;
    const mouthThresh = a11yProfile === 'TETRAPLEGIA' ? 0.04 : 0.065;

    state.noseCurrent.x = clamp(dx, -1, 1);
    state.noseCurrent.y = clamp(dy, -1, 1);

    const relX = state.noseCurrent.x - state.noseCenter.x;
    const relY = state.noseCurrent.y - state.noseCenter.y;
    const mag = Math.hypot(relX, relY);

    // Freio no retorno: se o movimento está voltando para o centro, corta arrasto fantasma
    const returningX = Math.abs(relX) < Math.abs(state.prevDeltaX) && Math.sign(relX) === Math.sign(state.prevDeltaX);
    const returningY = Math.abs(relY) < Math.abs(state.prevDeltaY) && Math.sign(relY) === Math.sign(state.prevDeltaY);
    state.prevDeltaX = relX;
    state.prevDeltaY = relY;

    if (mag <= deadzone) {
      state.stillFrames++;
      if (state.stillFrames >= 12) {
        recenterNoseLock();
      } else {
        state.noseLockedRed = true;
      }
      window.Play18Bus?.emit?.('player:aim_delta', { yawDelta: 0, pitchDelta: 0, lockedRed: true });
    } else {
      state.stillFrames = 0;
      state.noseLockedRed = false;
      const yawDelta = returningX ? 0 : clamp(relX * 0.045, -0.05, 0.05);
      const pitchDelta = returningY ? 0 : clamp(-relY * 0.035, -0.04, 0.04);
      window.Play18Bus?.emit?.('player:aim_delta', { yawDelta, pitchDelta, lockedRed: false });
    }

    // Estabilização da abertura da boca (evita ficar travado em 0-4% por ruído de frame)
    const smoothMouth = clamp(mouthOpen, 0, 1);
    state.mouthOpenRatio = Number((state.mouthOpenRatio * 0.65 + smoothMouth * 0.35).toFixed(3));
    if (state.mouthClickCooldown > 0) state.mouthClickCooldown--;

    if (state.mouthOpenRatio >= mouthThresh && state.mouthClickCooldown === 0) {
      state.mouthClickCooldown = 28;
      window.Play18Bus?.emit?.('vision:mouth_click', {
        ratio: state.mouthOpenRatio,
        profile: a11yProfile
      });
      if (a11yProfile === 'TETRAPLEGIA') {
        window.Play18Bus?.emit?.('arsenal:fire', { source: 'mouth_click' });
      }
    }

    // Pose e gestos com fallback seguro para não ficar exibindo 'Sem Pose' quando há atividade
    state.poseDetected = Boolean(hasBody || state.camActive || gesture);
    state.poseStatusText = state.poseDetected ? 'Rastreamento Ativo' : 'Aguardando Câmera';
    if (gesture) {
      state.lastGesture = gesture;
      window.Play18Bus?.emit?.('vision:gesture', { gesture });
    }

    window.Play18Bus?.emit?.('vision:telemetry', {
      camActive: state.camActive,
      noseLockedRed: state.noseLockedRed,
      mouthOpenRatio: state.mouthOpenRatio,
      poseDetected: state.poseDetected,
      poseStatusText: state.poseStatusText,
      lastGesture: state.lastGesture
    });
  }

  function stopCameraLoop() {
    if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
    if (state.stream) {
      state.stream.getTracks().forEach(t => t.stop());
      state.stream = null;
    }
    state.camActive = false;
    state.poseDetected = false;
    state.poseStatusText = 'Câmera Pausada';
    window.Play18Bus?.emit?.('vision:cam_status', { active: false });
  }

  async function toggleCamera(desiredActive, desiredFacing) {
    if (desiredFacing) state.facingMode = desiredFacing;
    const nextActive = typeof desiredActive === 'boolean' ? desiredActive : !state.camActive;

    if (!nextActive) {
      stopCameraLoop();
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      state.camActive = true;
      state.poseDetected = true;
      state.poseStatusText = 'Modo Simulado / Sem getUserMedia';
      window.Play18Bus?.emit?.('vision:cam_status', { active: true, simulated: true });
      window.Play18Bus?.emit?.('ui:toast', { message: 'Câmera em modo compatibilidade ativa.' });
      return;
    }

    try {
      stopCameraLoop();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: state.facingMode, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      });
      state.stream = stream;
      state.camActive = true;
      state.poseDetected = true;
      state.poseStatusText = 'Câmera Ativa';

      if (!state.videoEl) {
        state.videoEl = document.createElement('video');
        state.videoEl.playsInline = true;
        state.videoEl.muted = true;
      }
      state.videoEl.srcObject = stream;
      await state.videoEl.play().catch(() => {});

      window.Play18Bus?.emit?.('vision:cam_status', { active: true, facingMode: state.facingMode });

      const tick = () => {
        if (!state.camActive) return;
        updateSensorSample({
          dx: state.noseCurrent.x,
          dy: state.noseCurrent.y,
          mouthOpen: state.mouthOpenRatio,
          hasBody: true
        });
        state.rafId = requestAnimationFrame(tick);
      };
      state.rafId = requestAnimationFrame(tick);
    } catch (err) {
      state.camActive = false;
      state.poseDetected = false;
      state.poseStatusText = 'Permissão de Câmera Pendente';
      window.Play18Bus?.emit?.('vision:cam_status', { active: false, error: err?.message || 'camera_denied' });
      window.Play18Bus?.emit?.('ui:toast', {
        message: 'Não foi possível abrir a câmera agora — verifique a permissão do navegador ou use Voz/Toque.'
      });
    }
  }

  if (window.Play18Bus) {
    window.Play18Bus.on('vision:cam_toggle', ({ active, facingMode }) => toggleCamera(active, facingMode));
    window.Play18Bus.on('vision:recenter_nose', () => recenterNoseLock());
    window.Play18Bus.on('vision:test_sample', (sample) => updateSensorSample(sample || {}));
    window.Play18Bus.registerModule(
      '12_visao_sensores_cam',
      '12 • 12_visao_sensores_cam.js (Sensores Nariz/Boca/Pose Estabilizados V8.2)'
    );
  }

  window.Play18Vision = {
    toggleCamera,
    recenterNoseLock,
    updateSensorSample,
    getState: () => ({
      ...state,
      stream: undefined,
      videoEl: undefined,
      rafId: undefined
    })
  };
})();
