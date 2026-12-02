(() => {
  // Módulo 02: Perfil, Patentes, Progressão & Saída Limpa para o QG Sul
  const RANKS = [
    { index: 0, title: 'RECRUTA', minRespect: 0, nextTitle: 'SOLDADO', nextRespect: 100 },
    { index: 1, title: 'SOLDADO', minRespect: 100, nextTitle: 'CABO', nextRespect: 300 },
    { index: 2, title: 'CABO', minRespect: 300, nextTitle: 'SARGENTO', nextRespect: 650 },
    { index: 3, title: 'SARGENTO', minRespect: 650, nextTitle: 'TENENTE', nextRespect: 1100 },
    { index: 4, title: 'TENENTE', minRespect: 1100, nextTitle: 'GENERAL', nextRespect: 1700 },
    { index: 5, title: 'GENERAL', minRespect: 1700, nextTitle: null, nextRespect: null }
  ];

  const STORAGE_KEY = 'play18_mod02_perfil_v1';

  const profile = {
    playerName: 'Operador',
    rankIndex: 0,
    rankTitle: 'RECRUTA',
    respect: 0,
    balance: 0,
    trainingCalibrated: false,
    hqSulUnlocked: false,
    sector: 'SALA DE TREINAMENTO (QG SUL)'
  };

  function computeRankIndex(respect) {
    let idx = 0;
    for (let i = 0; i < RANKS.length; i++) {
      if (respect >= RANKS[i].minRespect) idx = i;
    }
    return idx;
  }

  function syncRank(notifyIfUp = true) {
    const prevIdx = profile.rankIndex;
    const nextIdx = computeRankIndex(profile.respect);
    profile.rankIndex = nextIdx;
    profile.rankTitle = RANKS[nextIdx].title;

    // Ao atingir SOLDADO, libera o acesso direto ao Pátio Externo do QG Sul sem travar por prova de CABO
    if (nextIdx >= 1) {
      profile.hqSulUnlocked = true;
    }

    saveProfile();
    emitState();

    if (notifyIfUp && nextIdx > prevIdx) {
      window.Play18Bus?.emit('ui:toast', {
        message: `Promovido a ${profile.rankTitle}!`
      });
    }
  }

  function emitState() {
    if (!window.Play18Bus) return;
    window.Play18Bus.state.rank = profile.rankTitle;
    window.Play18Bus.state.rankIndex = profile.rankIndex;
    window.Play18Bus.state.respect = profile.respect;
    window.Play18Bus.state.balance = profile.balance;
    window.Play18Bus.state.hqSulUnlocked = profile.hqSulUnlocked;
    window.Play18Bus.state.sector = profile.sector;

    window.Play18Bus.emit('hud:update', {
      rank: profile.rankTitle,
      sector: profile.sector
    });
    window.Play18Bus.emit('profile:updated', { ...profile });
  }

  function saveProfile() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    } catch (_) {}
  }

  function loadProfile() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (typeof parsed.playerName === 'string' && parsed.playerName.trim()) profile.playerName = parsed.playerName.trim();
      if (typeof parsed.respect === 'number' && !Number.isNaN(parsed.respect)) profile.respect = Math.max(0, parsed.respect);
      if (typeof parsed.balance === 'number' && !Number.isNaN(parsed.balance)) profile.balance = Math.max(0, parsed.balance);
      if (typeof parsed.trainingCalibrated === 'boolean') profile.trainingCalibrated = parsed.trainingCalibrated;
      if (typeof parsed.hqSulUnlocked === 'boolean') profile.hqSulUnlocked = parsed.hqSulUnlocked;
      if (typeof parsed.sector === 'string' && parsed.sector.trim()) profile.sector = parsed.sector.trim();
    } catch (_) {}
  }

  function addRespect(amount) {
    const delta = Number(amount) || 0;
    profile.respect = Math.max(0, profile.respect + delta);
    syncRank(true);
  }

  function addBalance(amount) {
    const delta = Number(amount) || 0;
    profile.balance = Math.max(0, profile.balance + delta);
    saveProfile();
    emitState();
  }

  function completeCalibrationAndEnterPatio() {
    profile.trainingCalibrated = true;
    // Garante ao menos patente SOLDADO ao concluir a calibração inicial para saída limpa ao Pátio do QG Sul
    if (profile.respect < RANKS[1].minRespect) {
      profile.respect = RANKS[1].minRespect;
    }
    profile.rankIndex = computeRankIndex(profile.respect);
    profile.rankTitle = RANKS[profile.rankIndex].title;
    profile.hqSulUnlocked = true;
    profile.sector = 'PÁTIO EXTERNO • QG SUL';
    saveProfile();
    emitState();

    window.Play18Bus?.emit('qg_sul:enter_patio', {
      rank: profile.rankTitle,
      rankIndex: profile.rankIndex,
      sector: profile.sector
    });
    window.Play18Bus?.emit('ui:toast', {
      message: `Acesso liberado ao Pátio do QG Sul (${profile.rankTitle})`
    });
  }

  function setSector(newSector) {
    if (!newSector) return;
    profile.sector = String(newSector);
    saveProfile();
    emitState();
  }

  function resetProfile() {
    profile.playerName = 'Operador';
    profile.rankIndex = 0;
    profile.rankTitle = 'RECRUTA';
    profile.respect = 0;
    profile.balance = 0;
    profile.trainingCalibrated = false;
    profile.hqSulUnlocked = false;
    profile.sector = 'SALA DE TREINAMENTO (QG SUL)';
    saveProfile();
    emitState();
    window.Play18Bus?.emit('ui:toast', { message: 'Perfil reiniciado para RECRUTA' });
  }

  loadProfile();
  syncRank(false);

  if (window.Play18Bus) {
    window.Play18Bus.on('profile:add_respect', ({ amount }) => addRespect(amount));
    window.Play18Bus.on('profile:add_balance', ({ amount }) => addBalance(amount));
    window.Play18Bus.on('training:complete_to_patio', () => completeCalibrationAndEnterPatio());
    window.Play18Bus.on('sector:set', ({ sector }) => setSector(sector));
    window.Play18Bus.on('profile:reset', () => resetProfile());
    window.Play18Bus.registerModule('02_perfil_patentes', '02 • 02_perfil_patentes_vestibular.js (Patentes & QG Sul)');
  }

  window.Play18Profile = {
    RANKS,
    getState: () => ({ ...profile }),
    addRespect,
    addBalance,
    completeCalibrationAndEnterPatio,
    setSector,
    resetProfile
  };
})();
