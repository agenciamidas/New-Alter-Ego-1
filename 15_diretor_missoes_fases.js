(() => {
  // Módulo 15: Diretor de Missões, Fases & Progressão Operacional (Play 18)
  // Organiza operações táticas no cenário da Travessa We 58, Lote 1066, QG Sul e Cruzamento Arterial da Cidade Nova:
  // - Missão 01: Reconhecimento & Varredura da Travessa We 58 (Setor Nº 1066)
  // - Missão 02: Resgate & Evacuação no Lote 1066 (Jardim / Casa do Fundo -> Ambulância / QG Sul)
  // - Missão 03: Controle do Cruzamento Diagonal da Cidade Nova (Sniper / Pelotão / Blindado)
  // - Modo Livre / Exploração Contínua (sem travar quem só quer caminhar, testar veículos ou treinar)

  const STORAGE_KEY = 'play18_mod15_missoes_v1';

  const MISSIONS = [
    {
      id: 'MISSION_FREE_ROAM',
      code: 'OP-00',
      title: 'Patrulha Livre • Cidade Nova & We 58',
      sectorId: 'TRAVESSA_WE58',
      objectiveType: 'FREE_ROAM',
      targetCount: 1,
      rewardRespect: 20,
      rewardBalance: 40,
      briefing: 'Explore a Travessa We 58, o Lote 1066 e o QG Sul no seu ritmo, testando armas, pelotão e viaturas.'
    },
    {
      id: 'MISSION_WE58_SWEEP',
      code: 'OP-01',
      title: 'Varredura da Travessa We 58',
      sectorId: 'TRAVESSA_WE58',
      objectiveType: 'NEUTRALIZE_HOSTILES',
      targetCount: 2,
      rewardRespect: 65,
      rewardBalance: 110,
      briefing: 'Avance pela Travessa We 58 com o pelotão e neutralize ou renda pelo menos 2 batedores/hostis na via.'
    },
    {
      id: 'MISSION_1066_RESCUE',
      code: 'OP-02',
      title: 'Extração no Lote 1066 (Jardim & Casa)',
      sectorId: 'TRAVESSA_WE58',
      objectiveType: 'RESCUE_HOSTAGES',
      targetCount: 1,
      rewardRespect: 110,
      rewardBalance: 180,
      briefing: 'Abra o portão do 1066, use o jardim para cobertura e escolte/evacue refém até a Ambulância ou QG Sul.'
    },
    {
      id: 'MISSION_ARTERIAL_CONTROL',
      code: 'OP-03',
      title: 'Bloqueio do Cruzamento Diagonal',
      sectorId: 'CRUZAMENTO_ARTERIAL',
      objectiveType: 'CLEAR_SECTOR_HOSTILES',
      targetCount: 4,
      rewardRespect: 160,
      rewardBalance: 260,
      briefing: 'Rompa o cerco até o cruzamento arterial da Cidade Nova e neutralise/prenda 4 hostis no setor.'
    }
  ];

  const missionState = {
    activeMissionId: 'MISSION_WE58_SWEEP',
    progress: 0,
    completedIds: [],
    neutralizedInRun: 0,
    rescuedInRun: 0
  };

  function loadMissionState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.activeMissionId && MISSIONS.some(m => m.id === parsed.activeMissionId)) {
        missionState.activeMissionId = parsed.activeMissionId;
      }
      if (Array.isArray(parsed.completedIds)) {
        missionState.completedIds = parsed.completedIds;
      }
    } catch (_) {}
  }

  function saveMissionState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        activeMissionId: missionState.activeMissionId,
        completedIds: missionState.completedIds
      }));
    } catch (_) {}
  }

  function getActiveMission() {
    return MISSIONS.find(m => m.id === missionState.activeMissionId) || MISSIONS[0];
  }

  function recomputeProgress() {
    const m = getActiveMission();
    if (!m) return;

    if (m.objectiveType === 'FREE_ROAM') {
      missionState.progress = Math.min(m.targetCount, 1);
    } else if (m.objectiveType === 'RESCUE_HOSTAGES') {
      missionState.progress = Math.min(m.targetCount, missionState.rescuedInRun);
    } else {
      missionState.progress = Math.min(m.targetCount, missionState.neutralizedInRun);
    }

    if (m.objectiveType !== 'FREE_ROAM' && missionState.progress >= m.targetCount) {
      completeMission(m);
    }

    emitMissionSnapshot();
  }

  function completeMission(mission) {
    if (!mission) return;
    const firstTime = !missionState.completedIds.includes(mission.id);
    if (firstTime) {
      missionState.completedIds.push(mission.id);
      saveMissionState();
      window.Play18Bus?.emit('profile:add_respect', { amount: mission.rewardRespect });
      window.Play18Bus?.emit('profile:add_balance', { amount: mission.rewardBalance });
    }

    window.Play18Bus?.emit('ui:toast', {
      message: `Missão Concluída (${mission.code}): ${mission.title}!`
    });
    window.Play18Bus?.emit('accessibility:speak', {
      text: `Objetivo concluído: ${mission.title}.`
    });

    // Avança automaticamente para a próxima operação disponível na fila
    const curIdx = MISSIONS.findIndex(item => item.id === mission.id);
    const nextMission = MISSIONS[(curIdx + 1) % MISSIONS.length];
    if (nextMission) {
      selectMission(nextMission.id, true);
    }
  }

  function selectMission(missionId, silentToast = false) {
    const found = MISSIONS.find(m => m.id === missionId);
    if (!found) return false;

    missionState.activeMissionId = found.id;
    missionState.progress = 0;
    missionState.neutralizedInRun = 0;
    missionState.rescuedInRun = 0;
    saveMissionState();
    recomputeProgress();

    if (!silentToast) {
      window.Play18Bus?.emit('ui:toast', {
        message: `${found.code} • ${found.title}`
      });
    }
    return true;
  }

  function cycleNextMission() {
    const curIdx = MISSIONS.findIndex(m => m.id === missionState.activeMissionId);
    const next = MISSIONS[(curIdx + 1) % MISSIONS.length];
    if (next) selectMission(next.id, false);
  }

  function emitMissionSnapshot() {
    if (!window.Play18Bus) return;
    const m = getActiveMission();
    const snapshot = {
      activeMission: m,
      progress: missionState.progress,
      targetCount: m ? m.targetCount : 1,
      completedIds: [...missionState.completedIds]
    };
    window.Play18Bus.state.mission = snapshot;
    window.Play18Bus.emit('mission:updated', snapshot);
  }

  loadMissionState();
  recomputeProgress();

  if (window.Play18Bus) {
    window.Play18Bus.on('enemy:neutralized', () => {
      missionState.neutralizedInRun++;
      recomputeProgress();
    });

    window.Play18Bus.on('hostage:extracted', () => {
      missionState.rescuedInRun++;
      recomputeProgress();
    });

    window.Play18Bus.on('mission:select', ({ missionId }) => {
      selectMission(missionId, false);
    });

    window.Play18Bus.on('mission:cycle', () => {
      cycleNextMission();
    });

    window.Play18Bus.on('voice:command', ({ command }) => {
      const cmd = String(command || '').toLowerCase();
      if (cmd.includes('proxima missao') || cmd.includes('próxima missão') || cmd.includes('trocar missao')) {
        cycleNextMission();
      } else if (cmd.includes('modo livre') || cmd.includes('patrulha livre')) {
        selectMission('MISSION_FREE_ROAM', false);
      }
    });

    window.Play18Bus.registerModule(
      '15_diretor_missoes_fases',
      '15 • 15_diretor_missoes_fases.js (Diretor de Missões We 58, 1066 & Cidade Nova)'
    );
  }

  window.Play18Missions = {
    MISSIONS,
    getActiveMission,
    selectMission,
    cycleNextMission,
    getState: () => ({
      activeMissionId: missionState.activeMissionId,
      progress: missionState.progress,
      completedIds: [...missionState.completedIds]
    })
  };
})();
