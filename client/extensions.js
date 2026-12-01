function createExtensions(wallpaperLayer) {
  // ── 1. Click & Trail FX Canvas (0fps when idle) ──
  const canvas = el('canvas', { id: 'agy-we-fx-canvas' });
  stampNoTr(canvas);
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const particles = [];
  let fxRaf = 0;
  let lastTrailAt = 0;

  function resizeFx() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function fxColor() {
    const s = state.settings;
    return (s && s.fxColor) || (s && s.accent) || '#669DF6';
  }

  function stepFx() {
    fxRaf = 0;
    const s = state.settings;
    if (!ctx || !s || !s.fxEnabled) {
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.length = 0;
      return;
    }
    resizeFx();
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    ctx.clearRect(0, 0, w, h);

    const now = performance.now();
    const alphaMul = (s.fxOpacity ?? 85) / 100;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      const t = (now - p.t0) / p.life;
      if (t >= 1) {
        particles.splice(i, 1);
        continue;
      }
      const ease = 1 - t;
      ctx.save();
      ctx.globalAlpha = ease * alphaMul;
      ctx.strokeStyle = p.color;
      ctx.fillStyle = p.color;
      if (p.glow > 0) {
        ctx.shadowColor = p.color;
        ctx.shadowBlur = p.glow * 0.3;
      }
      if (p.kind === 'ripple') {
        ctx.lineWidth = 2.2 * ease + 0.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 6 + t * p.size * 0.55, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'spark' || p.kind === 'star') {
        const px = p.x + p.vx * t;
        const py = p.y + p.vy * t;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1.2, p.r * ease), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'trail') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.8, p.r * ease), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (particles.length > 0) {
      fxRaf = requestAnimationFrame(stepFx);
    }
  }

  function kickFx() {
    if (!fxRaf && particles.length > 0) fxRaf = requestAnimationFrame(stepFx);
  }

  const onFxDown = (e) => {
    const s = state.settings;
    if (!s || !s.fxEnabled || !s.fxClick) return;
    const color = fxColor();
    const now = performance.now();
    if (s.fxClickStyle === 'ripple') {
      particles.push({ kind: 'ripple', x: e.clientX, y: e.clientY, size: s.fxClickSize || 120, glow: s.fxClickGlow || 60, color, t0: now, life: 520 });
    } else {
      const cnt = s.fxClickStyle === 'star' ? 10 : 14;
      const spread = (s.fxClickSize || 120) * 0.6;
      for (let i = 0; i < cnt; i++) {
        const ang = (Math.PI * 2 * i) / cnt + Math.random() * 0.4;
        const spd = spread * (0.45 + Math.random() * 0.7);
        particles.push({
          kind: s.fxClickStyle,
          x: e.clientX,
          y: e.clientY,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: s.fxClickStyle === 'star' ? 4 : 3,
          glow: s.fxClickGlow || 60,
          color,
          t0: now,
          life: 460,
        });
      }
    }
    kickFx();
  };

  const onFxMove = (e) => {
    const s = state.settings;
    if (!s || !s.fxEnabled || !s.fxTrail) return;
    const now = performance.now();
    if (now - lastTrailAt < 14) return;
    lastTrailAt = now;
    const life = s.fxTrailLength || 320;
    const jx = s.fxTrailStyle === 'sparkle' ? (Math.random() - 0.5) * 14 : 0;
    const jy = s.fxTrailStyle === 'sparkle' ? (Math.random() - 0.5) * 14 : 0;
    particles.push({
      kind: 'trail',
      x: e.clientX + jx,
      y: e.clientY + jy,
      r: (s.fxTrailWidth || 3) * (s.fxTrailStyle === 'dots' ? 1.3 : 1),
      glow: s.fxTrailGlow || 60,
      color: fxColor(),
      t0: now,
      life,
    });
    if (particles.length > 220) particles.splice(0, particles.length - 220);
    kickFx();
  };

  document.addEventListener('pointerdown', onFxDown, { passive: true });
  document.addEventListener('pointermove', onFxMove, { passive: true });

  // ── 2. 3D Parallax (0fps when settled) ──
  let targetNx = 0;
  let targetNy = 0;
  let curNx = 0;
  let curNy = 0;
  let pxRaf = 0;

  function stepParallax() {
    pxRaf = 0;
    const s = state.settings;
    const stage = wallpaperLayer.getStageEl();
    if (!s || !s.parallaxEnabled) {
      if (stage) stage.style.translate = '';
      const rope = document.getElementById('agy-we-rope');
      if (rope) rope.style.translate = '';
      return;
    }
    const factor = 1 / Math.max(2, Number(s.parallaxSmoothness) || 12);
    curNx += (targetNx - curNx) * factor;
    curNy += (targetNy - curNy) * factor;
    if (stage) {
      const d = Number(s.parallaxWallpaperDepth) || 18;
      stage.style.translate = `${(-curNx * d).toFixed(2)}px ${(-curNy * d).toFixed(2)}px`;
    }
    const rope = document.getElementById('agy-we-rope');
    if (rope && !rope.classList.contains('dragging')) {
      const md = Number(s.parallaxMascotDepth) || 26;
      rope.style.translate = `${(curNx * md).toFixed(2)}px ${(curNy * md * 0.5).toFixed(2)}px`;
    }
    if (Math.abs(targetNx - curNx) > 0.002 || Math.abs(targetNy - curNy) > 0.002) {
      pxRaf = requestAnimationFrame(stepParallax);
    }
  }

  const onParallaxMove = (e) => {
    const s = state.settings;
    if (!s || !s.parallaxEnabled) return;
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    targetNx = (e.clientX / w - 0.5) * 2;
    targetNy = (e.clientY / h - 0.5) * 2;
    if (!pxRaf) pxRaf = requestAnimationFrame(stepParallax);
  };
  document.addEventListener('pointermove', onParallaxMove, { passive: true });

  // ── 3. Custom Fonts & Caret ──
  function syncFonts(s) {
    const existing = document.getElementById('agy-we-font-css');
    if (!s || (!s.fontCustom && !s.caretColor)) {
      existing?.remove();
      return;
    }
    const rules = [];
    if (s.fontCustom) {
      if (s.chatFont) {
        const f = JSON.stringify(s.chatFont);
        rules.push(`:is([data-testid="conversation-view"], [data-testid="planner-response-text"], [data-testid="user-message-content"]) { font-family: ${f}, system-ui, sans-serif !important; }`);
      }
      if (s.codeFont) {
        const cf = JSON.stringify(s.codeFont);
        rules.push(`:is(pre, code, .monaco-editor) { font-family: ${cf}, ui-monospace, monospace !important; }`);
      }
      if (s.fontSizeScale && s.fontSizeScale !== 100) {
        rules.push(`[data-testid="conversation-view"] { font-size: ${(s.fontSizeScale / 100).toFixed(2)}rem !important; }`);
      }
    }
    if (s.caretColor) {
      rules.push(`body textarea, body input, body [contenteditable="true"] { caret-color: ${s.caretColor} !important; }`);
    }
    if (!rules.length) {
      existing?.remove();
      return;
    }
    const st = existing || document.createElement('style');
    st.id = 'agy-we-font-css';
    stampNoTr(st);
    st.textContent = rules.join('\n');
    if (!st.parentNode) (document.head || document.documentElement).appendChild(st);
  }

  // ── 4. Session Avatars ──
  let avatarTimer = null;
  function syncAvatars(s) {
    document.documentElement.style.setProperty('--agy-we-avatar-sz', `${s?.avatarSize || 28}px`);
    if (!s || !s.avatarEnabled) {
      document.querySelectorAll('.agy-we-msg-avatar').forEach((n) => n.remove());
      return;
    }
    const injectInto = (selector, side) => {
      for (const node of document.querySelectorAll(selector)) {
        if (node.querySelector(':scope > .agy-we-msg-avatar')) continue;
        const img = el('img', {
          className: 'agy-we-msg-avatar',
          src: `${BASE_URL}/avatar/${side}?v=${encodeURIComponent(side === 'user' ? s.userAvatarFile || '' : s.assistantAvatarFile || '')}`,
        });
        stampNoTr(img);
        node.prepend(img);
      }
    };
    injectInto('[data-testid="user-message-bubble"]', 'user');
    injectInto('[data-testid="agent-response"]', 'assistant');
  }

  const avatarObs = new MutationObserver(() => {
    if (!state.settings?.avatarEnabled) return;
    if (avatarTimer) clearTimeout(avatarTimer);
    avatarTimer = setTimeout(() => syncAvatars(state.settings), 120);
  });
  avatarObs.observe(document.body, { childList: true, subtree: true });

  function sync(s) {
    if (!s) return;
    if (!s.fxEnabled && fxRaf) {
      cancelAnimationFrame(fxRaf);
      fxRaf = 0;
      particles.length = 0;
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    if (!s.parallaxEnabled) {
      if (pxRaf) { cancelAnimationFrame(pxRaf); pxRaf = 0; }
      const stage = wallpaperLayer.getStageEl();
      if (stage) stage.style.translate = '';
      const rope = document.getElementById('agy-we-rope');
      if (rope) rope.style.translate = '';
    }
    syncFonts(s);
    syncAvatars(s);
  }

  addCleanup(() => {
    if (fxRaf) cancelAnimationFrame(fxRaf);
    if (pxRaf) cancelAnimationFrame(pxRaf);
    if (avatarTimer) clearTimeout(avatarTimer);
    avatarObs.disconnect();
    document.removeEventListener('pointerdown', onFxDown);
    document.removeEventListener('pointermove', onFxMove);
    document.removeEventListener('pointermove', onParallaxMove);
    document.getElementById('agy-we-font-css')?.remove();
    document.querySelectorAll('.agy-we-msg-avatar').forEach((n) => n.remove());
    canvas.remove();
  });

  return { sync };
}
