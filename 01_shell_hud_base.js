(() => {
  // Módulo 01 (V8.3): Shell Tático, Triagem de Acessibilidade, Abertura & Menu Central Play 18
  // Integra triagem real de acessibilidade, painéis visíveis na tela (Acessibilidade, Voz & Sensores,
  // Treino e Vestibular), filtro estrito de voz em pt-BR e barramento de eventos Play18Bus.

  const STORAGE_KEY = 'play18_v81_shell_v1';

  const shellState = {
    accessibilityProfile: 'PADRAO', // 'PADRAO' | 'TDAH' | 'TETRAPLEGIA' | 'SURDEZ' | 'BAIXA_VISAO' | 'UMA_MAO'
    activePanel: null, // null | 'ACCESSIBILITY' | 'VOICE_SENSORS' | 'TRAINING' | 'VESTIBULAR'
    voiceListening: false,
    lastVoiceHeard: '',
    lastVoiceCommand: '',
    noseDeadzone: 0.08,
    mouthThreshold: 0.06,
    vestibularScore: 0,
    vestibularAnswered: 0
  };

  function loadShellState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p.accessibilityProfile) shellState.accessibilityProfile = p.accessibilityProfile;
      if (typeof p.noseDeadzone === 'number') shellState.noseDeadzone = p.noseDeadzone;
      if (typeof p.mouthThreshold === 'number') shellState.mouthThreshold = p.mouthThreshold;
      if (typeof p.vestibularScore === 'number') shellState.vestibularScore = p.vestibularScore;
      if (typeof p.vestibularAnswered === 'number') shellState.vestibularAnswered = p.vestibularAnswered;
    } catch (_) {}
  }

  function saveShellState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        accessibilityProfile: shellState.accessibilityProfile,
        noseDeadzone: shellState.noseDeadzone,
        mouthThreshold: shellState.mouthThreshold,
        vestibularScore: shellState.vestibularScore,
        vestibularAnswered: shellState.vestibularAnswered
      }));
    } catch (_) {}
  }

  function applyAccessibilityProfile(profileId) {
    shellState.accessibilityProfile = profileId;
    saveShellState();

    const root = document.getElementById('play18-root');
    if (root) {
      root.dataset.a11y = profileId;
      root.classList.toggle('a11y-high-contrast', profileId === 'BAIXA_VISAO');
      root.classList.toggle('a11y-focus-tdah', profileId === 'TDAH');
    }

    if (profileId === 'TETRAPLEGIA') {
      shellState.noseDeadzone = 0.05;
      shellState.mouthThreshold = 0.04;
      window.Play18Bus?.emit?.('accessibility:voice_toggle', { active: true });
      window.Play18Bus?.emit?.('vision:cam_toggle', { active: true, facingMode: 'user' });
      window.Play18Bus?.emit?.('ui:toast', {
        message: 'Perfil Tetraplegia/Baixa Mobilidade ativo: Nariz-Cursor + Clique pela Boca + Voz'
      });
    } else if (profileId === 'SURDEZ') {
      window.Play18Bus?.emit?.('ui:toast', {
        message: 'Perfil Surdez/Auditivo ativo: alertas visuais na tela + comandos por toque/gesto'
      });
    } else if (profileId === 'TDAH') {
      window.Play18Bus?.emit?.('accessibility:set_settings', { minimalHudADHD: true });
      window.Play18Bus?.emit?.('ui:toast', { message: 'Modo Foco Limpo (TDAH) ativado' });
    } else if (profileId === 'UMA_MAO') {
      window.Play18Bus?.emit?.('ui:toast', { message: 'Modo Uma Mão ativo: atalhos concentrados e disparo simplificado' });
    } else {
      window.Play18Bus?.emit?.('accessibility:set_settings', { minimalHudADHD: false });
    }

    window.Play18Bus?.emit?.('a11y:profile_changed', { profile: profileId });
    renderShellDrawer();
  }

  function togglePanel(panelName) {
    shellState.activePanel = shellState.activePanel === panelName ? null : panelName;
    renderShellDrawer();
  }

  function injectTopDockAndDrawer() {
    const root = document.getElementById('play18-root');
    if (!root || document.getElementById('play18-v81-dock')) return;

    const style = document.createElement('style');
    style.id = 'play18-v81-style';
    style.textContent = `
      #play18-v81-dock {
        position: absolute;
        top: max(8px, env(safe-area-inset-top));
        left: 8px;
        right: 8px;
        z-index: 25;
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        align-items: center;
        pointer-events: none;
      }
      .v81-dock-btn {
        pointer-events: auto;
        padding: 6px 10px;
        border-radius: 999px;
        border: 1px solid rgba(34, 211, 238, 0.5);
        background: rgba(8, 13, 24, 0.86);
        color: #f8fafc;
        font-size: 11px;
        font-weight: 800;
        cursor: pointer;
        backdrop-filter: blur(6px);
      }
      .v81-dock-btn.active {
        background: #0891b2;
        border-color: #67e8f9;
        color: #fff;
      }
      #play18-v81-drawer {
        position: absolute;
        top: calc(max(8px, env(safe-area-inset-top)) + 36px);
        left: 8px;
        right: 8px;
        max-width: 540px;
        max-height: 58vh;
        overflow-y: auto;
        z-index: 30;
        display: none;
        flex-direction: column;
        gap: 10px;
        padding: 14px;
        border-radius: 14px;
        background: rgba(7, 12, 24, 0.94);
        border: 1px solid rgba(34, 211, 238, 0.45);
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.65);
      }
      #play18-v81-drawer.open {
        display: flex;
      }
      .v81-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 7px;
      }
      .v81-opt-btn {
        padding: 8px 10px;
        border-radius: 10px;
        border: 1px solid rgba(148, 163, 184, 0.35);
        background: rgba(15, 23, 42, 0.9);
        color: #e2e8f0;
        font-size: 11px;
        font-weight: 700;
        text-align: left;
        cursor: pointer;
      }
      .v81-opt-btn.selected {
        border-color: #22d3ee;
        background: rgba(8, 145, 178, 0.35);
        color: #fff;
      }
      .v81-muted {
        font-size: 11.5px;
        color: #94a3b8;
        line-height: 1.4;
      }
      #play18-root.a11y-high-contrast .v81-dock-btn,
      #play18-root.a11y-high-contrast .v81-opt-btn {
        background: #000;
        border-color: #facc15;
        color: #fef08a;
      }
      #play18-root.a11y-focus-tdah #pad-telemetry-strip {
        opacity: 0.45;
      }
    `;
    document.head.appendChild(style);

    const dock = document.createElement('div');
    dock.id = 'play18-v81-dock';
    dock.innerHTML = `
      <button type="button" class="v81-dock-btn" data-panel="ACCESSIBILITY">♿ Acessibilidade</button>
      <button type="button" class="v81-dock-btn" data-panel="VOICE_SENSORS">🎙️ Voz & Sensores</button>
      <button type="button" class="v81-dock-btn" data-panel="TRAINING">🎯 Treino</button>
      <button type="button" class="v81-dock-btn" data-panel="VESTIBULAR">📚 Vestibular</button>
    `;

    const drawer = document.createElement('div');
    drawer.id = 'play18-v81-drawer';

    root.appendChild(dock);
    root.appendChild(drawer);

    dock.addEventListener('click', (e) => {
      const btn = e.target.closest('.v81-dock-btn');
      if (!btn) return;
      const p = btn.dataset.panel;
      togglePanel(p);
      dock.querySelectorAll('.v81-dock-btn').forEach(b => b.classList.toggle('active', b.dataset.panel === shellState.activePanel));
    });
  }

  function renderShellDrawer() {
    const drawer = document.getElementById('play18-v81-drawer');
    if (!drawer) return;

    if (!shellState.activePanel) {
      drawer.classList.remove('open');
      drawer.innerHTML = '';
      return;
    }

    drawer.classList.add('open');

    if (shellState.activePanel === 'ACCESSIBILITY') {
      const profiles = [
        ['PADRAO', 'Padrão Tático'],
        ['TETRAPLEGIA', 'Tetraplegia / Nariz+Boca+Voz'],
        ['SURDEZ', 'Surdez / Alertas Visuais'],
        ['TDAH', 'Foco Limpo (TDAH)'],
        ['BAIXA_VISAO', 'Alto Contraste'],
        ['UMA_MAO', 'Operação com Uma Mão']
      ];
      drawer.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:13px;color:#22d3ee;">Acessibilidade & Triagem de Mobilidade</strong>
          <button type="button" class="v81-dock-btn" id="v81-close-drawer">Fechar</button>
        </div>
        <div class="v81-muted">Perfil ativo: <b>${shellState.accessibilityProfile}</b>. Ajusta sensibilidade, alertas visuais e comandos sem exigir movimento impossível.</div>
        <div class="v81-grid">
          ${profiles.map(([id, label]) => `
            <button type="button" class="v81-opt-btn ${shellState.accessibilityProfile === id ? 'selected' : ''}" data-a11y="${id}">${label}</button>
          `).join('')}
        </div>
      `;
      drawer.querySelector('#v81-close-drawer')?.addEventListener('click', () => togglePanel(null));
      drawer.querySelectorAll('[data-a11y]').forEach(btn => {
        btn.addEventListener('click', () => applyAccessibilityProfile(btn.dataset.a11y));
      });
      return;
    }

    if (shellState.activePanel === 'VOICE_SENSORS') {
      drawer.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:13px;color:#22d3ee;">Controle por Voz (pt-BR) & Sensores Faciais/Gestos</strong>
          <button type="button" class="v81-dock-btn" id="v81-close-drawer">Fechar</button>
        </div>
        <div class="v81-muted">
          Microfone: <b>${shellState.voiceListening ? 'Ouvindo (pt-BR)' : 'Desligado'}</b> • Último comando válido: <b>${shellState.lastVoiceCommand || 'nenhum'}</b><br/>
          Comandos suportados: <i>"atirar"</i>, <i>"recarregar"</i>, <i>"agachar"</i>, <i>"avançar"</i>, <i>"recuar"</i>, <i>"parar"</i>, <i>"primeira pessoa"</i>, <i>"terceira pessoa"</i>, <i>"qg sul"</i>.
        </div>
        <div class="v81-grid">
          <button type="button" class="v81-opt-btn" id="v81-btn-toggle-voice">${shellState.voiceListening ? '🛑 Parar Voz' : '🎙️ Ligar Voz (pt-BR)'}</button>
          <button type="button" class="v81-opt-btn" id="v81-btn-toggle-cam">📷 Câmera / Nariz / Boca</button>
          <button type="button" class="v81-opt-btn" id="v81-btn-cmd-fire">🔫 Testar Comando "Atirar"</button>
          <button type="button" class="v81-opt-btn" id="v81-btn-cmd-cam">🎥 Alternar 1ª / 3ª Pessoa</button>
        </div>
      `;
      drawer.querySelector('#v81-close-drawer')?.addEventListener('click', () => togglePanel(null));
      drawer.querySelector('#v81-btn-toggle-voice')?.addEventListener('click', () => {
        window.Play18Bus?.emit?.('accessibility:voice_toggle', { active: !shellState.voiceListening });
      });
      drawer.querySelector('#v81-btn-toggle-cam')?.addEventListener('click', () => {
        const active = Boolean(window.Play18Vision?.getState?.()?.camActive);
        window.Play18Bus?.emit?.('vision:cam_toggle', { active: !active, facingMode: 'user' });
      });
      drawer.querySelector('#v81-btn-cmd-fire')?.addEventListener('click', () => {
        window.Play18Bus?.emit?.('voice:command', { command: 'atirar' });
      });
      drawer.querySelector('#v81-btn-cmd-cam')?.addEventListener('click', () => {
        const cur = window.Play18Orchestrator?.getState?.()?.cameraMode || 'THIRD';
        window.Play18Bus?.emit?.('camera:mode', { mode: cur === 'THIRD' ? 'FIRST' : 'THIRD' });
      });
      return;
    }

    if (shellState.activePanel === 'TRAINING') {
      const tState = window.Play18Training?.getState?.() || { inTrainingRoom: true, targetHits: 0, steps: {} };
      drawer.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:13px;color:#22d3ee;">Sala de Treinamento & Calibração (QG Sul)</strong>
          <button type="button" class="v81-dock-btn" id="v81-close-drawer">Fechar</button>
        </div>
        <div class="v81-muted">
          Setor: <b>${tState.inTrainingRoom ? 'Sala de Treinamento' : 'Pátio / Campo'}</b> • Acertos no estande: <b>${tState.targetHits || 0}</b><br/>
          Checklist: Voz/Mira (${tState.steps?.voiceOrAimTested ? 'OK' : 'pendente'}) • Disparo (${tState.steps?.shotFired ? 'OK' : 'pendente'}) • Postura/Sensor (${tState.steps?.mobilityOrScanChecked ? 'OK' : 'pendente'}).
        </div>
        <div class="v81-grid">
          <button type="button" class="v81-opt-btn" id="v81-tr-hit">🎯 Acertar Alvo do Estande</button>
          <button type="button" class="v81-opt-btn" id="v81-tr-reset">🔄 Resetar Alvos</button>
          <button type="button" class="v81-opt-btn" id="v81-tr-patio">🚪 Sair p/ Pátio do QG Sul</button>
          <button type="button" class="v81-opt-btn" id="v81-tr-room">🏠 Voltar p/ Sala de Treino</button>
        </div>
      `;
      drawer.querySelector('#v81-close-drawer')?.addEventListener('click', () => togglePanel(null));
      drawer.querySelector('#v81-tr-hit')?.addEventListener('click', () => {
        window.Play18Training?.hitTrainingTarget?.(null, 25);
        renderShellDrawer();
      });
      drawer.querySelector('#v81-tr-reset')?.addEventListener('click', () => {
        window.Play18Training?.resetTargets?.();
        renderShellDrawer();
      });
      drawer.querySelector('#v81-tr-patio')?.addEventListener('click', () => {
        window.Play18Training?.exitTrainingToQGSulPatio?.();
        renderShellDrawer();
      });
      drawer.querySelector('#v81-tr-room')?.addEventListener('click', () => {
        window.Play18Training?.returnToTrainingRoom?.();
        renderShellDrawer();
      });
      return;
    }

    if (shellState.activePanel === 'VESTIBULAR') {
      const questions = [
        {
          q: 'Na física do movimento e recuo tático, o que ocorre quando o atirador dispara uma arma leve sem apoio?',
          opts: ['Conservação do momento linear gera impulso oposto', 'A massa da bala anula a gravidade no cano'],
          ok: 0
        },
        {
          q: 'Em uma operação tática com civis ou reféns na área, qual é a conduta correta?',
          opts: ['Identificar ameaça antes do disparo para evitar dano colateral', 'Atirar em qualquer vulto sem confirmar alvo'],
          ok: 0
        },
        {
          q: 'Na comunicação de rádio e comando de pelotão, qual vantagem de ordens curtas e objetivas?',
          opts: ['Reduz ruído e acelera resposta coordenada da equipe', 'Aumenta o tempo de interpretação em combate'],
          ok: 0
        }
      ];
      const item = questions[shellState.vestibularAnswered % questions.length];
      drawer.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:13px;color:#22d3ee;">Simulado & Vestibular Tático</strong>
          <button type="button" class="v81-dock-btn" id="v81-close-drawer">Fechar</button>
        </div>
        <div class="v81-muted">Acertos: <b>${shellState.vestibularScore}</b> / Respondidas: <b>${shellState.vestibularAnswered}</b></div>
        <div style="font-size:12px;font-weight:700;color:#f8fafc;">${item.q}</div>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${item.opts.map((opt, idx) => `
            <button type="button" class="v81-opt-btn" data-vest-idx="${idx}">${opt}</button>
          `).join('')}
        </div>
      `;
      drawer.querySelector('#v81-close-drawer')?.addEventListener('click', () => togglePanel(null));
      drawer.querySelectorAll('[data-vest-idx]').forEach(btn => {
        btn.addEventListener('click', () => {
          const picked = Number(btn.dataset.vestIdx);
          shellState.vestibularAnswered++;
          if (picked === item.ok) {
            shellState.vestibularScore++;
            window.Play18Bus?.emit?.('ui:toast', { message: 'Vestibular: resposta correta! +1 ponto de prontidão.' });
          } else {
            window.Play18Bus?.emit?.('ui:toast', { message: 'Vestibular: revisão necessária — confira a conduta/conceito.' });
          }
          saveShellState();
          renderShellDrawer();
        });
      });
    }
  }

  function handlePtBrVoiceCommand(rawText) {
    const clean = String(rawText || '').toLowerCase().trim();
    if (!clean) return;
    shellState.lastVoiceHeard = clean;

    const allowedMap = [
      { match: ['atirar', 'fogo', 'disparar'], cmd: 'atirar', action: () => window.Play18Bus?.emit?.('arsenal:fire', {}) },
      { match: ['recarregar', 'recarga'], cmd: 'recarregar', action: () => window.Play18Bus?.emit?.('arsenal:reload', {}) },
      { match: ['agachar', 'baixo'], cmd: 'agachar', action: () => window.Play18Bus?.emit?.('player:stance', { crouched: true }) },
      { match: ['levantar', 'de pe', 'de pé'], cmd: 'levantar', action: () => window.Play18Bus?.emit?.('player:stance', { crouched: false }) },
      { match: ['avancar', 'avançar', 'frente', 'andar'], cmd: 'avançar', action: () => window.Play18Bus?.emit?.('player:move_intent', { x: 0, z: -1, forward: 1, continuous: true }) },
      { match: ['recuar', 'voltar tras', 'voltar trás'], cmd: 'recuar', action: () => window.Play18Bus?.emit?.('player:move_intent', { x: 0, z: 1, forward: -1, continuous: true }) },
      { match: ['parar', 'para', 'alto'], cmd: 'parar', action: () => window.Play18Bus?.emit?.('player:move_intent', { x: 0, z: 0, forward: 0, continuous: false }) },
      { match: ['primeira pessoa', '1a pessoa', '1ª pessoa'], cmd: 'primeira pessoa', action: () => window.Play18Bus?.emit?.('camera:mode', { mode: 'FIRST' }) },
      { match: ['terceira pessoa', '3a pessoa', '3ª pessoa'], cmd: 'terceira pessoa', action: () => window.Play18Bus?.emit?.('camera:mode', { mode: 'THIRD' }) },
      { match: ['qg sul', 'patio', 'pátio'], cmd: 'qg sul', action: () => window.Play18Training?.exitTrainingToQGSulPatio?.() }
    ];

    for (const entry of allowedMap) {
      if (entry.match.some(m => clean.includes(m))) {
        shellState.lastVoiceCommand = entry.cmd;
        entry.action();
        window.Play18Bus?.emit?.('voice:command', { command: entry.cmd });
        if (shellState.activePanel === 'VOICE_SENSORS') renderShellDrawer();
        return;
      }
    }
  }

  loadShellState();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      injectTopDockAndDrawer();
      applyAccessibilityProfile(shellState.accessibilityProfile);
    }, { once: true });
  } else {
    injectTopDockAndDrawer();
    applyAccessibilityProfile(shellState.accessibilityProfile);
  }

  if (window.Play18Bus) {
    window.Play18Bus.on('accessibility:voice_status', ({ listening }) => {
      shellState.voiceListening = Boolean(listening);
      if (shellState.activePanel === 'VOICE_SENSORS') renderShellDrawer();
    });
    window.Play18Bus.on('voice:transcript', ({ transcript }) => handlePtBrVoiceCommand(transcript));
    window.Play18Bus.on('training:updated', () => {
      if (shellState.activePanel === 'TRAINING') renderShellDrawer();
    });
    window.Play18Bus.registerModule(
      '01_shell_hud_base',
      '01 • 01_shell_hud_base.js (Shell V8.3, Acessibilidade, Voz pt-BR, Treino & Vestibular)'
    );
  }

  window.Play18ShellV81 = {
    applyAccessibilityProfile,
    togglePanel,
    handlePtBrVoiceCommand,
    getState: () => ({ ...shellState })
  };
})();
