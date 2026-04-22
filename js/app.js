/* =========================================================
   Vitamix Professional — scroll-driven animated site
   Lenis smooth scroll + GSAP ScrollTrigger + canvas frames
   ========================================================= */

(() => {
  gsap.registerPlugin(ScrollTrigger);

  // ---------- Config ----------
  const FRAME_COUNT = 120;
  const FRAME_PATH = (i) =>
    `frames/frame_${String(i + 1).padStart(4, "0")}.jpg`;
  const IMAGE_SCALE = 0.82;
  const FRAME_SPEED = 2.0;
  const BG_COLOR = "#000000";
  const MOBILE_BREAKPOINT = 768;
  const MAX_DPR = 1.25;

  // ---------- DOM refs ----------
  const loader = document.getElementById("loader");
  const loaderBar = document.getElementById("loader-bar");
  const loaderPercent = document.getElementById("loader-percent");

  const canvas = document.getElementById("canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  const canvasWrap = document.querySelector(".canvas-wrap");
  const heroSection = document.querySelector(".hero-standalone");
  const darkOverlay = document.getElementById("dark-overlay");
  const marqueeWrap = document.querySelector(".marquee-wrap");
  const scrollContainer = document.getElementById("scroll-container");

  const frames = new Array(FRAME_COUNT);
  let currentFrame = -1;
  let pendingFrame = -1;
  let drawScheduled = false;
  let isMobile = window.innerWidth < MOBILE_BREAKPOINT;

  // =========================================================
  // Lenis smooth scroll
  // =========================================================
  const lenis = new Lenis({
    duration: 0.85,
    easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: true,
    smoothTouch: false,
    wheelMultiplier: 1.1,
  });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);

  // =========================================================
  // Canvas sizing
  // =========================================================
  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingQuality = "low";
    isMobile = w < MOBILE_BREAKPOINT;
    if (currentFrame >= 0) drawFrame(currentFrame);
  }

  // =========================================================
  // Render a frame — product anchored to the right two-thirds (desktop)
  // or centered (mobile)
  // =========================================================
  function drawFrame(index) {
    const img = frames[index];
    if (!img || !img.complete) return;

    const cw = window.innerWidth;
    const ch = window.innerHeight;
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;

    const anchorX = isMobile ? cw * 0.5 : cw * 0.66;
    const coverWidth = isMobile ? cw : cw * 0.66;

    const scale = Math.max(coverWidth / iw, ch / ih) * IMAGE_SCALE;
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = anchorX - dw / 2;
    const dy = (ch - dh) / 2;

    ctx.fillStyle = BG_COLOR;
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, dx, dy, dw, dh);
  }

  // =========================================================
  // Two-phase frame preloader
  // =========================================================
  function loadFrame(index) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        frames[index] = img;
        resolve();
      };
      img.onerror = () => resolve();
      img.src = FRAME_PATH(index);
    });
  }

  async function preloadFrames() {
    // Phase 1: first 12 frames immediately (fast first paint)
    const priorityCount = Math.min(12, FRAME_COUNT);
    let loaded = 0;
    const updateBar = () => {
      const pct = Math.round((loaded / FRAME_COUNT) * 100);
      loaderBar.style.width = pct + "%";
      loaderPercent.textContent = pct + "%";
    };

    const priorityPromises = [];
    for (let i = 0; i < priorityCount; i++) {
      priorityPromises.push(
        loadFrame(i).then(() => {
          loaded++;
          updateBar();
        })
      );
    }
    await Promise.all(priorityPromises);

    drawFrame(0);

    // Phase 2: remaining frames in background with concurrency limit
    const remaining = [];
    for (let i = priorityCount; i < FRAME_COUNT; i++) remaining.push(i);

    const CONCURRENCY = 8;
    let next = 0;
    async function worker() {
      while (next < remaining.length) {
        const idx = remaining[next++];
        await loadFrame(idx);
        loaded++;
        updateBar();
      }
    }
    const workers = [];
    for (let i = 0; i < CONCURRENCY; i++) workers.push(worker());
    await Promise.all(workers);
  }

  // =========================================================
  // Frame-to-scroll binding
  // =========================================================
  function scheduleDraw(index) {
    pendingFrame = index;
    if (drawScheduled) return;
    drawScheduled = true;
    requestAnimationFrame(() => {
      drawScheduled = false;
      if (pendingFrame !== currentFrame) {
        currentFrame = pendingFrame;
        drawFrame(currentFrame);
      }
    });
  }

  function initFrameScroll() {
    ScrollTrigger.create({
      trigger: scrollContainer,
      start: "top top",
      end: "bottom bottom",
      scrub: true,
      onUpdate: (self) => {
        const accelerated = Math.min(self.progress * FRAME_SPEED, 1);
        const index = Math.min(
          Math.floor(accelerated * FRAME_COUNT),
          FRAME_COUNT - 1
        );
        if (index !== currentFrame) scheduleDraw(index);
      },
    });
  }

  // =========================================================
  // Hero circle-wipe reveal (radiates from right-zone center)
  // =========================================================
  function initHeroTransition() {
    // Hero is the first 100vh of the document. As the user scrolls
    // through the hero, it fades and the canvas clip-path radiates
    // open from the right-zone center (where the product will sit).
    gsap.set(heroSection, { opacity: 1 });

    ScrollTrigger.create({
      trigger: heroSection,
      start: "top top",
      end: "bottom top",
      scrub: true,
      onUpdate: (self) => {
        const p = self.progress; // 0 at top, 1 when hero fully scrolled off
        heroSection.style.opacity = String(1 - p);
        heroSection.style.visibility = p >= 1 ? "hidden" : "visible";

        // Canvas circle-wipe from 66%,50% — fully open by 70% of hero scroll
        const wipe = gsap.utils.clamp(0, 1, p / 0.7);
        const radius = wipe * 95;
        canvasWrap.style.clipPath = `circle(${radius}% at 66% 50%)`;
      },
    });

    // Marquee fade: in once scroll-container is engaged, out near the end
    ScrollTrigger.create({
      trigger: scrollContainer,
      start: "top top",
      end: "bottom bottom",
      scrub: true,
      onUpdate: (self) => {
        const p = self.progress;
        const mIn = gsap.utils.clamp(0, 1, (p - 0.02) / 0.06);
        const mOut = gsap.utils.clamp(0, 1, (p - 0.88) / 0.08);
        marqueeWrap.style.opacity = String(mIn * (1 - mOut));
      },
    });
  }

  // =========================================================
  // Marquee horizontal scrub
  // =========================================================
  function initMarquee() {
    const text = marqueeWrap.querySelector(".marquee-text");
    const speed = parseFloat(marqueeWrap.dataset.scrollSpeed) || -22;
    gsap.to(text, {
      xPercent: speed,
      ease: "none",
      scrollTrigger: {
        trigger: scrollContainer,
        start: "top top",
        end: "bottom bottom",
        scrub: true,
      },
    });
  }

  // =========================================================
  // Dark overlay — left-weighted vignette fades in over Stats & CTA
  // =========================================================
  function initDarkOverlay() {
    // Left zone already sits on pure-black frames — no overlay needed
    // except as a gentle backdrop under the CTA price tag area.
    ScrollTrigger.create({
      trigger: scrollContainer,
      start: "top top",
      end: "bottom bottom",
      scrub: true,
      onUpdate: (self) => {
        const p = self.progress;
        let opacity = 0;
        if (p >= 0.84 && p <= 0.88) {
          opacity = ((p - 0.84) / 0.04) * 0.35;
        } else if (p > 0.88) {
          opacity = 0.35;
        }
        darkOverlay.style.opacity = String(opacity);
      },
    });
  }

  // =========================================================
  // Section entrance animations
  // =========================================================
  function setupSectionAnimation(section) {
    const type = section.dataset.animation;
    const persist = section.dataset.persist === "true";
    const enter = parseFloat(section.dataset.enter) / 100;
    const leave = parseFloat(section.dataset.leave) / 100;

    // Children to animate
    const selectors =
      ".section-label, .section-heading, .section-body, .pull-quote, .cta-button, .stat, .price-tag";
    const children = section.querySelectorAll(selectors);

    if (!children.length) return;

    const tl = gsap.timeline({ paused: true });

    switch (type) {
      case "slide-left":
        tl.from(children, {
          x: -80,
          opacity: 0,
          stagger: 0.13,
          duration: 0.95,
          ease: "power3.out",
        });
        break;
      case "fade-up":
        tl.from(children, {
          y: 50,
          opacity: 0,
          stagger: 0.12,
          duration: 0.9,
          ease: "power3.out",
        });
        break;
      case "clip-reveal":
        tl.from(children, {
          clipPath: "inset(0 0 100% 0)",
          opacity: 0,
          stagger: 0.14,
          duration: 1.1,
          ease: "power4.inOut",
        });
        break;
      case "stagger-up":
        tl.from(children, {
          y: 60,
          opacity: 0,
          stagger: 0.14,
          duration: 0.85,
          ease: "power3.out",
        });
        break;
      case "scale-up":
        tl.from(children, {
          scale: 0.9,
          opacity: 0,
          transformOrigin: "left center",
          stagger: 0.11,
          duration: 1.0,
          ease: "power2.out",
        });
        break;
      case "rotate-in":
        tl.from(children, {
          y: 40,
          rotation: 2,
          opacity: 0,
          stagger: 0.11,
          duration: 0.95,
          ease: "power3.out",
        });
        break;
      default:
        tl.from(children, {
          opacity: 0,
          y: 40,
          stagger: 0.12,
          duration: 0.9,
          ease: "power3.out",
        });
    }

    let hasPlayed = false;
    ScrollTrigger.create({
      trigger: scrollContainer,
      start: "top top",
      end: "bottom bottom",
      scrub: true,
      onUpdate: (self) => {
        const p = self.progress;
        const fadeIn = 0.01;
        const fadeOut = 0.01;

        // Visibility zone: enter - fadeIn ... leave + fadeOut
        const visible =
          p >= enter - fadeIn && p <= leave + fadeOut;

        if (visible) {
          section.style.visibility = "visible";
          if (!hasPlayed) {
            tl.play();
            hasPlayed = true;
          }

          // Opacity envelope
          let op = 1;
          if (p < enter) op = (p - (enter - fadeIn)) / fadeIn;
          else if (p > leave && !persist)
            op = 1 - (p - leave) / fadeOut;
          section.style.opacity = String(gsap.utils.clamp(0, 1, op));
        } else if (persist && p > leave) {
          // Persist sections stay fully visible past their leave
          section.style.visibility = "visible";
          section.style.opacity = "1";
        } else {
          section.style.opacity = "0";
          section.style.visibility = "hidden";
          if (p < enter - fadeIn - 0.02 && hasPlayed) {
            // Reset if user scrolled back above entry (re-enterable)
            tl.progress(0).pause();
            hasPlayed = false;
          }
        }
      },
    });
  }

  // =========================================================
  // Counter animations
  // =========================================================
  function initCounters() {
    document.querySelectorAll(".stat-number").forEach((el) => {
      const target = parseFloat(el.dataset.value);
      const decimals = parseInt(el.dataset.decimals || "0", 10);
      const obj = { v: 0 };
      const section = el.closest(".scroll-section");

      const format = (n) => {
        if (decimals === 0) {
          return Math.round(n).toLocaleString("en-US");
        }
        return n.toFixed(decimals);
      };

      ScrollTrigger.create({
        trigger: scrollContainer,
        start: "top top",
        end: "bottom bottom",
        scrub: false,
        onUpdate: (self) => {
          const enter =
            parseFloat(section.dataset.enter || "0") / 100;
          const leave =
            parseFloat(section.dataset.leave || "100") / 100;
          const p = self.progress;
          if (p >= enter - 0.02 && p <= leave && !el._counted) {
            el._counted = true;
            gsap.to(obj, {
              v: target,
              duration: 1.0,
              ease: "power2.out",
              onUpdate: () => {
                el.textContent = format(obj.v);
              },
            });
          } else if (p < enter - 0.05 && el._counted) {
            // Reset if scrolled back up
            el._counted = false;
            obj.v = 0;
            el.textContent = format(0);
          }
        },
      });
    });
  }

  // =========================================================
  // Hero entrance animation (on load)
  // =========================================================
  function playHeroIntro() {
    const words = heroSection.querySelectorAll(".hero-heading .word > span");
    const label = heroSection.querySelector(".hero-label");
    const tagline = heroSection.querySelector(".hero-tagline");
    const scrollCue = heroSection.querySelector(".scroll-indicator");

    gsap.set(words, { yPercent: 100 });
    gsap.set([label, tagline, scrollCue], { opacity: 0, y: 20 });

    const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
    tl.to(label, { opacity: 1, y: 0, duration: 0.8 }, 0.1)
      .to(
        words,
        { yPercent: 0, duration: 1.1, stagger: 0.09, ease: "power4.out" },
        0.25
      )
      .to(tagline, { opacity: 1, y: 0, duration: 0.8 }, 0.85)
      .to(scrollCue, { opacity: 1, y: 0, duration: 0.7 }, 1.0);
  }

  // =========================================================
  // Boot
  // =========================================================
  async function boot() {
    resizeCanvas();

    window.addEventListener("resize", () => {
      resizeCanvas();
      ScrollTrigger.refresh();
    });

    await preloadFrames();

    // Hide loader
    loader.classList.add("is-hidden");

    // Initial paint
    drawFrame(0);
    currentFrame = 0;

    // Hero intro
    playHeroIntro();

    // Wire up scroll systems
    initFrameScroll();
    initHeroTransition();
    initMarquee();
    initDarkOverlay();
    initCounters();

    document
      .querySelectorAll(".scroll-section")
      .forEach((s) => setupSectionAnimation(s));

    ScrollTrigger.refresh();
  }

  // Wait for fonts to load for clean typography on first paint
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(boot);
  } else {
    boot();
  }
})();
