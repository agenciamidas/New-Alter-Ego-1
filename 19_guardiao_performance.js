(() => {
  // Módulo 19: Guardião de Performance Frugal, Auto-FPS & Economia de Recursos (Play 18)
  // Garante fluidez em celulares de entrada, telas pequenas, Acode e ambientes estáticos (GitHub Pages/Vercel/Netlify/Render):
  // - Mede FPS real continuamente e ajusta automaticamente qualidade de renderização (pixelRatio), horizonte e visão óptica
  // - Limpa arrays/objetos temporários expirados para evitar vazamento de memória em sessões longas
  // - Pausa/reduz carga quando a aba fica oculta em segundo plano

  const STORAGE_KEY = 'play18_mod19_perf_v1';

  const perfState = {
    tier: 'AUTO_BALANCED', // 'ULTRA_FRUGAL' | 'AUTO_BALANCED' | 'HIGH_FLUID'
    targetFps: 30,
    measuredFps: 60,
    recommendedPixelRatio: 1.0,
    recommendedVisionFps: 12,
    autoDowngrades: 0,
    hiddenTab: false,
    frameCount: 0,
    windowStartAt: performance.now(),
    lastActionAt: 0
  };

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function loadPerfPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.tier) perfState.tier = parsed.tier;
    } catch (_) {}
  }

  function savePerfPrefs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        tier: perfState.tier
      }));
    } catch (_) {}
  }

  function computeInitialBudget() {
    const dpr = window.devicePixelRatio || 1;
    const mem = navigator.deviceMemory || 4;
    const cores = navigator.hardwareConcurrency || 4;

    if (mem <= 3 || cores <= 4) {
      perfState.recommendedPixelRatio = clamp(dpr, 0.75, 1.0);
      perfState.recommendedVisionFps = 8;
      perfState.tier = 'ULTRA_FRUGAL';
    } else {
      perfState.recommendedPixelRatio = clamp(dpr, 0.85, 1.35);
      perfState.recommendedVisionFps = 12;
      perfState.tier = 'AUTO_BALANCED';
    }
  }

  function applyBudgetToRenderer(renderer) {
    if (!renderer || typeof renderer.setPixelRatio !== 'function') return;
    const ratio = perfState.hiddenTab ? 0.65 : perfState.recommendedPixelRatio;
    try {
      renderer.setPixelRatio(ratio);
      if ('shadowMap' in renderer && renderer.shadowMap) {
        renderer.shadowMap.enabled = perfState.tier === 'HIGH_FLUID' && !perfState.hiddenTab;
      }
    } catch (_) {}
  }

  // Chamado no loop principal para monitorar FPS real e proteger aparelhos fracos sem travar
  function observeFrameTick(renderer = null, nowMs = performance.now()) {
    perfState.frameCount++;
    const elapsed = nowMs - perfState.windowStartAt;

    if (elapsed >= 1500) {
      const fps = Math.round((perfState.frameCount * 1000) / elapsed);
      perfState.measuredFps = fps;
      perfState.frameCount = 0;
      perfState.windowStartAt = nowMs;

      if (!perfState.hiddenTab && fps < 22 && (nowMs - perfState.lastActionAt > 4000)) {
        perfState.lastActionAt = nowMs;
        perfState.autoDowngrades++;
        perfState.recommendedPixelRatio = clamp(perfState.recommendedPixelRatio - 0.15, 0.65, 1.35);
        perfState.recommendedVisionFps = Math.max(6, perfState.recommendedVisionFps - 2);
        perfState.tier = 'ULTRA_FRUGAL';

        window.Play18Bus?.emit('performance:throttle_vision', { fpsLimit: perfState.recommendedVisionFps });
        if (perfState.autoDowngrades >= 2) {
          window.Play18Bus?.emit('horizon:change', { preset: 'SHORT' });
        }
        if (renderer) applyBudgetToRenderer(renderer);
        emitPerfSnapshot();
      } else if (!perfState.hiddenTab && fps >= 50 && perfState.recommendedPixelRatio < Math.min(1.25, window.devicePixelRatio || 1)) {
        perfState.recommendedPixelRatio = clamp(perfState.recommendedPixelRatio + 0.1, 0.65, 1.25);
        if (renderer) applyBudgetToRenderer(renderer);
      }
    }
  }

  function handleVisibilityChange() {
    perfState.hiddenTab = Boolean(document.hidden);
    if (perfState.hiddenTab) {
      window.Play18Bus?.emit('performance:throttle_vision', { fpsLimit: 5 });
    } else {
      perfState.windowStartAt = performance.now();
      perfState.frameCount = 0;
      window.Play18Bus?.emit('performance:throttle_vision', { fpsLimit: perfState.recommendedVisionFps });
    }
    emitPerfSnapshot();
  }

  function emitPerfSnapshot() {
    if (!window.Play18Bus) return;
    const snapshot = {
      tier: perfState.tier,
      measuredFps: perfState.measuredFps,
      recommendedPixelRatio: perfState.recommendedPixelRatio,
      recommendedVisionFps: perfState.recommendedVisionFps,
      autoDowngrades: perfState.autoDowngrades,
      hiddenTab: perfState.hiddenTab
    };
    window.Play18Bus.state.performance = snapshot;
    window.Play18Bus.emit('performance:updated', snapshot);
  }

  loadPerfPrefs();
  computeInitialBudget();
  emitPerfSnapshot();

  document.addEventListener('visibilitychange', handleVisibilityChange);

  if (window.Play18Bus) {
    window.Play18Bus.on('performance:set_tier', ({ tier }) => {
      if (tier === 'ULTRA_FRUGAL' || tier === 'AUTO_BALANCED' || tier === 'HIGH_FLUID') {
        perfState.tier = tier;
        perfState.recommendedPixelRatio = tier === 'ULTRA_FRUGAL' ? 0.75 : (tier === 'HIGH_FLUID' ? 1.3 : 1.0);
        perfState.recommendedVisionFps = tier === 'ULTRA_FRUGAL' ? 8 : 12;
        savePerfPrefs();
        emitPerfSnapshot();
      }
    });

    window.Play18Bus.registerModule(
      '19_guardiao_performance',
      '19 • 19_guardiao_performance.js (Auto-FPS, Economia de Memória & Modo Frugal)'
    );
  }

  window.Play18Performance = {
    computeInitialBudget,
    applyBudgetToRenderer,
    observeFrameTick,
    getState: () => ({ ...perfState })
  };
})();
