(() => {
  "use strict";

  const canvas = document.getElementById("stage");
  const ctx = canvas.getContext("2d", { alpha: false });

  // Offscreen copy canvas used only for horizontal-slice crackling glitch passes
  const glitchCanvas = document.createElement("canvas");
  const glitchCtx = glitchCanvas.getContext("2d");

  let W = 1280;
  let H = 720;
  let DPR = Math.min(window.devicePixelRatio || 1, 2);

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    glitchCanvas.width = Math.max(1, Math.floor(W));
    glitchCanvas.height = Math.max(1, Math.floor(H));
  }
  window.addEventListener("resize", resize);
  resize();

  // ── Offscreen buffers for background demoscene effects ───────────────────
  const plasmaCanvas = document.createElement("canvas");
  plasmaCanvas.width = 160;
  plasmaCanvas.height = 96;
  const plasmaCtx = plasmaCanvas.getContext("2d");
  const plasmaImg = plasmaCtx.createImageData(plasmaCanvas.width, plasmaCanvas.height);

  const metaCanvas = document.createElement("canvas");
  metaCanvas.width = 156;
  metaCanvas.height = 92;
  const metaCtx = metaCanvas.getContext("2d");
  const metaImg = metaCtx.createImageData(metaCanvas.width, metaCanvas.height);

  const halftoneCanvas = document.createElement("canvas");
  halftoneCanvas.width = 12;
  halftoneCanvas.height = 12;
  const htCtx = halftoneCanvas.getContext("2d");
  htCtx.fillStyle = "rgba(15, 28, 36, 0.08)";
  htCtx.beginPath();
  htCtx.arc(3, 3, 1.25, 0, Math.PI * 2);
  htCtx.arc(9, 9, 1.25, 0, Math.PI * 2);
  htCtx.fill();
  const halftonePattern = ctx.createPattern(halftoneCanvas, "repeat");

  // ── Assets: Swedish west coast torn-magazine cutouts + 4 Varberg photos ──
  const CUTOUT_NAMES = [
    "spermwhale", "wave1", "wave2", "crab", "flatfish", "ferret", "seal", "seagull",
  ];
  const cutouts = {};
  for (const name of CUTOUT_NAMES) {
    const img = new Image();
    img.src = `assets/${name}.png`;
    cutouts[name] = img;
  }

  const SLIDES = [
    { src: "assets/varberg_fastning.jpg",   title: "VARBERGS FÄSTNING",  tilt: -0.022, exitDir: -1 },
    { src: "assets/varberg_kallbadhus.jpg", title: "KALLBADHUSET",       tilt:  0.020, exitDir:  1 },
    { src: "assets/varberg_apelviken.jpg",  title: "APELVIKEN",          tilt: -0.016, exitDir:  1 },
    { src: "assets/varberg_subbe_fyr.jpg",  title: "SUBBE FYR",          tilt:  0.024, exitDir: -1 },
  ];
  for (const slide of SLIDES) {
    const img = new Image();
    img.src = slide.src;
    slide.img = img;
  }

  // ── Continuous stereo Web Audio ocean surf ("havsbrus") ───────────────────
  let audioCtx = null;
  let oceanMaster = null;
  let oceanStarted = false;

  function createPinkNoiseBuffer(ac, seconds = 6) {
    const len = ac.sampleRate * seconds;
    const buf = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const out = buf.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
        b6 = white * 0.115926;
      }
    }
    return buf;
  }

  function createBrownNoiseBuffer(ac, seconds = 6) {
    const len = ac.sampleRate * seconds;
    const buf = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const out = buf.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        out[i] = last * 2.8;
      }
    }
    return buf;
  }

  function startOceanAmbience() {
    if (!audioCtx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        audioCtx = new AC();
      } catch {
        return;
      }
    }

    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    if (oceanStarted) return;
    oceanStarted = true;

    oceanMaster = audioCtx.createGain();
    oceanMaster.gain.setValueAtTime(0.001, audioCtx.currentTime);
    oceanMaster.gain.linearRampToValueAtTime(0.55, audioCtx.currentTime + 2.2);
    oceanMaster.connect(audioCtx.destination);

    // Layer 1: deep rolling ocean rumble (brown noise)
    const brownSrc = audioCtx.createBufferSource();
    brownSrc.buffer = createBrownNoiseBuffer(audioCtx, 8);
    brownSrc.loop = true;
    const rumbleFilter = audioCtx.createBiquadFilter();
    rumbleFilter.type = "lowpass";
    rumbleFilter.frequency.value = 260;
    rumbleFilter.Q.value = 0.6;
    const rumbleGain = audioCtx.createGain();
    rumbleGain.gain.value = 0.52;

    const lfoRumble = audioCtx.createOscillator();
    lfoRumble.frequency.value = 0.095; // ~10.5s wave cycle
    const lfoRumbleDepth = audioCtx.createGain();
    lfoRumbleDepth.gain.value = 140;
    lfoRumble.connect(lfoRumbleDepth);
    lfoRumbleDepth.connect(rumbleFilter.frequency);
    lfoRumble.start();

    brownSrc.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(oceanMaster);
    brownSrc.start();

    // Layer 2: foamy shoreline surf / "havsbrus" (stereo pink noise)
    const pinkSrc = audioCtx.createBufferSource();
    pinkSrc.buffer = createPinkNoiseBuffer(audioCtx, 8);
    pinkSrc.loop = true;
    const surfFilter = audioCtx.createBiquadFilter();
    surfFilter.type = "lowpass";
    surfFilter.frequency.value = 820;
    surfFilter.Q.value = 0.5;
    const surfGain = audioCtx.createGain();
    surfGain.gain.value = 0.42;

    const lfoSurf = audioCtx.createOscillator();
    lfoSurf.frequency.value = 0.135; // ~7.4s unsynced surf swell
    const lfoSurfFreq = audioCtx.createGain();
    lfoSurfFreq.gain.value = 540;
    const lfoSurfVol = audioCtx.createGain();
    lfoSurfVol.gain.value = 0.28;
    lfoSurf.connect(lfoSurfFreq);
    lfoSurfFreq.connect(surfFilter.frequency);
    lfoSurf.connect(lfoSurfVol);
    lfoSurfVol.connect(surfGain.gain);
    lfoSurf.start();

    pinkSrc.connect(surfFilter);
    surfFilter.connect(surfGain);
    surfGain.connect(oceanMaster);
    pinkSrc.start();
  }

  // Try starting immediately; unlock cleanly on first gesture if browser suspends audio
  startOceanAmbience();
  const unlock = () => {
    startOceanAmbience();
    if (audioCtx && audioCtx.state === "running") {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("click", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("touchstart", unlock);
    }
  };
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("click", unlock, { passive: true });
  window.addEventListener("keydown", unlock, { passive: true });
  window.addEventListener("touchstart", unlock, { passive: true });

  // ── Parallax bubbles ──────────────────────────────────────────────────────
  const bubbles = Array.from({ length: 78 }, (_, i) => ({
    x: Math.random(),
    y: Math.random(),
    r: 1.2 + (i % 5) * 1.1 + Math.random() * 1.6,
    speed: 0.012 + Math.random() * 0.042,
    wobble: Math.random() * Math.PI * 2,
    depth: 0.35 + Math.random() * 0.65,
  }));

  // ── Viewer & glitch timing state ──────────────────────────────────────────
  const HOLD_DURATION = 6.5;       // calmer pause on each Varberg photo
  const TRANSITION_DURATION = 3.0; // unhurried drifting glide between photos
  const SLIDE_CYCLE = HOLD_DURATION + TRANSITION_DURATION;
  const BG_CYCLE = SLIDE_CYCLE;    // switch background effect in sync with each photo
  const MOTION_SCALE = 0.52;       // slower, more harmonious ocean motion

  let globalTime = 0;

  // Occasional crackling glitch scheduler (every ~2.8–5.8 seconds)
  let nextGlitchAt = 2.4 + Math.random() * 2.4;
  let glitchTimeLeft = 0;
  let glitchStrength = 0;

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  // Very subtle calm float micro-jitter (amplifies briefly only during glitch)
  function subtleJitter(seed, amp) {
    if (glitchTimeLeft > 0) {
      const f = Math.floor(globalTime * 42);
      const r = Math.sin(f * 127.1 + seed * 311.7) * 43758.5453;
      return ((r - Math.floor(r)) * 2 - 1) * amp * 5.2 * glitchStrength;
    }
    return Math.sin(globalTime * 1.1 + seed * 2.7) * amp * 0.35;
  }

  // ── Helper: draw torn-magazine cutout ─────────────────────────────────────
  function drawCutout(name, x, y, width, opts = {}) {
    const img = cutouts[name];
    if (!img || !img.complete || img.naturalWidth === 0) return;

    const aspect = img.naturalHeight / img.naturalWidth;
    const w = width;
    const h = width * aspect;
    const {
      rot = 0,
      flipX = false,
      alpha = 1,
      shadow = 10,
      seed = 1,
    } = opts;

    const jx = subtleJitter(seed + 1, 1.4);
    const jy = subtleJitter(seed + 2, 1.2);
    const jr = subtleJitter(seed + 3, 0.006);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x + jx, y + jy);
    ctx.rotate(rot + jr);
    if (flipX) ctx.scale(-1, 1);

    if (shadow > 0) {
      ctx.shadowColor = "rgba(2, 10, 18, 0.44)";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = shadow;
      ctx.shadowOffsetY = shadow * 1.05;
    }
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  function drawBubbles(t, tint = "rgba(215, 250, 255, 0.36)") {
    ctx.save();
    for (const b of bubbles) {
      const py = ((b.y - t * b.speed) % 1 + 1) % 1;
      const px = b.x + Math.sin(t * 1.15 + b.wobble) * 0.011 * b.depth;
      const x = px * W;
      const y = py * H;
      ctx.strokeStyle = tint;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(x, y, b.r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "rgba(255,255,255,0.4)";
      ctx.beginPath();
      ctx.arc(x - b.r * 0.3, y - b.r * 0.3, b.r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ── Background demoscene effect renderers (no labels/scrollers) ───────────
  function drawCopperBar(y, height, cTop, cMid, cBot) {
    const grad = ctx.createLinearGradient(0, y - height / 2, 0, y + height / 2);
    grad.addColorStop(0, cTop);
    grad.addColorStop(0.45, cMid);
    grad.addColorStop(0.55, "#fffaf0");
    grad.addColorStop(1, cBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, y - height / 2, W, height);
  }

  function drawBgCopper(t) {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#041427");
    bg.addColorStop(0.45, "#072c47");
    bg.addColorStop(0.75, "#0a4661");
    bg.addColorStop(1, "#031624");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(W * 0.5, H * 0.36);
    ctx.rotate(t * 0.045);
    for (let i = 0; i < 16; i++) {
      ctx.rotate((Math.PI * 2) / 16);
      ctx.fillStyle = i % 2 === 0 ? "rgba(255, 224, 150, 0.04)" : "rgba(37, 229, 216, 0.025)";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-42, -W);
      ctx.lineTo(42, -W);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    const bars = [
      { top: "#3d0c24", mid: "#ff6b4a", bot: "#42112a", amp: 88, freq: 1.05, phase: 0.0, h: 32 },
      { top: "#063b47", mid: "#25e5d8", bot: "#063b47", amp: 112, freq: 0.90, phase: 1.3, h: 36 },
      { top: "#4a2a04", mid: "#ffbe55", bot: "#4a2a04", amp: 76, freq: 1.30, phase: 2.5, h: 28 },
      { top: "#0c2c52", mid: "#47b5ff", bot: "#0c2c52", amp: 102, freq: 1.00, phase: 3.7, h: 32 },
    ];
    for (const b of bars) {
      drawCopperBar(H * 0.42 + Math.sin(t * b.freq + b.phase) * b.amp, b.h, b.top, b.mid, b.bot);
    }
  }

  function drawBgPlasma(t) {
    const pw = plasmaCanvas.width;
    const ph = plasmaCanvas.height;
    const data = plasmaImg.data;
    const speed = t * 1.15;
    let idx = 0;
    for (let y = 0; y < ph; y++) {
      const ny = y * 0.09;
      const v2 = Math.sin(ny * 1.15 + speed * 0.65);
      for (let x = 0; x < pw; x++) {
        const nx = x * 0.08;
        const v1 = Math.sin(nx + speed);
        const v3 = Math.sin((nx + ny) * 0.8 - speed * 0.5);
        const cx = nx - pw * 0.04 + Math.sin(speed * 0.35) * 2.0;
        const cy = ny - ph * 0.045 + Math.cos(speed * 0.3) * 1.6;
        const v4 = Math.sin(Math.sqrt(cx * cx + cy * cy) * 1.35 - speed);
        const v = (v1 + v2 + v3 + v4) * 0.25;
        data[idx++] = Math.max(0, Math.min(255, 16 + Math.sin(v * Math.PI + 2.3) * 85));
        data[idx++] = Math.max(0, Math.min(255, 58 + Math.sin(v * Math.PI + 0.5) * 95));
        data[idx++] = Math.max(0, Math.min(255, 96 + Math.cos(v * Math.PI + 0.2) * 95));
        data[idx++] = 255;
      }
    }
    plasmaCtx.putImageData(plasmaImg, 0, 0);
    ctx.drawImage(plasmaCanvas, 0, 0, W, H);
  }

  function drawBgHorizon(t) {
    const horizonY = H * 0.44;
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
    sky.addColorStop(0, "#05192e");
    sky.addColorStop(0.55, "#114b5f");
    sky.addColorStop(0.88, "#d97706");
    sky.addColorStop(1, "#e85d3f");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, horizonY);

    const sunR = Math.min(115, H * 0.19);
    const sunX = W * 0.5;
    const sunY = horizonY - sunR * 0.2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.clip();
    const sg = ctx.createLinearGradient(0, sunY - sunR, 0, sunY + sunR);
    sg.addColorStop(0, "#fef08a");
    sg.addColorStop(0.55, "#fb923c");
    sg.addColorStop(1, "#be123c");
    ctx.fillStyle = sg;
    ctx.fillRect(sunX - sunR, sunY - sunR, sunR * 2, sunR * 2);
    ctx.fillStyle = "#124258";
    for (let i = 0; i < 5; i++) {
      ctx.fillRect(sunX - sunR, sunY + 8 + i * (sunR * 0.18), sunR * 2, 2 + i * 2);
    }
    ctx.restore();

    const planeH = H - horizonY;
    const rowStep = 4;
    const scrollZ = t * 2.9;
    const camX = Math.sin(t * 0.42) * 1.3;
    for (let py = 0; py < planeH; py += rowStep) {
      const y = horizonY + py;
      const dist = (planeH * 0.62) / (py + 6);
      const rowIdx = Math.floor((dist + scrollZ) * 1.1);
      const fog = Math.min(1, py / (planeH * 0.5));
      for (let c = -16; c <= 16; c++) {
        const x0 = W * 0.5 + ((c - camX) / dist) * W * 0.24;
        const x1 = W * 0.5 + ((c + 1 - camX) / dist) * W * 0.24;
        if (x1 < 0 || x0 > W) continue;
        ctx.fillStyle = (rowIdx + c) & 1
          ? `rgba(37, 229, 216, ${0.14 + fog * 0.45})`
          : `rgba(6, 32, 52, ${0.46 + fog * 0.48})`;
        ctx.fillRect(Math.floor(x0), y, Math.ceil(x1 - x0) + 1, rowStep + 0.5);
      }
    }
  }

  function drawBgMetaballs(t) {
    const mw = metaCanvas.width;
    const mh = metaCanvas.height;
    const data = metaImg.data;
    const balls = [];
    for (let i = 0; i < 6; i++) {
      const a = t * (0.45 + i * 0.1) + i * 1.05;
      balls.push({
        x: mw * 0.5 + Math.cos(a) * (mw * 0.34) * Math.sin(t * 0.3 + i),
        y: mh * 0.5 + Math.sin(a * 1.2) * (mh * 0.30),
        r: 13 + (i % 3) * 4.5,
      });
    }
    let idx = 0;
    for (let y = 0; y < mh; y++) {
      for (let x = 0; x < mw; x++) {
        let sum = 0;
        for (let i = 0; i < 6; i++) {
          const dx = x - balls[i].x;
          const dy = y - balls[i].y;
          sum += (balls[i].r * balls[i].r) / (dx * dx + dy * dy + 1);
        }
        if (sum > 1.15) {
          const s = Math.min(1, (sum - 1.15) * 0.5);
          data[idx++] = 30 + s * 175;
          data[idx++] = 175 + s * 60;
          data[idx++] = 195 + s * 50;
        } else if (sum > 0.96) {
          data[idx++] = 12;
          data[idx++] = 24;
          data[idx++] = 34;
        } else if (sum > 0.78) {
          data[idx++] = 228;
          data[idx++] = 222;
          data[idx++] = 205;
        } else {
          const g = y / mh;
          data[idx++] = 5 + g * 12;
          data[idx++] = 24 + g * 42;
          data[idx++] = 44 + g * 46;
        }
        data[idx++] = 255;
      }
    }
    metaCtx.putImageData(metaImg, 0, 0);
    ctx.drawImage(metaCanvas, 0, 0, W, H);

    // Subtle vertical raster twister ribbons flanking the sides
    const ribbonCount = 24;
    for (let i = 0; i < ribbonCount; i++) {
      const y = (i / ribbonCount) * H;
      const rh = H / ribbonCount + 1;
      const twistL = 16 + Math.sin(t * 2.4 + i * 0.35) * 12;
      const twistR = 16 + Math.cos(t * 2.4 + i * 0.35) * 12;
      ctx.fillStyle = i % 2 === 0 ? "rgba(255, 107, 74, 0.72)" : "rgba(255, 184, 77, 0.72)";
      ctx.fillRect(0, y, twistL, rh);
      ctx.fillStyle = i % 2 === 0 ? "rgba(37, 229, 216, 0.72)" : "rgba(244, 239, 226, 0.72)";
      ctx.fillRect(W - twistR, y, twistR, rh);
    }
  }

  const BG_RENDERERS = [drawBgCopper, drawBgPlasma, drawBgHorizon, drawBgMetaballs];

  function drawBackground(switchTime, motionTime) {
    const pos = (switchTime / BG_CYCLE) % BG_RENDERERS.length;
    const idxA = Math.floor(pos);
    const idxB = (idxA + 1) % BG_RENDERERS.length;
    const frac = pos - idxA;

    BG_RENDERERS[idxA](motionTime);
    if (frac > 0.68) {
      const fade = easeInOutCubic((frac - 0.68) / 0.32);
      ctx.save();
      ctx.globalAlpha = fade;
      BG_RENDERERS[idxB](motionTime);
      ctx.restore();
    }

    // Soften background slightly so the framed Varberg photo is the clear star
    ctx.fillStyle = "rgba(4, 18, 30, 0.26)";
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = halftonePattern;
    ctx.fillRect(0, 0, W, H);
  }

  // ── Framed floating photo card (swappable inner content) ──────────────────
  function renderFrameContent(slide, fx, fy, fw, fh) {
    const img = slide.img;
    if (!img || !img.complete || img.naturalWidth === 0) {
      ctx.fillStyle = "#123247";
      ctx.fillRect(fx, fy, fw, fh);
      return;
    }
    // Cover-fit image cleanly inside the frame
    const imgAspect = img.naturalWidth / img.naturalHeight;
    const boxAspect = fw / fh;
    let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
    if (imgAspect > boxAspect) {
      sw = img.naturalHeight * boxAspect;
      sx = (img.naturalWidth - sw) * 0.5;
    } else {
      sh = img.naturalWidth / boxAspect;
      sy = (img.naturalHeight - sh) * 0.5;
    }
    ctx.drawImage(img, sx, sy, sw, sh, fx, fy, fw, fh);
  }

  function drawFloatingPhotoCard(slide, cx, cy, scale, rot, alpha) {
    if (alpha <= 0.01) return;

    const baseW = Math.min(W * 0.68, H * 0.68 * 1.5, 920);
    const frameW = baseW * scale;
    const innerH = frameW * (2 / 3);
    const padSide = Math.max(10, frameW * 0.024);
    const padTop = padSide;
    const padBot = Math.max(26, frameW * 0.056);
    const cardW = frameW + padSide * 2;
    const cardH = innerH + padTop + padBot;

    const jx = subtleJitter(slide.title.length * 7, 1.8);
    const jy = subtleJitter(slide.title.length * 13, 1.5);
    const jr = subtleJitter(slide.title.length * 19, 0.004);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx + jx, cy + jy);
    ctx.rotate(rot + jr);

    // Hard vintage cutout shadow
    ctx.shadowColor = "rgba(2, 8, 16, 0.58)";
    ctx.shadowBlur = 22;
    ctx.shadowOffsetX = 14 * scale;
    ctx.shadowOffsetY = 18 * scale;

    // Cream magazine/polaroid paper card
    ctx.fillStyle = "#f4efe2";
    ctx.fillRect(-cardW / 2, -cardH / 2, cardW, cardH);

    // Subtle dark torn-edge outline
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "rgba(15, 28, 36, 0.28)";
    ctx.lineWidth = 2;
    ctx.strokeRect(-cardW / 2, -cardH / 2, cardW, cardH);

    // Inner photo area
    const fx = -cardW / 2 + padSide;
    const fy = -cardH / 2 + padTop;
    ctx.save();
    ctx.beginPath();
    ctx.rect(fx, fy, frameW, innerH);
    ctx.clip();
    renderFrameContent(slide, fx, fy, frameW, innerH);
    ctx.restore();

    // Inner hairline photo border
    ctx.strokeStyle = "rgba(15, 28, 36, 0.22)";
    ctx.lineWidth = 1;
    ctx.strokeRect(fx, fy, frameW, innerH);

    // Clean editorial caption printed on bottom paper lip
    ctx.fillStyle = "#162630";
    ctx.font = `700 ${Math.max(11, Math.round(16 * scale))}px "Courier New", monospace`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(slide.title, fx + 2, cardH / 2 - padBot * 0.48);

    ctx.restore();
  }

  // ── Crackling glitch pass (slices + RGB split + static sparkles) ──────────
  function applyCracklingGlitch() {
    if (glitchTimeLeft <= 0) return;

    const s = glitchStrength;
    glitchCtx.drawImage(canvas, 0, 0, W, H);

    // 1. Horizontal slice displacement
    const slices = 3 + Math.floor(Math.random() * 5);
    for (let i = 0; i < slices; i++) {
      const sy = Math.floor(Math.random() * H);
      const sh = Math.max(4, Math.floor(8 + Math.random() * 38));
      const dx = (Math.random() * 2 - 1) * (18 + 38 * s);
      ctx.drawImage(glitchCanvas, 0, sy, W, sh, dx, sy, W, sh);
    }

    // 2. Brief cyan/coral RGB chromatic offset wash
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = 0.22 * s;
    ctx.drawImage(glitchCanvas, 7 * s, 0, W, H);
    ctx.fillStyle = Math.random() > 0.5 ? "rgba(37,229,216,0.08)" : "rgba(255,107,74,0.08)";
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    // 3. Static crackle scanlines & grain specks
    ctx.save();
    const lines = 4 + Math.floor(Math.random() * 8);
    for (let i = 0; i < lines; i++) {
      const ly = Math.random() * H;
      const lw = W * (0.2 + Math.random() * 0.8);
      const lx = Math.random() * (W - lw);
      ctx.fillStyle = Math.random() > 0.35
        ? `rgba(244, 239, 226, ${0.28 + Math.random() * 0.45})`
        : `rgba(37, 229, 216, ${0.32 + Math.random() * 0.4})`;
      ctx.fillRect(lx, ly, lw, 1 + Math.random() * 2.2);
    }
    ctx.restore();
  }

  // ── Main animation loop ───────────────────────────────────────────────────
  let lastTs = performance.now();

  function frame(ts) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    globalTime += dt;

    // Schedule occasional crackling glitch every ~2.8–5.8 s
    if (glitchTimeLeft > 0) {
      glitchTimeLeft -= dt;
      glitchStrength = Math.max(0, glitchTimeLeft / 0.16);
    } else if (globalTime >= nextGlitchAt) {
      glitchTimeLeft = 0.09 + Math.random() * 0.11;
      glitchStrength = 1.0;
      nextGlitchAt = globalTime + 2.8 + Math.random() * 3.0;
    }

    // Slower harmonic motion clock for background effects, bubbles, and creatures
    const mt = globalTime * MOTION_SCALE;

    // 1. Classic demoscene background (cycles in sync with photos, moves calmly)
    drawBackground(globalTime, mt);
    drawBubbles(mt, "rgba(218, 252, 255, 0.36)");

    // 2. Back layer west coast cutouts (swimming/flying behind the floating photos)
    const seagullX = ((mt * 54) % (W + 420)) - 210;
    const seagullY = H * 0.14 + Math.sin(mt * 1.1) * 18;
    drawCutout("seagull", seagullX, seagullY, Math.min(245, W * 0.18), {
      rot: Math.sin(mt * 0.9) * 0.06 - 0.03,
      shadow: 8,
      seed: 12,
    });

    const spermX = W + 340 - ((mt * 44) % (W + 680));
    const spermY = H * 0.34 + Math.sin(mt * 0.65) * 26;
    drawCutout("spermwhale", spermX, spermY, Math.min(680, W * 0.52), {
      flipX: true,
      rot: Math.sin(mt * 0.65) * 0.045,
      shadow: 11,
      seed: 21,
      alpha: 0.95,
    });

    const flatX = ((mt * 58 + W * 0.35) % (W + 520)) - 260;
    const flatY = H * 0.64 + Math.cos(mt * 0.95) * 20;
    drawCutout("flatfish", flatX, flatY, Math.min(340, W * 0.26), {
      rot: Math.sin(mt * 0.85) * 0.06,
      shadow: 10,
      seed: 31,
      alpha: 0.94,
    });

    drawCutout("ferret", W * 0.10 + Math.sin(mt * 0.55) * 18, H * 0.49 + Math.cos(mt * 0.7) * 24, Math.min(235, W * 0.18), {
      rot: -0.08 + Math.sin(mt * 0.6) * 0.07,
      shadow: 10,
      seed: 41,
      alpha: 0.95,
    });

    drawCutout("crab", W * 0.90 + Math.cos(mt * 0.5) * 20, H * 0.48 + Math.sin(mt * 0.68) * 26, Math.min(250, W * 0.19), {
      rot: 0.12 + Math.sin(mt * 0.85) * 0.10,
      shadow: 10,
      seed: 51,
      alpha: 0.95,
    });

    // Distant wave strips behind photo lower edge
    drawCutout("wave2", W * 0.5 + Math.sin(mt * 0.45) * W * 0.08, H * 0.78, Math.max(820, W * 0.98), {
      rot: Math.sin(mt * 0.38) * 0.012,
      shadow: 10,
      seed: 61,
    });
    drawCutout("wave1", W * 0.5 - Math.sin(mt * 0.52) * W * 0.08, H * 0.92 + Math.cos(mt * 0.9) * 6, Math.max(820, W * 1.02), {
      rot: Math.cos(mt * 0.42) * 0.012,
      shadow: 12,
      seed: 91,
    });

    // 3. Floating Varberg photo cards (drift among creatures & pause to admire)
    const slidePos = globalTime / SLIDE_CYCLE;
    const currentIdx = Math.floor(slidePos) % SLIDES.length;
    const nextIdx = (currentIdx + 1) % SLIDES.length;
    const phaseTime = globalTime % SLIDE_CYCLE;

    const cur = SLIDES[currentIdx];
    const nxt = SLIDES[nextIdx];

    if (phaseTime < HOLD_DURATION) {
      // Calm floating pause in hero focus
      const p = phaseTime / HOLD_DURATION;
      const cx = W * 0.5 + Math.sin(globalTime * 0.55) * 16;
      const cy = H * 0.48 + Math.cos(globalTime * 0.72) * 11;
      const breathe = 1.0 + Math.sin(p * Math.PI) * 0.03;
      const rot = cur.tilt + Math.sin(globalTime * 0.45) * 0.008;
      drawFloatingPhotoCard(cur, cx, cy, breathe, rot, 1.0);
    } else {
      // Smooth drifting ocean transition: current drifts away into the depth while next glides forward
      const rawT = (phaseTime - HOLD_DURATION) / TRANSITION_DURATION;
      const e = easeInOutCubic(rawT);

      // Next card emerging from the deep on the opposite side
      const inX = W * 0.5 + (-cur.exitDir * W * 0.62) * (1 - e);
      const inY = H * 0.48 + Math.sin((1 - e) * Math.PI) * -55 + (1 - e) * 65;
      const inScale = 0.52 + 0.48 * e;
      const inRot = nxt.tilt + (-cur.exitDir * 0.14) * (1 - e);
      const inAlpha = Math.min(1, e * 1.35);

      // Current card drifting out past the viewer
      const outX = W * 0.5 + cur.exitDir * W * 0.72 * e;
      const outY = H * 0.48 + Math.sin(e * Math.PI) * 48 - e * 45;
      const outScale = 1.0 - 0.46 * e;
      const outRot = cur.tilt + cur.exitDir * 0.16 * e;
      const outAlpha = Math.max(0, 1 - e * 1.15);

      // Draw whichever is farther behind first for convincing 3D parallax depth
      if (e < 0.5) {
        drawFloatingPhotoCard(nxt, inX, inY, inScale, inRot, inAlpha);
        drawFloatingPhotoCard(cur, outX, outY, outScale, outRot, outAlpha);
      } else {
        drawFloatingPhotoCard(cur, outX, outY, outScale, outRot, outAlpha);
        drawFloatingPhotoCard(nxt, inX, inY, inScale, inRot, inAlpha);
      }
    }

    // 4. Foreground marine cutouts gently brushing the bottom edge without blocking the photo
    const sealX = W + 240 - ((mt * 40 + W * 0.25) % (W + 480));
    const sealY = H * 0.89 + Math.sin(mt * 1.2) * 8;
    drawCutout("seal", sealX, sealY, Math.min(265, W * 0.20), {
      rot: Math.sin(mt * 1.0) * 0.04,
      shadow: 10,
      seed: 71,
    });

    const crabBotX = ((mt * 32 + W * 0.72) % (W + 380)) - 190;
    const crabBotY = H * 0.92 + Math.cos(mt * 1.1) * 6;
    drawCutout("crab", crabBotX, crabBotY, Math.min(165, W * 0.13), {
      rot: Math.cos(mt * 1.15) * 0.08,
      shadow: 9,
      seed: 81,
    });

    // 5. Occasional crackling glitch
    applyCracklingGlitch();
  }

  requestAnimationFrame(frame);
})();
