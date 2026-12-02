(() => {
  // Módulo 14: Áudio Procedural WebAudio & Rádio Tático (Zero MP3 Pesado)
  // Gera sons em tempo real sem depender de arquivos externos pesados:
  // - Disparos diferenciados por categoria (Pistola 9mm, SMG, Fuzil 5.56, Sniper 500m/2000m, Metralhadora)
  // - Cliques metálicos de recarga e encaixe de pente
  // - Passos alternados (asfalto, calçada/cimento, jardim/mato do Lote 1066)
  // - Bipe/chiado de rádio tático para respostas do pelotão (01 Julius, 02 Falcão, 03 Sombra)
  // - Sirene leve de emergência/ambulância ou alerta de combate

  const STORAGE_KEY = 'play18_mod14_audio_v1';

  const audioState = {
    muted: false,
    masterVolume: 0.72,
    sfxVolume: 0.85,
    radioVolume: 0.78,
    ctx: null,
    noiseBuffer: null,
    lastStepAt: 0,
    lastRadioBeepAt: 0
  };

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function loadAudioPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (typeof parsed.muted === 'boolean') audioState.muted = parsed.muted;
      if (typeof parsed.masterVolume === 'number') audioState.masterVolume = clamp(parsed.masterVolume, 0, 1);
      if (typeof parsed.sfxVolume === 'number') audioState.sfxVolume = clamp(parsed.sfxVolume, 0, 1);
      if (typeof parsed.radioVolume === 'number') audioState.radioVolume = clamp(parsed.radioVolume, 0, 1);
    } catch (_) {}
  }

  function saveAudioPrefs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        muted: audioState.muted,
        masterVolume: audioState.masterVolume,
        sfxVolume: audioState.sfxVolume,
        radioVolume: audioState.radioVolume
      }));
    } catch (_) {}
  }

  function ensureContext() {
    if (audioState.muted) return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!audioState.ctx) {
      audioState.ctx = new AudioCtx();
    }
    if (audioState.ctx.state === 'suspended') {
      audioState.ctx.resume().catch(() => {});
    }
    if (!audioState.noiseBuffer && audioState.ctx) {
      const sampleRate = audioState.ctx.sampleRate;
      const length = sampleRate * 1.2;
      const buf = audioState.ctx.createBuffer(1, length, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleRate * 0.35));
      }
      audioState.noiseBuffer = buf;
    }
    return audioState.ctx;
  }

  // Disparo procedural por categoria de arma (sem estourar alto-falante de celular)
  function playWeaponShot(category = 'SIDEARM') {
    const ctx = ensureContext();
    if (!ctx || !audioState.noiseBuffer) return;

    const now = ctx.currentTime;
    const gainLevel = clamp(audioState.masterVolume * audioState.sfxVolume, 0, 1);
    if (gainLevel <= 0.01) return;

    const cfgMap = {
      SIDEARM: { dur: 0.11, filterHz: 1850, punchHz: 170, amp: 0.28 },
      SMG: { dur: 0.085, filterHz: 2300, punchHz: 195, amp: 0.24 },
      RIFLE: { dur: 0.14, filterHz: 1650, punchHz: 135, amp: 0.34 },
      SNIPER: { dur: 0.24, filterHz: 1200, punchHz: 82, amp: 0.44 },
      LMG: { dur: 0.15, filterHz: 1450, punchHz: 110, amp: 0.38 }
    };
    const cfg = cfgMap[category] || cfgMap.SIDEARM;

    // Ruído filtrado de pólvora/estalo
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = audioState.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(cfg.filterHz, now);
    filter.Q.setValueAtTime(0.85, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(cfg.amp * gainLevel, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + cfg.dur);

    noiseSrc.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noiseSrc.start(now);
    noiseSrc.stop(now + cfg.dur);

    // Grave de impacto do cano
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(cfg.punchHz, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + cfg.dur * 0.75);

    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(cfg.amp * 0.75 * gainLevel, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + cfg.dur * 0.75);

    osc.connect(oGain);
    oGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + cfg.dur * 0.75);
  }

  // Som metálico leve de troca de carregador
  function playReloadClick() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const gainLevel = clamp(audioState.masterVolume * audioState.sfxVolume * 0.45, 0, 1);
    if (gainLevel <= 0.01) return;

    [0, 0.18].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(idx === 0 ? 780 : 1120, now + offset);
      const g = ctx.createGain();
      g.gain.setValueAtTime(gainLevel, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.045);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.05);
    });
  }

  // Passo suave conforme o piso (asfalto da We 58, calçada/cimento ou jardim/mato)
  function playFootstep(surfaceHint = 'ASPHALT', sprinting = false) {
    const ctx = ensureContext();
    if (!ctx) return;
    const nowMs = performance.now();
    const minGap = sprinting ? 255 : 375;
    if (nowMs - audioState.lastStepAt < minGap) return;
    audioState.lastStepAt = nowMs;

    const now = ctx.currentTime;
    const gainLevel = clamp(audioState.masterVolume * audioState.sfxVolume * 0.14, 0, 0.25);
    if (gainLevel <= 0.005) return;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const baseFreq = surfaceHint === 'GRASS' ? 92 : (surfaceHint === 'SIDEWALK' ? 148 : 122);
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.055);

    const g = ctx.createGain();
    g.gain.setValueAtTime(gainLevel, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  // Bipe curto de rádio tático para ordens/respostas do pelotão
  function playRadioBeep(freq = 640) {
    const ctx = ensureContext();
    if (!ctx) return;
    const nowMs = performance.now();
    if (nowMs - audioState.lastRadioBeepAt < 350) return;
    audioState.lastRadioBeepAt = nowMs;

    const now = ctx.currentTime;
    const gainLevel = clamp(audioState.masterVolume * audioState.radioVolume * 0.22, 0, 0.35);
    if (gainLevel <= 0.005) return;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.setValueAtTime(freq * 1.25, now + 0.045);

    const g = ctx.createGain();
    g.gain.setValueAtTime(gainLevel, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.115);
  }

  function setMuted(muteFlag) {
    audioState.muted = Boolean(muteFlag);
    saveAudioPrefs();
    emitAudioState();
    window.Play18Bus?.emit('ui:toast', {
      message: audioState.muted ? 'Áudio tático silenciado' : 'Áudio tático ativado'
    });
  }

  function emitAudioState() {
    if (!window.Play18Bus) return;
    window.Play18Bus.state.audio = {
      muted: audioState.muted,
      masterVolume: audioState.masterVolume
    };
    window.Play18Bus.emit('audio:updated', {
      muted: audioState.muted,
      masterVolume: audioState.masterVolume
    });
  }

  loadAudioPrefs();
  emitAudioState();

  if (window.Play18Bus) {
    window.Play18Bus.on('combat:weapon_fired', ({ category }) => {
      playWeaponShot(category || 'SIDEARM');
    });
    window.Play18Bus.on('combat:enemy_shot', ({ distanceMeters }) => {
      if ((distanceMeters || 40) < 75) playWeaponShot('RIFLE');
    });
    window.Play18Bus.on('avatar:play_reload_anim', () => {
      playReloadClick();
    });
    window.Play18Bus.on('player:step', ({ surface, sprinting }) => {
      playFootstep(surface || 'ASPHALT', Boolean(sprinting));
    });
    window.Play18Bus.on('squad:order', () => {
      playRadioBeep(620);
    });
    window.Play18Bus.on('audio:set_mute', ({ muted }) => {
      setMuted(typeof muted === 'boolean' ? muted : !audioState.muted);
    });
    window.Play18Bus.on('voice:command', ({ command }) => {
      const cmd = String(command || '').toLowerCase();
      if (cmd.includes('silenciar') || cmd.includes('mutar') || cmd.includes('sem som')) {
        setMuted(true);
      } else if (cmd.includes('ligar som') || cmd.includes('ativar audio') || cmd.includes('ativar áudio')) {
        setMuted(false);
      }
    });

    window.Play18Bus.registerModule(
      '14_audio_procedural_radio',
      '14 • 14_audio_procedural_radio.js (Áudio Procedural WebAudio & Rádio)'
    );
  }

  window.Play18Audio = {
    playWeaponShot,
    playReloadClick,
    playFootstep,
    playRadioBeep,
    setMuted,
    getState: () => ({ ...audioState, ctx: undefined, noiseBuffer: undefined })
  };
})();
