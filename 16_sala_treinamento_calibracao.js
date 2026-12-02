(() => {
  // Módulo 16: Sala de Treinamento, Calibração Guiada & Saída Limpa p/ o Pátio do QG Sul
  // Permite testar tiro ao alvo, comando de voz, postura/mobilidade, foto/textura e sair direto pro pátio
  // sem travar exigindo 300 de Respeito da prova de CABO logo na entrada.

  const STORAGE_KEY = 'play18_mod16_treino_v1';

  const trainingState = {
    inTrainingRoom: true,
    steps: {
      voiceOrAimTested: false,
      shotFired: false,
      mobilityOrScanChecked: false
    },
    targetHits: 0,
    targets: [
      { id: 'alvo_01', label: 'Alvo Curto (15m)', distMeters: 15, hp: 50, maxHp: 50, hitCount: 0 },
      { id: 'alvo_02', label: 'Alvo Médio (45m)', distMeters: 45, hp: 50, maxHp: 50, hitCount: 0 },
      { id: 'alvo_03', label: 'Alvo Longo / Luneta (120m)', distMeters: 120, hp: 75, maxHp: 75, hitCount: 0 }
    ]
  };

  function loadTrainingState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (typeof parsed.inTrainingRoom === 'boolean') trainingState.inTrainingRoom = parsed.inTrainingRoom;
      if (typeof parsed.targetHits === 'number') trainingState.targetHits = Math.max(0, parsed.targetHits);
      if (parsed.steps && typeof parsed.steps === 'object') {
        trainingState.steps = { ...trainingState.steps, ...parsed.steps };
      }
    } catch (_) {}
  }

  function saveTrainingState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        inTrainingRoom: trainingState.inTrainingRoom,
        steps: trainingState.steps,
        targetHits: trainingState.targetHits
      }));
    } catch (_) {}
  }

  function hitTrainingTarget(targetId = null, damage = 25) {
    trainingState.steps.shotFired = true;
    trainingState.targetHits++;

    const target = targetId
      ? trainingState.targets.find(t => t.id === targetId)
      : trainingState.targets[trainingState.targetHits % trainingState.targets.length];

    if (target) {
      target.hitCount++;
      target.hp -= Math.max(5, Number(damage) || 25);
      if (target.hp <= 0) {
        target.hp = target.maxHp;
      }
    }

    saveTrainingState();
    emitTrainingSnapshot();

    window.Play18Bus?.emit('ui:toast', {
      message: `Estande: alvo atingido (${trainingState.targetHits} acerto(s))!`
    });
  }

  function markStepDone(stepKey, toastMsg = null) {
    if (!Object.prototype.hasOwnProperty.call(trainingState.steps, stepKey)) return;
    trainingState.steps[stepKey] = true;
    saveTrainingState();
    emitTrainingSnapshot();
    if (toastMsg) {
      window.Play18Bus?.emit('ui:toast', { message: toastMsg });
    }
  }

  // Sai da sala de treinamento direto para o Pátio Externo do QG Sul sem exigir 300 de Respeito
  function exitTrainingToQGSulPatio() {
    trainingState.inTrainingRoom = false;
    trainingState.steps.voiceOrAimTested = true;
    trainingState.steps.shotFired = true;
    trainingState.steps.mobilityOrScanChecked = true;
    saveTrainingState();

    if (window.Play18Profile?.completeCalibrationAndEnterPatio) {
      window.Play18Profile.completeCalibrationAndEnterPatio();
    } else if (window.Play18Bus) {
      window.Play18Bus.emit('training:complete_to_patio');
    }

    window.Play18Bus?.emit('map:spawn_pawn', {
      prefabId: 'QG_SUL_BASE',
      x: 0,
      z: 122,
      yaw: 0,
      persist: false
    });

    emitTrainingSnapshot();
  }

  function returnToTrainingRoom() {
    trainingState.inTrainingRoom = true;
    saveTrainingState();
    window.Play18Bus?.emit('sector:set', { sector: 'SALA DE TREINAMENTO (QG SUL)' });
    window.Play18Bus?.emit('ui:toast', { message: 'Retornou para a Sala de Treinamento e Calibração' });
    emitTrainingSnapshot();
  }

  function resetTargets() {
    trainingState.targets.forEach(t => {
      t.hp = t.maxHp;
      t.hitCount = 0;
    });
    trainingState.targetHits = 0;
    saveTrainingState();
    emitTrainingSnapshot();
    window.Play18Bus?.emit('ui:toast', { message: 'Alvos do estande resetados!' });
  }

  function emitTrainingSnapshot() {
    if (!window.Play18Bus) return;
    const snapshot = {
      inTrainingRoom: trainingState.inTrainingRoom,
      steps: { ...trainingState.steps },
      targetHits: trainingState.targetHits,
      targets: trainingState.targets.map(t => ({ ...t }))
    };
    window.Play18Bus.state.training = snapshot;
    window.Play18Bus.emit('training:updated', snapshot);
  }

  loadTrainingState();
  emitTrainingSnapshot();

  if (window.Play18Bus) {
    window.Play18Bus.on('combat:weapon_fired', ({ damage }) => {
      if (trainingState.inTrainingRoom) {
        hitTrainingTarget(null, damage || 25);
      }
    });

    window.Play18Bus.on('voice:command', ({ command }) => {
      const cmd = String(command || '').toLowerCase();
      if (!trainingState.steps.voiceOrAimTested) {
        trainingState.steps.voiceOrAimTested = true;
        saveTrainingState();
        emitTrainingSnapshot();
      }
      if (
        cmd.includes('sair do treino') ||
        cmd.includes('ir para o patio') ||
        cmd.includes('ir para o pátio') ||
        cmd.includes('qg sul') ||
        cmd.includes('concluir treino')
      ) {
        exitTrainingToQGSulPatio();
      } else if (cmd.includes('voltar treino') || cmd.includes('sala de treinamento')) {
        returnToTrainingRoom();
      } else if (cmd.includes('resetar alvos')) {
        resetTargets();
      }
    });

    window.Play18Bus.on('skeleton:updated', () => {
      if (!trainingState.steps.mobilityOrScanChecked) {
        trainingState.steps.mobilityOrScanChecked = true;
        saveTrainingState();
        emitTrainingSnapshot();
      }
    });

    window.Play18Bus.on('training:exit_to_patio', () => exitTrainingToQGSulPatio());
    window.Play18Bus.on('training:enter_room', () => returnToTrainingRoom());
    window.Play18Bus.on('training:reset_targets', () => resetTargets());

    window.Play18Bus.registerModule(
      '16_sala_treinamento_calibracao',
      '16 • 16_sala_treinamento_calibracao.js (Treino, Alvos & Saída Direta p/ QG Sul)'
    );
  }

  window.Play18Training = {
    hitTrainingTarget,
    markStepDone,
    exitTrainingToQGSulPatio,
    returnToTrainingRoom,
    resetTargets,
    getState: () => ({
      inTrainingRoom: trainingState.inTrainingRoom,
      steps: { ...trainingState.steps },
      targetHits: trainingState.targetHits,
      targets: trainingState.targets.map(t => ({ ...t }))
    })
  };
})();
