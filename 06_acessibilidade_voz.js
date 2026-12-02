(() => {
  // Módulo 06: Acessibilidade Total, Comandos de Voz (Vox Live), Gestos Faciais & Perfis Sensoriais
  // Suporte para: Paraplegia, Tetraplegia (boca/cabeça/voz), TDAH (HUD limpo), Baixa Visão (alto contraste) e Surdos (radar visual).

  const STORAGE_KEY = 'play18_mod06_acessibilidade_v1';

  const ACCESS_PROFILES = {
    STANDARD: {
      id: 'STANDARD',
      label: 'Padrão Tático',
      highContrast: false,
      minimalHudADHD: false,
      visualSoundRadar: false,
      headAimAssist: false,
      mouthTriggerFire: false,
      autoWalkToggle: false
    },
    PARAPLEGIC: {
      id: 'PARAPLEGIC',
      label: 'Mobilidade Sentada / Paraplegia',
      highContrast: false,
      minimalHudADHD: false,
      visualSoundRadar: false,
      headAimAssist: false,
      mouthTriggerFire: false,
      autoWalkToggle: true // Caminhada, corrida e agachamento 100% no comando sem exigir pernas na câmera
    },
    TETRAPLEGIC: {
      id: 'TETRAPLEGIC',
      label: 'Controle Facial & Voz / Tetraplegia',
      highContrast: false,
      minimalHudADHD: false,
      visualSoundRadar: true,
      headAimAssist: true,     // Giro de cabeça/pescoço controla a mira suavemente
      mouthTriggerFire: true,  // Abrir a boca ou comando de voz dispara / interage
      autoWalkToggle: true
    },
    ADHD_FOCUS: {
      id: 'ADHD_FOCUS',
      label: 'Foco Limpo (TDAH)',
      highContrast: false,
      minimalHudADHD: true,    // Reduz poluição visual e alertas piscantes desnecessários
      visualSoundRadar: false,
      headAimAssist: false,
      mouthTriggerFire: false,
      autoWalkToggle: false
    },
    LOW_VISION_DEAF: {
      id: 'LOW_VISION_DEAF',
      label: 'Alto Contraste & Radar Surdo',
      highContrast: true,      // Bordas vivas e textos ampliados
      minimalHudADHD: false,
      visualSoundRadar: true,  // Indicadores visuais direcionais de tiros, passos e rádio na tela
      headAimAssist: false,
      mouthTriggerFire: false,
      autoWalkToggle: false
    }
  };

  const accessState = {
    activeProfileId: 'STANDARD',
    settings: { ...ACCESS_PROFILES.STANDARD },
    voiceActive: false,
    ttsEnabled: true,
    autoMovingForward: false,
    crouched: false,
    lastMouthShotAt: 0,
    soundIndicators: [] // { angleRad, type: 'SHOT'|'STEP'|'RADIO', expiresAt }
  };

  let recognition = null;

  function loadAccessState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.activeProfileId && ACCESS_PROFILES[parsed.activeProfileId]) {
        accessState.activeProfileId = parsed.activeProfileId;
      }
      if (parsed.settings && typeof parsed.settings === 'object') {
        accessState.settings = { ...ACCESS_PROFILES[accessState.activeProfileId], ...parsed.settings };
      }
      if (typeof parsed.ttsEnabled === 'boolean') accessState.ttsEnabled = parsed.ttsEnabled;
    } catch (_) {}
  }

  function saveAccessState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        activeProfileId: accessState.activeProfileId,
        settings: accessState.settings,
        ttsEnabled: accessState.ttsEnabled
      }));
    } catch (_) {}
  }

  function applyProfile(profileId) {
    const preset = ACCESS_PROFILES[profileId];
    if (!preset) return false;
    accessState.activeProfileId = preset.id;
    accessState.settings = { ...preset };
    saveAccessState();
    applyVisualAccessibilityStyles();

    // Sincroniza com o Módulo 05 (Esqueleto / Braço Fantasma) automaticamente
    if (profileId === 'PARAPLEGIC') {
      window.Play18Bus?.emit('skeleton:set_mobility', { seatedOrParaplegic: true });
    } else if (profileId === 'TETRAPLEGIC') {
      window.Play18Bus?.emit('skeleton:set_mobility', {
        seatedOrParaplegic: true,
        tetraplegicAssist: true,
        phantomLeftArm: true,
        phantomRightArm: true
      });
    }

    emitAccessUpdate();
    window.Play18Bus?.emit('ui:toast', { message: `Perfil ativo: ${preset.label}` });
    return true;
  }

  function applyVisualAccessibilityStyles() {
    const root = document.documentElement;
    if (!root) return;
    if (accessState.settings.highContrast) {
      root.style.setProperty('--line', 'rgba(250, 204, 21, 0.95)');
      root.style.setProperty('--cyan', '#fde047');
      root.style.setProperty('--accent', '#4ade80');
    } else {
      root.style.setProperty('--line', 'rgba(34, 211, 238, 0.35)');
      root.style.setProperty('--cyan', '#22d3ee');
      root.style.setProperty('--accent', '#10b981');
    }

    const camDock = document.getElementById('cam-dock');
    if (camDock) {
      camDock.style.opacity = accessState.settings.minimalHudADHD ? '0.78' : '1';
    }
  }

  // Síntese de voz tática leve offline/nativa do navegador
  function speakTactical(text) {
    if (!accessState.ttsEnabled || !('speechSynthesis' in window) || !text) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(String(text));
      utter.lang = 'pt-BR';
      utter.rate = 1.08;
      utter.pitch = 0.95;
      window.speechSynthesis.speak(utter);
    } catch (_) {}
  }

  // Interpreta comandos de voz naturais em português para locomoção, postura, combate e esquadrão
  function processVoiceTranscript(rawTranscript) {
    const cmd = String(rawTranscript || '').trim().toLowerCase();
    if (!cmd) return;

    const statusEl = document.getElementById('cam-status');
    if (statusEl) statusEl.textContent = `Voz: "${cmd.slice(0, 26)}"`;

    // Emite no barramento global (Arsenal, Frota, Esqueleto e IA de Pelotão já escutam 'voice:command')
    window.Play18Bus?.emit('voice:command', { command: cmd, raw: rawTranscript });

    // Controles diretos de acessibilidade locomotora e combate por voz
    if (cmd.includes('andar') || cmd.includes('avancar') || cmd.includes('avançar') || cmd.includes('frente')) {
      accessState.autoMovingForward = true;
      window.Play18Bus?.emit('player:move_intent', { forward: 1, continuous: true });
      window.Play18Bus?.emit('ui:toast', { message: 'Avanço contínuo ativado' });
    } else if (cmd.includes('parar') || cmd.includes('alto') || cmd.includes('frear')) {
      accessState.autoMovingForward = false;
      window.Play18Bus?.emit('player:move_intent', { forward: 0, continuous: false });
      window.Play18Bus?.emit('ui:toast', { message: 'Operador em posição (Parado)' });
    } else if (cmd.includes('agachar') || cmd.includes('abaixar') || cmd.includes('cobertura')) {
      accessState.crouched = true;
      window.Play18Bus?.emit('player:stance', { crouched: true });
      window.Play18Bus?.emit('ui:toast', { message: 'Postura: Agachado' });
    } else if (cmd.includes('levantar') || cmd.includes('em pe') || cmd.includes('em pé')) {
      accessState.crouched = false;
      window.Play18Bus?.emit('player:stance', { crouched: false });
      window.Play18Bus?.emit('ui:toast', { message: 'Postura: Em pé' });
    } else if (cmd.includes('fogo') || cmd.includes('atirar') || cmd.includes('disparar')) {
      window.Play18Bus?.emit('arsenal:fire', {});
    }

    // Ordens diretas para os comandados (01, 02, 03 ou nomes)
    if (cmd.includes('01') || cmd.includes('zero um') || cmd.includes('julius')) {
      window.Play18Bus?.emit('squad:order', { targetUnit: '01', rawOrder: cmd });
    } else if (cmd.includes('02') || cmd.includes('zero dois') || cmd.includes('falcao') || cmd.includes('falcão')) {
      window.Play18Bus?.emit('squad:order', { targetUnit: '02', rawOrder: cmd });
    } else if (cmd.includes('03') || cmd.includes('zero tres') || cmd.includes('zero três') || cmd.includes('sombra')) {
      window.Play18Bus?.emit('squad:order', { targetUnit: '03', rawOrder: cmd });
    }
  }

  function startVoiceRecognition() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      window.Play18Bus?.emit('ui:toast', { message: 'Reconhecimento de voz indisponível neste navegador' });
      return false;
    }
    if (accessState.voiceActive && recognition) return true;

    recognition = new SpeechRec();
    recognition.lang = 'pt-BR';
    recognition.continuous = true;
    recognition.interimResults = false;

    recognition.onstart = () => {
      accessState.voiceActive = true;
      const tag = document.getElementById('cam-mode-tag');
      if (tag) tag.textContent = 'VOZ ON';
      emitAccessUpdate();
    };

    recognition.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          processVoiceTranscript(event.results[i][0].transcript);
        }
      }
    };

    recognition.onerror = () => {};
    recognition.onend = () => {
      if (accessState.voiceActive) {
        try { recognition.start(); } catch (_) {}
      }
    };

    try {
      recognition.start();
      return true;
    } catch (_) {
      return false;
    }
  }

  function stopVoiceRecognition() {
    accessState.voiceActive = false;
    if (recognition) {
      try { recognition.stop(); } catch (_) {}
    }
    const tag = document.getElementById('cam-mode-tag');
    if (tag) tag.textContent = 'STANDBY';
    emitAccessUpdate();
  }

  // Controle por cabeça/boca (Tetraplegia) alimentado pelos frames do Módulo 05
  function handleTrackingAssist(payload = {}) {
    if (accessState.settings.headAimAssist && (typeof payload.headYaw === 'number' || typeof payload.headPitch === 'number')) {
      window.Play18Bus?.emit('player:head_aim_delta', {
        yaw: payload.headYaw || 0,
        pitch: payload.headPitch || 0
      });
    }

    if (accessState.settings.mouthTriggerFire && typeof payload.mouthOpenRatio === 'number') {
      const now = performance.now();
      if (payload.mouthOpenRatio > 0.42 && now - accessState.lastMouthShotAt > 420) {
        accessState.lastMouthShotAt = now;
        window.Play18Bus?.emit('arsenal:fire', { trigger: 'MOUTH_ASSIST' });
      }
    }
  }

  // Radar visual direcional para jogadores surdos / baixa audição
  function pushVisualSoundCue(angleRad = 0, type = 'SHOT') {
    if (!accessState.settings.visualSoundRadar) return;
    accessState.soundIndicators.push({
      angleRad,
      type,
      expiresAt: performance.now() + 1100
    });
    window.Play18Bus?.emit('accessibility:sound_radar', {
      cues: accessState.soundIndicators
    });
  }

  function emitAccessUpdate() {
    if (!window.Play18Bus) return;
    const snapshot = {
      activeProfileId: accessState.activeProfileId,
      settings: { ...accessState.settings },
      voiceActive: accessState.voiceActive,
      ttsEnabled: accessState.ttsEnabled,
      autoMovingForward: accessState.autoMovingForward,
      crouched: accessState.crouched
    };
    window.Play18Bus.state.accessibility = snapshot;
    window.Play18Bus.emit('accessibility:updated', snapshot);
  }

  loadAccessState();
  applyVisualAccessibilityStyles();
  emitAccessUpdate();

  if (window.Play18Bus) {
    window.Play18Bus.on('accessibility:set_profile', ({ profileId }) => applyProfile(profileId));
    window.Play18Bus.on('accessibility:voice_toggle', ({ active }) => {
      if (active) startVoiceRecognition();
      else stopVoiceRecognition();
    });
    window.Play18Bus.on('accessibility:speak', ({ text }) => speakTactical(text));
    window.Play18Bus.on('accessibility:sound_event', ({ angleRad, type }) => pushVisualSoundCue(angleRad, type));
    window.Play18Bus.on('skeleton:tracking_frame', (payload) => handleTrackingAssist(payload));

    window.Play18Bus.registerModule(
      '06_acessibilidade_voz',
      '06 • 06_acessibilidade_voz.js (Voz, Tetra/Paraplegia, TDAH & Radar Surdo)'
    );
  }

  window.Play18Accessibility = {
    ACCESS_PROFILES,
    applyProfile,
    startVoiceRecognition,
    stopVoiceRecognition,
    processVoiceTranscript,
    speakTactical,
    pushVisualSoundCue,
    getState: () => ({ ...accessState, settings: { ...accessState.settings } })
  };
})();
