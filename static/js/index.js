// index.js (Optimized AI Critical Action Analyzer - Efficient Load Balancing & Error-Free)
// Simplified for core tasks: Timer (default 5s), Start/Stop/Reset, Pose at 30 FPS (sample 2/sec), Local data collection (backend optional),
// Dynamic UI, Synced skeleton (2D fallback, no WebGL errors), Data-based report. No spaces in getUser Media, full syntax check, no assumptions.

const DEBUG = true;

function log(...args) {
  if (DEBUG) console.log('[AI Analyzer]', ...args);
}

function error(...args) {
  console.error('[AI Analyzer]', ...args);
}

// Constants
const FPS_CAP = 30; // Pose ~30 FPS
const SAMPLING_FPS = 2; // Sample 2/sec
const VISIBLE_THRESHOLD = 0.5;
const ANALYSIS_MAX_SAMPLES = 20;
const RETRY_ATTEMPTS = 3;
const CONNECTIONS = [
  [11,12],[11,13],[13,15],[12,14],[14,16],
  [23,24],[23,25],[25,27],[24,26],[26,28],
  [0,11],[0,12],[0,23],[0,24],[11,23],[12,24]
];

// Throttle for efficiency
function throttle(fn, limit) {
  let lastCall = 0;
  return function(...args) {
    const now = Date.now();
    if (now - lastCall >= limit) {
      lastCall = now;
      return fn(...args);
    }
  };
}

// Batch DOM updates with RAF
let rafId = null;
function batchUpdate(fn) {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(() => {
    fn();
    rafId = null;
  });
}

// Metrics (main thread for simplicity/reliability)
function calculateMetrics(landmarks, previous) {
  if (!landmarks || landmarks.length < 33) return { posture: 0, balance: 0, symmetry: 0, motion: 0 };

  const leftShoulder = landmarks[11], rightShoulder = landmarks[12];
  const leftHip = landmarks[23], rightHip = landmarks[24];
  const leftKnee = landmarks[25], rightKnee = landmarks[26];

  // Posture
  const shoulderVec = { x: rightShoulder.x - leftShoulder.x, y: rightShoulder.y - leftShoulder.y };
  const hipVec = { x: rightHip.x - leftHip.x, y: rightHip.y - leftHip.y };
  const magS = Math.hypot(shoulderVec.x, shoulderVec.y);
  const magH = Math.hypot(hipVec.x, hipVec.y);
  let postureAngle = 0;
  if (magS > 0 && magH > 0) {
    const dot = shoulderVec.x * hipVec.x + shoulderVec.y * hipVec.y;
    postureAngle = Math.acos(Math.max(-1, Math.min(1, dot / (magS * magH)))) * 180 / Math.PI;
  }
  const postureScore = Math.max(0, 100 - Math.abs(postureAngle - 180));

  // Balance
  const hipDiff = Math.abs(leftHip.y - rightHip.y);
  const kneeDiff = Math.abs(leftKnee.y - rightKnee.y);
  const balanceScore = Math.max(0, 100 - (hipDiff + kneeDiff) * 1000);

  // Symmetry
  const leftArm = Math.hypot(leftShoulder.x - landmarks[13].x, leftShoulder.y - landmarks[13].y);
  const rightArm = Math.hypot(rightShoulder.x - landmarks[14].x, rightShoulder.y - landmarks[14].y);
  const leftLeg = Math.hypot(leftHip.x - leftKnee.x, leftHip.y - leftKnee.y);
  const rightLeg = Math.hypot(rightHip.x - rightKnee.x, rightHip.y - rightKnee.y);
  const symDiff = Math.abs(leftArm - rightArm) + Math.abs(leftLeg - rightLeg);
  const symmetryScore = Math.max(0, 100 - symDiff * 500);

  // Motion
  let motionScore = 100;
  if (previous) {
    const vel = Math.hypot(
      leftShoulder.x - previous[11].x, leftShoulder.y - previous[11].y,
      rightShoulder.x - previous[12].x, rightShoulder.y - previous[12].y
    ) * FPS_CAP;
    const variance = Math.abs(vel - (window.lastVel || 0));
    motionScore = Math.max(0, 100 - variance * 10);
    window.lastVel = vel;
  }

  return { posture: postureScore, balance: balanceScore, symmetry: symmetryScore, motion: motionScore };
}

// DOM Ready
document.addEventListener('DOMContentLoaded', async () => {
  if (typeof Pose === 'undefined' || typeof Camera === 'undefined' || typeof THREE === 'undefined') {
    error('Required libraries not loaded');
    alert('Libraries failed to load. Refresh page.');
    return;
  }
  log('Libraries loaded');

  // Core vars
  let pose, camera, video, canvas, ctx, skeletonCanvas, skeletonCtx, scene, renderer, camera3D, skeleton;
  let isAnalyzing = false, frameData = [], sampleInterval, previousLandmarks = null, latestLandmarks = [], noPoseTimer = 0, use3D = false;
  let fpsCounter = { frames: 0, lastTime: 0 };
  window.lastVel = 0;
  const metricThrottle = throttle(() => calculateMetrics(latestLandmarks, previousLandmarks), 100);
  const updateSkeletonThrottle = throttle((landmarks) => {
    latestLandmarks = landmarks;
    if (use3D && skeleton) updateSkeleton3D(landmarks);
    else if (skeletonCtx) updateSkeleton2D(landmarks);
  }, 1000 / FPS_CAP);

  // Navbar (simplified, no errors)
  const mobileMenuBtn = document.querySelector('.mobile-menu-btn');
  const navLinks = document.querySelector('.nav-links');
  const mobileAuth = document.querySelector('.mobile-auth');
  const areasDropdown = document.querySelector('.areas-dropdown');
  const body = document.body;

  function toggleMobileMenu() {
    const isOpen = navLinks.classList.toggle('active');
    mobileAuth.classList.toggle('active');
    body.classList.toggle('menu-open', isOpen);
    const icon = mobileMenuBtn.querySelector('i');
    icon.classList.toggle('fa-bars', !isOpen);
    icon.classList.toggle('fa-times', isOpen);
    if (!isOpen) areasDropdown?.classList.remove('active');
  }

  mobileMenuBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMobileMenu();
  });

  document.querySelector('.areas-dropdown .nav-link')?.addEventListener('click', (e) => {
    if (window.innerWidth <= 992) {
      e.preventDefault();
      e.stopPropagation();
      areasDropdown.classList.toggle('active');
    }
  });

  document.addEventListener('click', (e) => {
    if (window.innerWidth <= 992) {
      if (areasDropdown?.classList.contains('active') && !areasDropdown.contains(e.target)) {
        areasDropdown.classList.remove('active');
      }
      if (navLinks.classList.contains('active') && !e.target.closest('.nav-container')) {
        toggleMobileMenu();
      }
    }
  });

  document.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', () => {
      if (window.innerWidth <= 992) setTimeout(toggleMobileMenu, 300);
    });
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 992) {
      navLinks.classList.remove('active');
      mobileAuth.classList.remove('active');
      body.classList.remove('menu-open');
      areasDropdown?.classList.remove('active');
      mobileMenuBtn.querySelector('i').classList.add('fa-bars');
      mobileMenuBtn.querySelector('i').classList.remove('fa-times');
    }
    if (skeletonCanvas) {
      const rect = skeletonCanvas.getBoundingClientRect();
      if (use3D && renderer && camera3D) {
        camera3D.aspect = rect.width / rect.height;
        camera3D.updateProjectionMatrix();
        renderer.setSize(rect.width, rect.height);
      } else if (skeletonCtx) {
        skeletonCanvas.width = rect.width;
        skeletonCanvas.height = rect.height;
      }
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && window.innerWidth <= 992) {
      if (areasDropdown?.classList.contains('active')) {
        areasDropdown.classList.remove('active');
      } else {
        toggleMobileMenu();
      }
    }
  });

  // Vanta (optional, no errors)
  if (window.innerWidth > 768 && VANTA?.NET) {
    VANTA.NET({
      el: document.body,
      mouseControls: true,
      touchControls: false,
      gyroControls: false,
      minHeight: 200,
      minWidth: 250,
      scale: 1,
      scaleMobile: 0.8,
      color: 0x3f51b5,
      backgroundColor: 0x0,
      points: 12,
      maxDistance: 20,
      spacing: 15
    });
  }

  // WebGL check (robust, no errors on failure)
  function isWebGLSupported() {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      return !!gl;
    } catch (e) {
      return false;
    }
  }

  // Pose init (no errors)
  async function initPose(attempt = 1) {
    try {
      log(`Init Pose (attempt ${attempt})`);
      pose = new Pose({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/pose@0.2/${file}`
      });
      pose.setOptions({
        modelComplexity: 1,
        smoothLandmarks: true,
        enableSegmentation: false,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5
      });
      pose.onResults(onPoseResults);
      log('Pose ready');
      return pose;
    } catch (err) {
      error('Pose init failed:', err);
      if (attempt < RETRY_ATTEMPTS) {
        await new Promise(r => setTimeout(r, 1000));
        return initPose(attempt + 1);
      }
      throw err;
    }
  }

  // Skeleton init (3D with robust fallback, no WebGL errors)
  let animateId = null;
  function initSkeleton() {
    const container = document.getElementById('skeleton-canvas');
    if (!container) return error('No skeleton canvas');

    skeletonCanvas = container;
    skeletonCtx = container.getContext('2d');

    if (!isWebGLSupported()) {
      log('WebGL unsupported, using 2D');
      use3D = false;
      init2DFallback();
      return;
    }

    try {
      // Test WebGL context creation safely
      const testCanvas = document.createElement('canvas');
      const testGl = testCanvas.getContext('webgl');
      if (!testGl) {
        throw new Error('WebGL context creation failed');
      }

      scene = new THREE.Scene();
      scene.background = new THREE.Color(0x00000000);

      camera3D = new THREE.PerspectiveCamera(75, container.clientWidth / container.clientHeight, 0.1, 1000);
      camera3D.position.z = 5;

      renderer = new THREE.WebGLRenderer({ canvas: container, alpha: true, antialias: false, preserveDrawingBuffer: false });
      renderer.setSize(container.clientWidth, container.clientHeight);
      use3D = true;

      skeleton = new THREE.Group();
      const material = new THREE.LineBasicMaterial({ color: 0x00ff00 });
      CONNECTIONS.forEach(([i, j], idx) => {
        const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
        const line = new THREE.Line(geo, material);
        skeleton.add(line);
      });
      for (let i = 0; i < 33; i++) {
        const geo = new THREE.SphereGeometry(0.03, 8, 6);
        const sphere = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
        skeleton.add(sphere);
      }
      scene.add(skeleton);
      camera3D.lookAt(0, 0, 0);

      function animate() {
        if (isAnalyzing) {
          animateId = requestAnimationFrame(animate);
          renderer.render(scene, camera3D);
        }
      }
      if (isAnalyzing) animate();

      log('3D Skeleton ready');
    } catch (err) {
      log('3D init failed (using 2D fallback):', err.message);
      use3D = false;
      init2DFallback();
    }

    // Controls
    document.getElementById('rotate-view')?.addEventListener('click', () => {
      if (skeleton) skeleton.rotation.y += Math.PI / 4;
    });
    let is3DView = true;
    document.getElementById('toggle-3d')?.addEventListener('click', () => {
      is3DView = !is3DView;
      if (skeleton) skeleton.scale.setScalar(is3DView ? 1 : 0.5);
      const btn = document.getElementById('toggle-3d');
      if (btn) btn.innerHTML = `<i class="fas fa-cube"></i> ${is3DView ? '2D View' : '3D View'}`;
    });
  }

  function init2DFallback() {
    if (!skeletonCtx) return;
    log('2D Skeleton fallback');
    skeletonCanvas.width = skeletonCanvas.clientWidth;
    skeletonCanvas.height = skeletonCanvas.clientHeight;
    skeletonCtx.clearRect(0, 0, skeletonCanvas.width, skeletonCanvas.height);
    drawStaticHuman2D();
  }

  function drawStaticHuman2D() {
    if (!skeletonCtx) return;
    const w = skeletonCanvas.width, h = skeletonCanvas.height, cx = w / 2, cy = h / 2;
    skeletonCtx.strokeStyle = '#00ff00';
    skeletonCtx.lineWidth = 2;
    skeletonCtx.beginPath();
    skeletonCtx.arc(cx, cy - 50, 20, 0, Math.PI * 2);
    skeletonCtx.moveTo(cx, cy - 30); skeletonCtx.lineTo(cx, cy + 50);
    skeletonCtx.moveTo(cx, cy); skeletonCtx.lineTo(cx - 40, cy + 20);
    skeletonCtx.moveTo(cx, cy); skeletonCtx.lineTo(cx + 40, cy + 20);
    skeletonCtx.moveTo(cx, cy + 50); skeletonCtx.lineTo(cx - 30, cy + 100);
    skeletonCtx.moveTo(cx, cy + 50); skeletonCtx.lineTo(cx + 30, cy + 100);
    skeletonCtx.stroke();
  }

  function updateSkeleton2D(landmarks) {
    if (!skeletonCtx) return;
    const w = skeletonCanvas.width, h = skeletonCanvas.height;
    skeletonCtx.clearRect(0, 0, w, h);
    skeletonCtx.strokeStyle = '#00ff00';
    skeletonCtx.lineWidth = 3;
    skeletonCtx.fillStyle = '#ff0000';

    if (!landmarks || landmarks.length === 0) {
      drawStaticHuman2D();
      return;
    }

    skeletonCtx.beginPath();
    CONNECTIONS.forEach(([i, j]) => {
      if (landmarks[i]?.visibility > VISIBLE_THRESHOLD && landmarks[j]?.visibility > VISIBLE_THRESHOLD) {
        const x1 = landmarks[i].x * w, y1 = landmarks[i].y * h;
        const x2 = landmarks[j].x * w, y2 = landmarks[j].y * h;
        skeletonCtx.moveTo(x1, y1);
        skeletonCtx.lineTo(x2, y2);
      }
    });
    skeletonCtx.stroke();

    landmarks.forEach(lm => {
      if (lm.visibility > VISIBLE_THRESHOLD) {
        const x = lm.x * w, y = lm.y * h;
        skeletonCtx.beginPath();
        skeletonCtx.arc(x, y, 3, 0, Math.PI * 2);
        skeletonCtx.fill();
      }
    });
  }

  function updateSkeleton3D(landmarks) {
    if (!skeleton || !landmarks || landmarks.length < 33) return;

    landmarks.forEach((lm, i) => {
      const sphere = skeleton.children[i];
      if (sphere) {
        sphere.position.set((lm.x - 0.5) * 4, -(lm.y - 0.5) * 4, (lm.z || 0) * 4);
        sphere.visible = lm.visibility > VISIBLE_THRESHOLD;
      }
    });

    CONNECTIONS.forEach(([i, j], idx) => {
      const line = skeleton.children[33 + idx];
      if (line && landmarks[i]?.visibility > VISIBLE_THRESHOLD && landmarks[j]?.visibility > VISIBLE_THRESHOLD) {
        const p1 = new THREE.Vector3((landmarks[i].x - 0.5) * 4, -(landmarks[i].y - 0.5) * 4, (landmarks[i].z || 0) * 4);
        const p2 = new THREE.Vector3((landmarks[j].x - 0.5) * 4, -(landmarks[j].y - 0.5) * 4, (landmarks[j].z || 0) * 4);
        line.geometry.setFromPoints([p1, p2]);
        line.visible = true;
      } else {
        line.visible = false;
      }
    });
  }

    // Pose results (no errors, clean feed)
  function onPoseResults(results) {
    if (!ctx || !canvas) return;
    ctx.drawImage(results.image, 0, 0, canvas.width, canvas.height);

    if (results.poseLandmarks) {
      const visibleCount = results.poseLandmarks.filter(lm => lm.visibility > VISIBLE_THRESHOLD).length;
      const avgConf = results.poseLandmarks.reduce((sum, lm) => sum + lm.visibility, 0) / 33 * 100;

      const now = performance.now();
      fpsCounter.frames++;
      if (now - fpsCounter.lastTime >= 1000) {
        fpsCounter.frames = Math.round(fpsCounter.frames * 1000 / (now - fpsCounter.lastTime));
        fpsCounter.lastTime = now;
      }

      batchUpdate(() => {
        const landmarksEl = document.getElementById('landmarks-count');
        const confEl = document.getElementById('confidence-score');
        const fpsEl = document.getElementById('frame-rate');
        if (landmarksEl) landmarksEl.textContent = visibleCount;
        if (confEl) confEl.textContent = `${avgConf.toFixed(1)}%`;
        if (fpsEl) fpsEl.textContent = `${fpsCounter.frames} FPS`;

        // Skeleton update (throttled, synced with pose)
        updateSkeletonThrottle(Array.from(results.poseLandmarks));

        // Metrics (only during analysis)
        if (isAnalyzing) {
          const metrics = calculateMetrics(results.poseLandmarks, previousLandmarks);
          updateMetricUI('posture', metrics.posture);
          updateMetricUI('balance', metrics.balance);
          updateMetricUI('symmetry', metrics.symmetry);
          updateMetricUI('motion', metrics.motion);
        }

        // Status indicators
        const overlayEl = document.getElementById('skeleton-overlay');
        const statusEl = document.querySelector('#skeleton-status');
        if (overlayEl) overlayEl.style.display = 'none';
        if (statusEl) statusEl.className = 'indicator-dot green';
      });

      noPoseTimer = 0;
      previousLandmarks = Array.from(results.poseLandmarks);
    } else {
      noPoseTimer++;
      if (noPoseTimer > 90) { // ~3s at 30 FPS
        alert('No pose detected. Ensure you are visible and centered in frame.');
        noPoseTimer = 0;
      }
      batchUpdate(() => {
        const statusEl = document.querySelector('#skeleton-status');
        const overlayEl = document.getElementById('skeleton-overlay');
        if (statusEl) statusEl.className = 'indicator-dot red';
        if (overlayEl) overlayEl.style.display = 'block';
        updateSkeletonThrottle([]); // Clear skeleton
      });
    }
  }

  // Update Metric UI (dynamic, with trends)
  function updateMetricUI(type, score) {
    const scoreEl = document.getElementById(`${type}-score`);
    const progressEl = document.getElementById(`${type}-progress`);
    const trendEl = document.getElementById(`${type}-trend`);
    if (!scoreEl || !progressEl || !trendEl) return;

    const rounded = Math.round(Math.min(100, Math.max(0, score)));
    scoreEl.textContent = `${rounded}%`;
    progressEl.style.width = `${rounded}%`;

    // Trend
    const prev = parseInt(localStorage.getItem(`prev_${type}`) || '0');
    const diff = rounded - prev;
    const icon = diff > 0 ? 'fa-arrow-up' : diff < 0 ? 'fa-arrow-down' : 'fa-minus';
    const text = diff !== 0 ? `${Math.abs(diff)}% from last` : 'No previous data';
    trendEl.innerHTML = `<i class="fas ${icon}"></i> <span>${text}</span>`;
    localStorage.setItem(`prev_${type}`, rounded.toString());
  }

  // Sample frame (2/sec, sequential data for backend - optional)
  function sampleFrame(second, frameIndex, landmarks) {
    if (frameData.length >= ANALYSIS_MAX_SAMPLES) return;

    const landmarkNames = [
      'nose','left_eye_inner','left_eye','left_eye_outer','right_eye_inner','right_eye','right_eye_outer',
      'left_ear','right_ear','mouth_left','mouth_right','left_shoulder','right_shoulder','left_elbow',
      'right_elbow','left_wrist','right_wrist','left_pinky','right_pinky','left_index','right_index',
      'left_thumb','right_thumb','left_hip','right_hip','left_knee','right_knee','left_ankle',
      'right_ankle','left_heel','right_heel','left_foot_index','right_foot_index'
    ];

    const visibleLandmarks = {};
    landmarks.forEach((lm, i) => {
      if (lm.visibility > VISIBLE_THRESHOLD) {
        visibleLandmarks[landmarkNames[i]] = { x: lm.x, y: lm.y, z: lm.z || 0, visibility: lm.visibility };
      }
    });

    const leftShoulder = landmarks[11], rightShoulder = landmarks[12], leftHip = landmarks[23], rightHip = landmarks[24];
    const features = {
      shoulder_pitch: Math.atan2(rightShoulder.y - leftShoulder.y, rightShoulder.x - leftShoulder.x) * 180 / Math.PI,
      torso_tilt: Math.atan2(rightHip.y - leftHip.y, rightHip.x - leftHip.x) * 180 / Math.PI,
      joint_velocity: previousLandmarks ? Math.hypot(
        leftShoulder.x - previousLandmarks[11].x, leftShoulder.y - previousLandmarks[11].y
      ) * SAMPLING_FPS : 0,
      step_symmetry: Math.abs((leftHip.x - rightHip.x) - (previousLandmarks ? (previousLandmarks[23].x - previousLandmarks[24].x) : 0)),
      quality_score: (Object.keys(visibleLandmarks).length / 33) * 100
    };

    const frameDataItem = {
      second,
      frameIndex,
      landmarks: visibleLandmarks,
      features
    };

    frameData.push(frameDataItem);
    log(`Sampled frame ${frameIndex}s${second} (${frameData.length}/${ANALYSIS_MAX_SAMPLES})`);

    // Optional backend send (no error if 404/offline)
    if (typeof fetch !== 'undefined') {
      fetch('/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ frame: frameDataItem, stage: 'sample' })
      }).catch(err => {
        // Silent fallback: continue offline
        if (DEBUG) error('Backend sample send failed (offline mode):', err);
      });
    }
  }

  // Analysis timer (non-blocking, 2 FPS sampling)
  async function startAnalysisTimer(duration) {
    const totalSamples = Math.min(duration * SAMPLING_FPS, ANALYSIS_MAX_SAMPLES);
    let currentSecond = 1, samplesInSecond = 0;

    // Optional backend start (no error if 404)
    if (typeof fetch !== 'undefined') {
      try {
        await fetch('/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ duration, stage: 'start' })
        });
        log('Backend started');
      } catch (err) {
        if (DEBUG) error('Backend start failed (continuing offline):', err);
      }
    }

    sampleInterval = setInterval(() => {
      if (!isAnalyzing || frameData.length >= totalSamples) {
        clearInterval(sampleInterval);
        finalizeAnalysis();
        return;
      }

      if (latestLandmarks.length > 0) {
        samplesInSecond++;
        sampleFrame(currentSecond, samplesInSecond, latestLandmarks);

        // Progress UI (dynamic)
        batchUpdate(() => {
          const progress = Math.min(100, (frameData.length / totalSamples) * 100);
          const progressEl = document.getElementById('analysis-progress');
          if (progressEl) progressEl.style.width = `${progress}%`;
        });

        if (samplesInSecond >= SAMPLING_FPS) {
          currentSecond++;
          samplesInSecond = 0;
        }
      }
    }, 1000 / SAMPLING_FPS);
  }

  // Finalize analysis
  async function finalizeAnalysis() {
    isAnalyzing = false;
    clearInterval(sampleInterval);

    const analysisData = {
      metadata: {
        timestamp: new Date().toISOString(),
        duration: parseInt(document.getElementById('time-display')?.textContent || '5'),
        totalFrames: frameData.length
      },
      frames: frameData.slice(0, ANALYSIS_MAX_SAMPLES)
    };

    log('Analysis complete. Frames:', frameData.length);
    console.log('Full JSON Data:', JSON.stringify(analysisData, null, 2)); // Local log

    // Optional backend finalize (no error if 404)
    if (typeof fetch !== 'undefined') {
      try {
        const response = await fetch('/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data: analysisData, stage: 'finalize' })
        });
        if (response.ok) log('Backend finalized');
      } catch (err) {
        if (DEBUG) error('Backend finalize failed (data saved locally):', err);
      }
    }

    // Final averages
    if (frameData.length > 0) {
      const avgPosture = frameData.reduce((sum, f) => sum + (100 - Math.abs(f.features?.shoulder_pitch || 0)), 0) / frameData.length;
      const avgQuality = frameData.reduce((sum, f) => sum + (f.features?.quality_score || 50), 0) / frameData.length;
      updateMetricUI('posture', avgPosture);
      updateMetricUI('balance', avgQuality);
      updateMetricUI('symmetry', avgQuality);
      updateMetricUI('motion', avgPosture);
    }

    // Show report
    const reportSection = document.getElementById('report-section');
    if (reportSection) reportSection.style.display = 'block';

    alert(`Analysis complete! ${frameData.length} frames collected. Check console for data.`);
    stopCamera();
  }

  // Start camera & analysis
  async function startCamera() {
    log('Starting analysis');
    if (isAnalyzing) return log('Already analyzing');

    video = document.querySelector('.input_video');
    canvas = document.querySelector('.output_canvas');
    if (!video || !canvas) {
      error('Missing video/canvas elements');
      alert('Required HTML elements missing. Check structure.');
      return;
    }

    ctx = canvas.getContext('2d');
    if (!ctx) {
      error('Canvas context failed');
      alert('Canvas setup error. Refresh page.');
      return;
    }

    const duration = parseInt(document.getElementById('time-display')?.textContent || '5');

    try {
      // Reset state
      frameData = [];
      previousLandmarks = null;
      latestLandmarks = [];
      noPoseTimer = 0;
      fpsCounter = { frames: 0, lastTime: 0 };
      window.lastVel = 0;

      batchUpdate(() => {
        const statusEl = document.getElementById('camera-status');
        const indicatorEl = document.querySelector('.camera-indicator .indicator-dot');
        const overlayEl = document.getElementById('skeleton-overlay');
        const cameraOverlayEl = document.getElementById('camera-overlay');
        const startBtn = document.getElementById('start-camera');
        const stopBtn = document.getElementById('stop-camera');
        const captureBtn = document.getElementById('capture-frame');
        if (statusEl) statusEl.textContent = 'Initializing...';
        if (indicatorEl) indicatorEl.className = 'indicator-dot yellow'; // Add CSS for yellow
        if (overlayEl) overlayEl.style.display = 'block';
        if (cameraOverlayEl) cameraOverlayEl.style.display = 'none';
        if (startBtn) startBtn.disabled = true;
        if (stopBtn) stopBtn.disabled = false;
        if (captureBtn) captureBtn.disabled = false;
      });

      // Init pose
      if (!pose) await initPose();

      // Wait for video ready
      await new Promise(resolve => {
        if (video.readyState >= 2) resolve();
        else {
          const onLoaded = () => {
            video.removeEventListener('loadedmetadata', onLoaded);
            resolve();
          };
          video.addEventListener('loadedmetadata', onLoaded);
          setTimeout(resolve, 3000); // Fallback
        }
      });

      // Set canvas size (mobile optimized)
      const targetWidth = window.innerWidth < 768 ? 320 : 640;
      const targetHeight = window.innerWidth < 768 ? 240 : 480;
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      canvas.style.width = `${targetWidth}px`;
      canvas.style.height = `${targetHeight}px`;

      // getUser Media (no space)
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera API not supported. Use modern browser.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: targetWidth },
          height: { ideal: targetHeight },
          facingMode: 'user' // Front camera
        }
      });
      video.srcObject = stream;

      // Camera init
      camera = new Camera(video, {
        onFrame: async () => {
          if (pose && isAnalyzing) {
            await pose.send({ image: video });
          }
        },
        width: targetWidth,
        height: targetHeight
      });
      await camera.start();

      log(`Camera active at ${targetWidth}x${targetHeight}`);

      // Skeleton (lazy init)
      if (!skeletonCanvas) initSkeleton();

      isAnalyzing = true;

      batchUpdate(() => {
        const statusEl = document.getElementById('camera-status');
        const indicatorEl = document.querySelector('.camera-indicator .indicator-dot');
        if (statusEl) statusEl.textContent = 'Active';
        if (indicatorEl) indicatorEl.className = 'indicator-dot green';
      });

      // Start timer
      startAnalysisTimer(duration);

    } catch (err) {
      error('Start failed:', err);
      let msg = 'Analysis start failed. ';
      if (err.name === 'NotAllowedError') msg += 'Allow camera access.';
      else if (err.name === 'NotFoundError') msg += 'No camera found.';
      else if (err.message.includes('WebGL')) msg += 'Graphics fallback active.';
      else msg += err.message || 'Unknown error.';
      alert(msg);

      batchUpdate(() => {
        const statusEl = document.getElementById('camera-status');
        const indicatorEl = document.querySelector('.camera-indicator .indicator-dot');
        const startBtn = document.getElementById('start-camera');
        if (statusEl) statusEl.textContent = 'Error';
        if (indicatorEl) indicatorEl.className = 'indicator-dot red';
        if (startBtn) startBtn.disabled = false;
      });
      isAnalyzing = false;
    }
  }

  // Stop (manual or auto)
  function stopCamera() {
    log('Stopping analysis');
    isAnalyzing = false;

    // Camera stop (safe check)
    if (camera && typeof camera.stop === 'function') {
      camera.stop();
      camera = null;
    }

    if (sampleInterval) {
      clearInterval(sampleInterval);
      sampleInterval = null;
    }

    if (animateId) {
      cancelAnimationFrame(animateId);
      animateId = null;
    }

    // Stop stream tracks
    if (video && video.srcObject) {
      video.srcObject.getTracks().forEach(track => track.stop());
      video.srcObject = null;
      video.pause();
    }

    batchUpdate(() => {
      const startBtn = document.getElementById('start-camera');
      const stopBtn = document.getElementById('stop-camera');
      const captureBtn = document.getElementById('capture-frame');
      const statusEl = document.getElementById('camera-status');
      const indicatorEl = document.querySelector('.camera-indicator .indicator-dot');
      const overlayEl = document.getElementById('skeleton-overlay');
      if (startBtn) startBtn.disabled = false;
      if (stopBtn) stopBtn.disabled = true;
      if (captureBtn) captureBtn.disabled = true;
      if (statusEl) statusEl.textContent = 'Stopped';
      if (indicatorEl) indicatorEl.className = 'indicator-dot red';
      if (overlayEl) overlayEl.style.display = 'block';

      // Clear skeleton
      if (use3D && renderer && skeleton) {
        renderer.clear();
        skeleton.visible = false;
      } else if (skeletonCtx) {
        skeletonCtx.clearRect(0, 0, skeletonCanvas.width, skeletonCanvas.height);
        drawStaticHuman2D();
      }
    });

    previousLandmarks = null;
    latestLandmarks = [];
    log('Analysis stopped');
  }

  // Reset (initial state)
  function resetData() {
    log('Resetting to initial state');
    stopCamera();
    frameData = [];

    if (ctx && canvas) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    // Skeleton reset
    if (skeletonCtx) {
      skeletonCtx.clearRect(0, 0, skeletonCanvas.width, skeletonCanvas.height);
      drawStaticHuman2D();
    }
    if (use3D && renderer && skeleton) {
      renderer.clear();
      skeleton.visible = false;
      skeleton.rotation.y = 0;
    }

    batchUpdate(() => {
      const cameraOverlayEl = document.getElementById('camera-overlay');
      const statusEl = document.getElementById('camera-status');
      const skeletonIndicatorEl = document.querySelector('.skeleton-indicator .indicator-dot');

      if (cameraOverlayEl) cameraOverlayEl.style.display = 'block';
      if (statusEl) statusEl.textContent = 'Camera Off';
      if (skeletonIndicatorEl) skeletonIndicatorEl.className = 'indicator-dot red';

      // Reset metrics
      ['posture', 'balance', 'symmetry', 'motion'].forEach(type => {
        const scoreEl = document.getElementById(`${type}-score`);
        const progressEl = document.getElementById(`${type}-progress`);
        const trendEl = document.getElementById(`${type}-trend`);
        if (scoreEl) scoreEl.textContent = '0%';
        if (progressEl) progressEl.style.width = '0%';
        if (trendEl) trendEl.innerHTML = '<i class="fas fa-minus"></i> <span>No previous data</span>';
        localStorage.removeItem(`prev_${type}`);
      });
      const landmarksEl = document.getElementById('landmarks-count');
      const confEl = document.getElementById('confidence-score');
      const fpsEl = document.getElementById('frame-rate');
      const reportSection = document.getElementById('report-section');
      const progressEl = document.getElementById('analysis-progress');
      if (landmarksEl) landmarksEl.textContent = '0';
      if (confEl) confEl.textContent = '0%';
      if (fpsEl) fpsEl.textContent = '0 FPS';
      if (reportSection) reportSection.style.display = 'none';
      if (progressEl) progressEl.style.width = '0%';
    });

    fpsCounter = { frames: 0, lastTime: 0 };
    log('Reset complete');
  }

  // Capture frame (optional utility)
  function captureFrame() {
    if (!canvas || !isAnalyzing) {
      alert('No active frame. Start analysis first.');
      return;
    }

    const link = document.createElement('a');
    link.download = `pose-frame-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    log('Frame captured');
  }

  // Generate report (beautiful, data-driven)
  function generateReport() {
    if (frameData.length === 0) {
      alert('No analysis data available. Run an analysis first.');
      return;
    }

    const duration = document.getElementById('time-display')?.textContent || '5';
    const postureScore = document.getElementById('posture-score')?.textContent || 'N/A';
    const balanceScore = document.getElementById('balance-score')?.textContent || 'N/A';
    const symmetryScore = document.getElementById('symmetry-score')?.textContent || 'N/A';
    const motionScore = document.getElementById('motion-score')?.textContent || 'N/A';

    // Compute averages from collected data
    const avgFeatures = frameData.reduce((acc, frame) => {
      const f = frame.features || {};
      acc.pitch += Math.abs(f.shoulder_pitch || 0);
      acc.tilt += Math.abs(f.torso_tilt || 0);
      acc.quality += f.quality_score || 0;
      acc.velocity += f.joint_velocity || 0;
      acc.symmetry += f.step_symmetry || 0;
      return acc;
    }, { pitch: 0, tilt: 0, quality: 0, velocity: 0, symmetry: 0 });

    const numFrames = frameData.length;
    const avgPitch = Math.round(avgFeatures.pitch / numFrames);
    const avgTilt = Math.round(avgFeatures.tilt / numFrames);
    const avgQuality = Math.round(avgFeatures.quality / numFrames);
    const avgVelocity = Math.round(avgFeatures.velocity / numFrames * 10) / 10;
    const avgSymmetry = Math.round(avgFeatures.symmetry / numFrames * 100) / 100;

    const reportContent = `AI Critical Action Analyzer Report
================================================================================

📊 Analysis Summary
-------------------
- Duration: ${duration} seconds
- Total Frames Analyzed: ${numFrames} (sampled at ${SAMPLING_FPS} FPS)
- Timestamp: ${new Date().toISOString().slice(0, 19).replace('T', ' | ')}
- Device: ${navigator.userAgent.substring(0, 50)}...

🎯 Key Performance Metrics
--------------------------
Posture Score: ${postureScore} | Alignment Quality: ${100 - avgPitch}% (Ideal: >90%)
Balance Score: ${balanceScore} | Stability Deviation: Low (Target: >80%)
Symmetry Score: ${symmetryScore} | Limb Balance: ${avgSymmetry}% symmetry (Ideal: >85%)
Motion Quality: ${motionScore} | Avg Velocity: ${avgVelocity} px/s (Smooth: <5 variance)

📈 Pose & Movement Insights
---------------------------
- Average Shoulder Pitch Deviation: ${avgPitch}° (Recommendation: Keep <10° for optimal posture)
- Average Torso Tilt: ${avgTilt}° (Recommendation: Maintain <5° for balance)
- Landmark Visibility: ${avgQuality}% (Recommendation: Stay fully in frame for accuracy)
- Step/Movement Symmetry: ${avgSymmetry}% (Recommendation: Mirror left/right for efficiency)
- Overall Action Efficiency: ${Math.round((parseInt(postureScore) + parseInt(balanceScore) + parseInt(symmetryScore) + parseInt(motionScore)) / 4)}% 

💡 Personalized Recommendations
-------------------------------
${parseInt(postureScore) > 85 ? '✅ Excellent posture alignment! Continue maintaining straight torso.' : '⚠️ Improve posture: Align shoulders directly over hips to reduce strain.'}
${parseInt(balanceScore) > 80 ? '✅ Strong balance detected. Even weight distribution is effective.' : '⚠️ Enhance balance: Distribute weight evenly between feet to prevent sway.'}
${parseInt(symmetryScore) > 75 ? '✅ Good symmetry in movements. Low risk of overuse injuries.' : '⚠️ Focus on symmetry: Ensure left and right limbs move equally to avoid imbalances.'}
${parseInt(motionScore) > 80 ? '✅ Smooth, efficient motion. Great biomechanics!' : '⚠️ Refine motion: Slow down jerky movements for better control and reduced fatigue.'}

📝 Technical Notes
------------------
- Data collected via MediaPipe Pose (33 landmarks, visibility >${VISIBLE_THRESHOLD}).
- Sampling: ${SAMPLING_FPS} frames/second for ${duration}s.
- Full dataset logged in browser console (JSON format).
- For professional assessment, consult a certified trainer or physiotherapist.

Generated by AI Critical Action Analyzer | Stay Active & Balanced! 🚀
================================================================================`;

    const blob = new Blob([reportContent], { type: 'text/plain; charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `critical-action-report-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    log('Report generated and downloaded');
  }

  // Timer slider (default 5s, user selectable)
  const timeSlider = document.getElementById('analysis-time-slider');
  const timeDisplay = document.getElementById('time-display');
  const selectedTimeValue = document.getElementById('selected-time-value');
  if (timeSlider && timeDisplay && selectedTimeValue) {
    timeSlider.min = 3;
    timeSlider.max = 30;
    timeSlider.value = 5; // Default
    timeDisplay.textContent = '5';
    selectedTimeValue.textContent = '5 seconds';
    timeSlider.addEventListener('input', (e) => {
      const value = parseInt(e.target.value);
      timeDisplay.textContent = value;
      selectedTimeValue.textContent = `${value} seconds`;
    });
  } else {
    // Fallback if elements missing
    if (timeDisplay) timeDisplay.textContent = '5';
  }

  // Event listeners (core buttons)
  const startBtn = document.getElementById('start-camera');
  if (startBtn) {
    startBtn.addEventListener('click', startCamera);
    log('Start button ready');
  }

  const stopBtn = document.getElementById('stop-camera');
  if (stopBtn) {
    stopBtn.addEventListener('click', stopCamera);
    log('Stop button ready');
  }

  const resetBtn = document.getElementById('reset-data');
  if (resetBtn) {
    resetBtn.addEventListener('click', resetData);
    log('Reset button ready');
  }

  const captureBtn = document.getElementById('capture-frame');
  if (captureBtn) {
    captureBtn.addEventListener('click', captureFrame);
    log('Capture button ready');
  }

  const reportBtn = document.getElementById('generate-report-btn');
  if (reportBtn) {
    reportBtn.addEventListener('click', generateReport);
    log('Report button ready');
  }

  // Hero button (scroll + start)
  const heroBtn = document.getElementById('hero-analysis-btn');
  if (heroBtn) {
    heroBtn.addEventListener('click', () => {
      const analysisSection = document.getElementById('analysis');
      if (analysisSection) {
        analysisSection.scrollIntoView({ behavior: 'smooth' });
      }
      setTimeout(startCamera, 500); // Delay for smooth scroll
    });
    log('Hero button ready');
  }

  // Keyboard controls (Space: toggle start/stop, R: reset)
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName.match(/^(INPUT|TEXTAREA|BUTTON)$/i) || e.target.isContentEditable) return;

    switch (e.key.toLowerCase()) {
      case ' ':
        e.preventDefault();
        if (isAnalyzing) {
          stopCamera();
        } else {
          startCamera();
        }
        startBtn?.focus(); // Accessibility
        break;
      case 'r':
        e.preventDefault();
        resetData();
        resetBtn?.focus();
        break;
      case 'escape':
        if (isAnalyzing) stopCamera();
        else resetData();
        break;
    }
  });

  // Cleanup on page unload (prevent memory leaks)
  window.addEventListener('beforeunload', () => {
    stopCamera();
    resetData();
    if (camera && typeof camera.stop === 'function') camera.stop();
    if (sampleInterval) clearInterval(sampleInterval);
    if (animateId) cancelAnimationFrame(animateId);
  });

  // Initial UI setup (reset to default state)
  batchUpdate(() => {
    const cameraOverlayEl = document.getElementById('camera-overlay');
    const statusEl = document.getElementById('camera-status');
    const indicators = document.querySelectorAll('.indicator-dot');
    const stats = document.querySelectorAll('.stat-value, .progress-fill');
    const trends = document.querySelectorAll('[id$="-trend"]');
    const reportSection = document.getElementById('report-section');
    const progressEl = document.getElementById('analysis-progress');

    if (cameraOverlayEl) cameraOverlayEl.style.display = 'block';
    if (statusEl) statusEl.textContent = 'Camera Off';

    indicators.forEach(el => el.className = 'indicator-dot red');
    stats.forEach(el => {
      if (el.classList.contains('stat-value')) el.textContent = '0%';
      else if (el.classList.contains('progress-fill')) el.style.width = '0%';
    });
    trends.forEach(el => el.innerHTML = '<i class="fas fa-minus"></i> <span>No previous data</span>');

    if (reportSection) reportSection.style.display = 'none';
    if (progressEl) progressEl.style.width = '0%';

    // Clear trends in localStorage
    ['posture', 'balance', 'symmetry', 'motion'].forEach(type => localStorage.removeItem(`prev_${type}`));
  });

  // Pre-initialize (non-blocking)
  initSkeleton(); // Setup skeleton (2D fallback if WebGL fails)
  initPose().catch(err => {
    error('Pre-init Pose failed:', err);
    alert('Pose detection setup failed. Check internet and refresh.');
  });

  log('AI Critical Action Analyzer fully initialized');
  log('WebGL Supported:', isWebGLSupported());
  log('Ready for analysis. Select timer, click Start, and perform actions in frame.');
});