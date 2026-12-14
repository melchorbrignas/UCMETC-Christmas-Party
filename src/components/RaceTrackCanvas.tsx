import { useEffect, useRef } from 'react';
import type { Participant, RaceStatus } from '../types/raffle';
import { stadiumAudio } from '../utils/audio';
import { drawRunner } from '../utils/drawRunner';

interface RaceTrackCanvasProps {
  participants: Participant[];
  raceStatus: RaceStatus;
  lockedWinnerId: string | null;
  raceDurationSeconds: number;
  resetVersion: number;
  onSlowMoStart: () => void;
  onWinnerCrossed: (winner: Participant) => void;
  onElapsedChange?: (seconds: number) => void;
}

interface RunnerSim {
  participant: Participant;
  laneIndex: number;
  progress: number; // 0.0 -> 1.0+
  stridePhase: number;
  currentSpeed: number;
  earlyWeight: number;
  midWeight: number;
  lateKick: number;
  oscFreq: number;
  oscPhase: number;
  finishCap: number; // < 0.985 for non-winners before tape breaks
  celebrating: boolean;
}

interface Spectator {
  xRatio: number;
  row: number;
  color: string;
  shirt: string;
  phase: number;
}

interface DustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
}

const WORLD_WIDTH = 1800;
const TRACK_START_X = 160;
const TRACK_FINISH_X = 1620;
const TRACK_SPAN = TRACK_FINISH_X - TRACK_START_X;

const SPECTATOR_SHIRTS = [
  '#E11D48',
  '#2563EB',
  '#F59E0B',
  '#10B981',
  '#EC4899',
  '#8B5CF6',
  '#F8FAFC',
  '#38BDF8',
];

function createSpectators(count: number): Spectator[] {
  const list: Spectator[] = [];
  for (let i = 0; i < count; i++) {
    list.push({
      xRatio: ((i + 0.5) / count) + (((i * 37) % 10) - 5) * 0.0012,
      row: i % 4,
      color: i % 3 === 0 ? '#FDE2C8' : i % 3 === 1 ? '#D4A373' : '#8D5524',
      shirt: SPECTATOR_SHIRTS[(i * 7) % SPECTATOR_SHIRTS.length],
      phase: (i * 1.37) % (Math.PI * 2),
    });
  }
  return list;
}

export function RaceTrackCanvas({
  participants,
  raceStatus,
  lockedWinnerId,
  raceDurationSeconds,
  resetVersion,
  onSlowMoStart,
  onWinnerCrossed,
  onElapsedChange,
}: RaceTrackCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spectatorsRef = useRef<Spectator[]>(createSpectators(180));
  const arenaLogoRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const img = new Image();
    img.src = '/assets/aistudio/UC_LOGO_c23bcfcc.png';
    arenaLogoRef.current = img;
  }, []);

  // Mutable simulation state held in refs for 60fps animation without React re-render overhead
  const simRef = useRef<{
    runners: RunnerSim[];
    dust: DustParticle[];
    elapsed: number;
    slowMoActive: boolean;
    slowMoTriggered: boolean;
    winnerCrossed: boolean;
    tapeBreakTime: number;
    cameraZoom: number;
    cameraFocusX: number;
    cameraFocusY: number;
    lastReportTime: number;
  }>({
    runners: [],
    dust: [],
    elapsed: 0,
    slowMoActive: false,
    slowMoTriggered: false,
    winnerCrossed: false,
    tapeBreakTime: 0,
    cameraZoom: 1,
    cameraFocusX: WORLD_WIDTH / 2,
    cameraFocusY: 0.55,
    lastReportTime: 0,
  });

  const statusRef = useRef(raceStatus);
  statusRef.current = raceStatus;

  const winnerIdRef = useRef(lockedWinnerId);
  winnerIdRef.current = lockedWinnerId;

  const durationRef = useRef(raceDurationSeconds);
  durationRef.current = raceDurationSeconds;

  const callbacksRef = useRef({ onSlowMoStart, onWinnerCrossed, onElapsedChange });
  callbacksRef.current = { onSlowMoStart, onWinnerCrossed, onElapsedChange };

  // Reinitialize runners when participants list changes while IDLE or on explicit resetVersion
  useEffect(() => {
    const runners: RunnerSim[] = participants.map((participant, idx) => {
      // Deterministic yet varied per-reset speed profiles
      const r1 = Math.random();
      const r2 = Math.random();
      const r3 = Math.random();
      return {
        participant,
        laneIndex: idx,
        progress: 0,
        stridePhase: (idx * 0.7) % (Math.PI * 2),
        currentSpeed: 0,
        earlyWeight: 0.75 + r1 * 0.55,
        midWeight: 0.72 + r2 * 0.56,
        lateKick: 0.8 + r3 * 0.45,
        oscFreq: 2.2 + Math.random() * 2.1,
        oscPhase: Math.random() * Math.PI * 2,
        finishCap: 0.88 + Math.random() * 0.098, // strictly < 0.98
        celebrating: false,
      };
    });

    simRef.current = {
      runners,
      dust: [],
      elapsed: 0,
      slowMoActive: false,
      slowMoTriggered: false,
      winnerCrossed: false,
      tapeBreakTime: 0,
      cameraZoom: 1,
      cameraFocusX: WORLD_WIDTH / 2,
      cameraFocusY: 0.55,
      lastReportTime: 0,
    };
    callbacksRef.current.onElapsedChange?.(0);
  }, [participants, resetVersion]);

  // Main 60fps animation & physics loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
    };

    const observer = new ResizeObserver(resize);
    if (canvas.parentElement) observer.observe(canvas.parentElement);
    resize();

    const step = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewW = canvas.width / dpr;
      const viewH = canvas.height / dpr;

      const sim = simRef.current;
      const status = statusRef.current;
      const winnerId = winnerIdRef.current;
      const targetDur = Math.max(6, durationRef.current);

      // Update physics if racing or post-finish settle
      const isRacing = status === 'RACING';
      const isFinished = status === 'FINISHED';

      // Determine timeScale (slow motion as winner approaches finish line 0.89 -> 1.0)
      const winnerRunner = sim.runners.find((r) => r.participant.id === winnerId) ?? null;

      let timeScale = 1.0;
      if (isRacing && winnerRunner && !sim.winnerCrossed) {
        if (winnerRunner.progress >= 0.89 && winnerRunner.progress < 1.01) {
          timeScale = 0.28;
          sim.slowMoActive = true;
          if (!sim.slowMoTriggered) {
            sim.slowMoTriggered = true;
            callbacksRef.current.onSlowMoStart();
          }
        } else {
          sim.slowMoActive = false;
        }
      } else {
        sim.slowMoActive = false;
      }

      const simDt = rawDt * timeScale;

      if (isRacing || (isFinished && sim.tapeBreakTime < 2.2)) {
        if (!sim.winnerCrossed && isRacing) {
          sim.elapsed += simDt;
          if (now - sim.lastReportTime > 60) {
            sim.lastReportTime = now;
            callbacksRef.current.onElapsedChange?.(sim.elapsed);
            let maxProg = 0;
            for (let k = 0; k < sim.runners.length; k++) {
              if (sim.runners[k].progress > maxProg) {
                maxProg = sim.runners[k].progress;
              }
            }
            stadiumAudio.updateRaceTelemetry(
              maxProg,
              sim.slowMoActive,
              sim.runners.length
            );
          }
        } else if (isFinished) {
          sim.tapeBreakTime += rawDt;
        }

        const normTime = sim.elapsed / targetDur;

        for (let i = 0; i < sim.runners.length; i++) {
          const r = sim.runners[i];
          const isWinner = r.participant.id === winnerId;

          if (!sim.winnerCrossed) {
            // Dynamic multi-phase velocity so lead changes organically mid-race
            const wave =
              Math.sin(sim.elapsed * r.oscFreq + r.oscPhase) * 0.26 +
              Math.cos(sim.elapsed * 1.1 + r.laneIndex) * 0.12;

            let phaseFactor = 1.0;
            if (normTime < 0.35) {
              phaseFactor = r.earlyWeight;
            } else if (normTime < 0.7) {
              phaseFactor = r.midWeight;
            } else {
              phaseFactor = r.lateKick;
            }

            let targetSpeed = (1 / targetDur) * (phaseFactor + wave);

            if (isWinner) {
              // Ensure the chosen winner stays competitive early, then surges decisively in final 28%
              if (normTime > 0.68) {
                const remainingDist = Math.max(0.01, 1.005 - r.progress);
                const remainingTime = Math.max(0.35, targetDur - sim.elapsed);
                const neededSpeed = remainingDist / remainingTime;
                targetSpeed = Math.max(targetSpeed * 1.15, neededSpeed * 1.08);
              }
              targetSpeed = Math.max(0.055, targetSpeed);
            } else {
              // Non-winners smoothly decelerate if approaching their finishCap before winner crosses
              if (r.progress >= r.finishCap - 0.03) {
                const headroom = Math.max(0, r.finishCap - r.progress);
                targetSpeed = Math.min(targetSpeed, headroom * 1.8 + 0.008);
              }
              targetSpeed = Math.max(0.018, targetSpeed);
            }

            r.currentSpeed += (targetSpeed - r.currentSpeed) * Math.min(1, simDt * 5.5);
            r.progress += r.currentSpeed * simDt;

            if (!isWinner && r.progress > r.finishCap) {
              r.progress = r.finishCap;
            }

            r.stridePhase += r.currentSpeed * simDt * 130;

            if (isWinner && r.progress >= 1.0 && !sim.winnerCrossed) {
              sim.winnerCrossed = true;
              r.celebrating = true;
              callbacksRef.current.onElapsedChange?.(sim.elapsed);
              callbacksRef.current.onWinnerCrossed(r.participant);
            }
          } else {
            // Post-winner finish: winner slows to celebratory jog, others run past finish
            if (isWinner) {
              r.currentSpeed *= Math.pow(0.25, rawDt);
              if (r.progress < 1.045) {
                r.progress += r.currentSpeed * rawDt * 0.6;
              }
              r.stridePhase += rawDt * 9.5;
            } else {
              if (r.progress < 1.06) {
                const coast = Math.max(0.05, r.currentSpeed);
                r.progress += coast * rawDt;
                r.stridePhase += coast * rawDt * 115;
              } else {
                r.currentSpeed *= Math.pow(0.15, rawDt);
              }
            }
          }

          // Spawn occasional track dust when sprinting fast
          if (isRacing && !sim.winnerCrossed && Math.random() < 0.14 && sim.dust.length < 180) {
            const rx = TRACK_START_X + r.progress * TRACK_SPAN;
            sim.dust.push({
              x: rx - 8,
              y: r.laneIndex, // store lane index, resolve Y during render
              vx: -24 - Math.random() * 25,
              vy: -6 - Math.random() * 14,
              life: 0,
              maxLife: 0.35 + Math.random() * 0.25,
              size: 2.2 + Math.random() * 2.5,
            });
          }
        }
      }

      // Update dust particles
      for (let i = sim.dust.length - 1; i >= 0; i--) {
        const p = sim.dust[i];
        p.life += simDt;
        p.x += p.vx * simDt;
        if (p.life >= p.maxLife) {
          sim.dust.splice(i, 1);
        }
      }

      // Compute layout geometry in world coordinates
      const worldHeight = Math.max(680, (viewH / Math.max(1, viewW)) * WORLD_WIDTH);
      const stadiumTopH = worldHeight * 0.26;
      const infieldTop = stadiumTopH;
      const infieldH = worldHeight * 0.08;
      const trackTop = infieldTop + infieldH;
      const trackBottom = worldHeight * 0.94;
      const trackH = trackBottom - trackTop;

      // Update dynamic broadcast camera
      let targetZoom = 1.0;
      let targetFocusX = WORLD_WIDTH / 2;
      let targetFocusY = worldHeight * 0.5;

      if (status === 'RACING' || status === 'PAUSED') {
        // Find lead runner
        let leadProgress = 0;
        let leadLane = Math.floor(sim.runners.length / 2);
        for (const r of sim.runners) {
          if (r.progress > leadProgress) {
            leadProgress = r.progress;
            leadLane = r.laneIndex;
          }
        }

        if (sim.slowMoActive && winnerRunner) {
          targetZoom = 1.62;
          targetFocusX = TRACK_START_X + winnerRunner.progress * TRACK_SPAN;
          const totalCount = Math.max(1, sim.runners.length);
          const runnerYRatio = (winnerRunner.laneIndex + 0.5) / totalCount;
          targetFocusY = trackTop + runnerYRatio * trackH;
        } else {
          targetZoom = 1.18;
          const leadX = TRACK_START_X + leadProgress * TRACK_SPAN;
          targetFocusX = Math.max(WORLD_WIDTH * 0.42, Math.min(WORLD_WIDTH * 0.62, leadX));
          targetFocusY = worldHeight * 0.52;
          void leadLane;
        }
      } else if (status === 'FINISHED' && winnerRunner) {
        targetZoom = 1.48;
        targetFocusX = TRACK_START_X + Math.min(1.03, winnerRunner.progress) * TRACK_SPAN;
        const totalCount = Math.max(1, sim.runners.length);
        const runnerYRatio = (winnerRunner.laneIndex + 0.5) / totalCount;
        targetFocusY = trackTop + runnerYRatio * trackH;
      }

      const camSmooth = Math.min(1, rawDt * (sim.slowMoActive ? 4.5 : 2.8));
      sim.cameraZoom += (targetZoom - sim.cameraZoom) * camSmooth;
      sim.cameraFocusX += (targetFocusX - sim.cameraFocusX) * camSmooth;
      sim.cameraFocusY += (targetFocusY - sim.cameraFocusY) * camSmooth;

      // Render Scene
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, viewW, viewH);

      const baseScale = viewW / WORLD_WIDTH;
      const effectiveScale = baseScale * sim.cameraZoom;

      // Clamp camera so stadium edges stay covered
      const visibleWorldW = viewW / effectiveScale;
      const visibleWorldH = viewH / effectiveScale;
      const minCenterX = visibleWorldW / 2;
      const maxCenterX = Math.max(minCenterX, WORLD_WIDTH - visibleWorldW / 2);
      const minCenterY = visibleWorldH / 2;
      const maxCenterY = Math.max(minCenterY, worldHeight - visibleWorldH / 2);

      const clampedFocusX = Math.max(minCenterX, Math.min(maxCenterX, sim.cameraFocusX));
      const clampedFocusY = Math.max(minCenterY, Math.min(maxCenterY, sim.cameraFocusY));

      ctx.save();
      ctx.translate(viewW / 2, viewH / 2);
      ctx.scale(effectiveScale, effectiveScale);
      ctx.translate(-clampedFocusX, -clampedFocusY);

      // 1. Night Sky & Stadium Roof Backdrop
      const skyGrad = ctx.createLinearGradient(0, 0, 0, stadiumTopH);
      skyGrad.addColorStop(0, '#070B14');
      skyGrad.addColorStop(1, '#111B33');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, WORLD_WIDTH, stadiumTopH);

      // Stadium floodlight towers
      const towerXs = [210, 680, 1120, 1590];
      for (const tx of towerXs) {
        // Volumetric light cone
        const cone = ctx.createRadialGradient(tx, 26, 8, tx + 30, trackTop + 140, 420);
        cone.addColorStop(0, 'rgba(254, 243, 199, 0.22)');
        cone.addColorStop(0.5, 'rgba(254, 243, 199, 0.04)');
        cone.addColorStop(1, 'rgba(254, 243, 199, 0)');
        ctx.fillStyle = cone;
        ctx.beginPath();
        ctx.moveTo(tx - 26, 26);
        ctx.lineTo(tx + 26, 26);
        ctx.lineTo(tx + 240, trackBottom);
        ctx.lineTo(tx - 240, trackBottom);
        ctx.closePath();
        ctx.fill();

        // Tower structure & lamp bank
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(tx - 4, 8, 8, 38);
        ctx.fillStyle = '#334155';
        ctx.fillRect(tx - 28, 12, 56, 16);
        ctx.fillStyle = '#FEF9C3';
        for (let lx = -22; lx <= 14; lx += 12) {
          ctx.fillRect(tx + lx, 15, 8, 10);
        }
      }

      // 2. Grandstand Tiers & Animated Spectators
      const standY = stadiumTopH * 0.34;
      const standH = stadiumTopH - standY;

      // ABELLA GYM Arena Marquee Sign with UC Arena Logo centered above grandstands
      ctx.save();
      const signW = 340;
      const signH = 50;
      const signX = WORLD_WIDTH / 2 - signW / 2;
      const signY = Math.max(8, standY - signH - 6);

      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.roundRect(signX, signY, signW, signH, 6);
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.78)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // White emblem plaque for University of Cebu Arena Logo
      const logoImg = arenaLogoRef.current;
      const hasLogo = Boolean(logoImg && logoImg.complete && logoImg.naturalWidth > 0);
      if (hasLogo && logoImg) {
        const boxX = signX + 8;
        const boxY = signY + 6;
        const boxW = 68;
        const boxH = signH - 12;

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, 4);
        ctx.fill();

        const pad = 4;
        const availW = boxW - pad * 2;
        const availH = boxH - pad * 2;
        const fitScale = Math.min(availW / logoImg.naturalWidth, availH / logoImg.naturalHeight);
        const drawW = logoImg.naturalWidth * fitScale;
        const drawH = logoImg.naturalHeight * fitScale;
        ctx.drawImage(
          logoImg,
          boxX + (boxW - drawW) / 2,
          boxY + (boxH - drawH) / 2,
          drawW,
          drawH
        );
      }

      const textCenterX = hasLogo ? signX + 82 + (signW - 88) / 2 : WORLD_WIDTH / 2;
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 24px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ABELLA GYM', textCenterX, signY + signH / 2 + 1);
      ctx.restore();

      ctx.fillStyle = '#162036';
      ctx.fillRect(0, standY, WORLD_WIDTH, standH);

      // Tier steps
      ctx.fillStyle = '#1E293B';
      for (let r = 0; r < 4; r++) {
        ctx.fillRect(0, standY + r * (standH / 4), WORLD_WIDTH, 2);
      }

      const crowdExcitement =
        status === 'FINISHED'
          ? 2.2
          : isRacing && winnerRunner && winnerRunner.progress > 0.7
          ? 1.7
          : isRacing
          ? 1.0
          : 0.35;

      const tNow = now / 1000;
      const spectators = spectatorsRef.current;
      for (let i = 0; i < spectators.length; i++) {
        const sp = spectators[i];
        const sx = sp.xRatio * WORLD_WIDTH;
        const baseY = standY + 18 + sp.row * ((standH - 22) / 4);
        const hop =
          Math.abs(Math.sin(tNow * (3.5 * crowdExcitement) + sp.phase)) *
          (3.2 * crowdExcitement);
        const sy = baseY - hop;

        // Shirt body
        ctx.fillStyle = sp.shirt;
        ctx.fillRect(sx - 4.5, sy - 6, 9, 8);
        // Head
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sx, sy - 9, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Stadium Digital Ribbon Board along grandstand wall
      ctx.fillStyle = '#0B1120';
      ctx.fillRect(0, stadiumTopH - 24, WORLD_WIDTH, 24);
      ctx.fillStyle = '#F59E0B';
      ctx.font = '700 13px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let bx = 220; bx < WORLD_WIDTH; bx += 450) {
        ctx.fillText(
          'UCMETC RAFFLE 2026  ·  ABELLA GYM  ·  PHOTO FINISH TRACK',
          bx,
          stadiumTopH - 12
        );
      }

      // 3. Infield Emerald Turf
      const turfGrad = ctx.createLinearGradient(0, infieldTop, 0, trackTop);
      turfGrad.addColorStop(0, '#14532D');
      turfGrad.addColorStop(1, '#166534');
      ctx.fillStyle = turfGrad;
      ctx.fillRect(0, infieldTop, WORLD_WIDTH, infieldH);

      // Alternating mowed turf stripes
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      for (let sx = 0; sx < WORLD_WIDTH; sx += 120) {
        ctx.fillRect(sx, infieldTop, 60, infieldH);
      }

      // White track curb border
      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(0, trackTop - 5, WORLD_WIDTH, 5);

      // 4. Tartan Running Track Surface
      const trackGrad = ctx.createLinearGradient(0, trackTop, 0, trackBottom);
      trackGrad.addColorStop(0, '#B8392E');
      trackGrad.addColorStop(0.5, '#A62D23');
      trackGrad.addColorStop(1, '#8F231B');
      ctx.fillStyle = trackGrad;
      ctx.fillRect(0, trackTop, WORLD_WIDTH, trackH);

      // Bottom apron
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, trackBottom, WORLD_WIDTH, worldHeight - trackBottom + 40);
      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(0, trackBottom, WORLD_WIDTH, 4);

      // Determine lane layout
      const totalRunners = sim.runners.length;
      const visualLanes =
        totalRunners <= 24 ? Math.max(4, totalRunners) : 12;
      const laneH = trackH / visualLanes;

      // Alternating subtle lane shading & crisp white lane lines
      for (let l = 0; l < visualLanes; l++) {
        const ly = trackTop + l * laneH;
        if (l % 2 === 1) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
          ctx.fillRect(0, ly, WORLD_WIDTH, laneH);
        }
        if (l > 0) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.fillRect(0, ly, WORLD_WIDTH, 1.5);
        }

        // Lane numbers near starting line when <= 24 runners
        if (totalRunners <= 24 && laneH >= 14) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
          ctx.font = `700 ${Math.min(14, Math.max(9, laneH * 0.42))}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(l + 1), TRACK_START_X + 12, ly + laneH / 2);
        }
      }

      // Distance marker lines (25%, 50%, 75%)
      const markers = [
        { pct: 0.25, label: '25%' },
        { pct: 0.5, label: '50%' },
        { pct: 0.75, label: '75%' },
      ];
      for (const m of markers) {
        const mx = TRACK_START_X + m.pct * TRACK_SPAN;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(mx, trackTop);
        ctx.lineTo(mx, trackBottom);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.font = '700 13px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(m.label, mx, trackTop - 16);
      }

      // 5. Clearly Visible START Line
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(TRACK_START_X - 4, trackTop, 8, trackH);
      // START Banner on infield
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.roundRect(TRACK_START_X - 38, trackTop - 36, 76, 26, 4);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 15px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('START', TRACK_START_X, trackTop - 23);

      // 6. Clearly Visible Checkered FINISH Line
      const checkSize = 10;
      const checkRows = Math.ceil(trackH / checkSize);
      for (let r = 0; r < checkRows; r++) {
        for (let c = 0; c < 2; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#FFFFFF' : '#0F172A';
          ctx.fillRect(
            TRACK_FINISH_X - checkSize + c * checkSize,
            trackTop + r * checkSize,
            checkSize,
            Math.min(checkSize, trackBottom - (trackTop + r * checkSize))
          );
        }
      }

      // FINISH Banner on infield
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.roundRect(TRACK_FINISH_X - 44, trackTop - 38, 88, 28, 4);
      ctx.fill();
      ctx.fillStyle = '#0F172A';
      ctx.font = '800 16px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('FINISH', TRACK_FINISH_X, trackTop - 24);

      // Gold Finish Tape (snaps when winner crosses)
      if (!sim.winnerCrossed) {
        ctx.strokeStyle = '#FCD34D';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(TRACK_FINISH_X, trackTop + 4);
        ctx.lineTo(TRACK_FINISH_X, trackBottom - 4);
        ctx.stroke();
      } else if (sim.tapeBreakTime < 2.0) {
        const snapAlpha = Math.max(0, 1 - sim.tapeBreakTime / 2.0);
        const flutter = Math.sin(sim.tapeBreakTime * 16) * 28;
        ctx.strokeStyle = `rgba(252, 211, 77, ${snapAlpha})`;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(TRACK_FINISH_X, trackTop + 4);
        ctx.quadraticCurveTo(
          TRACK_FINISH_X + 30 + flutter,
          trackTop + trackH * 0.22,
          TRACK_FINISH_X + 55,
          trackTop + trackH * 0.38
        );
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(TRACK_FINISH_X, trackBottom - 4);
        ctx.quadraticCurveTo(
          TRACK_FINISH_X + 30 - flutter,
          trackBottom - trackH * 0.22,
          TRACK_FINISH_X + 55,
          trackBottom - trackH * 0.38
        );
        ctx.stroke();
      }

      // Helper to resolve runner Y position and scale
      const runnerScale =
        totalRunners <= 8
          ? 1.05
          : totalRunners <= 14
          ? 0.86
          : totalRunners <= 24
          ? 0.68
          : totalRunners <= 50
          ? 0.56
          : 0.46;

      const getRunnerY = (laneIdx: number) => {
        if (totalRunners <= 24) {
          const padTop = laneH * 0.78;
          return trackTop + laneIdx * laneH + padTop;
        }
        // Pack sprint across track height with top/bottom breathing room
        const ratio = (laneIdx + 0.5) / Math.max(1, totalRunners);
        return trackTop + 26 + ratio * (trackH - 36);
      };

      // Draw Dust Particles
      for (let i = 0; i < sim.dust.length; i++) {
        const p = sim.dust[i];
        const alpha = (1 - p.life / p.maxLife) * 0.45;
        const py = getRunnerY(p.y);
        ctx.fillStyle = `rgba(253, 230, 138, ${alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, py - 2, p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // Sort runners by Y for natural painter's depth order
      const sorted = [...sim.runners].sort((a, b) => a.laneIndex - b.laneIndex);

      // Identify top 12 front runners for label priority when field > 35
      let labelAllowedIds: Set<string> | null = null;
      if (totalRunners > 35) {
        const byProgress = [...sim.runners].sort((a, b) => b.progress - a.progress);
        labelAllowedIds = new Set<string>();
        for (let k = 0; k < Math.min(12, byProgress.length); k++) {
          labelAllowedIds.add(byProgress[k].participant.id);
        }
        if (winnerId && sim.slowMoActive) {
          labelAllowedIds.add(winnerId);
        }
      }

      // 7. Render Every Animated Human Runner
      for (let i = 0; i < sorted.length; i++) {
        const r = sorted[i];
        const rx = TRACK_START_X + r.progress * TRACK_SPAN;
        const ry = getRunnerY(r.laneIndex);
        const isWinner = r.participant.id === winnerId;

        const pose: 'ready' | 'running' | 'celebrating' =
          status === 'IDLE'
            ? 'ready'
            : r.celebrating || (isFinished && isWinner)
            ? 'celebrating'
            : 'running';

        // Highlight spotlight ring during slow-motion / finish
        if (isWinner && (sim.slowMoActive || isFinished)) {
          ctx.save();
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.ellipse(rx, ry + 2, 22 * runnerScale, 7 * runnerScale, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        drawRunner({
          ctx,
          x: rx,
          y: ry,
          scale: runnerScale,
          appearance: r.participant.appearance,
          stridePhase: r.stridePhase,
          speedRatio: r.currentSpeed * targetDur,
          pose,
          showBib: runnerScale >= 0.55,
        });

        // Visible Participant Name Label
        const shouldDrawLabel =
          !labelAllowedIds || labelAllowedIds.has(r.participant.id);

        if (shouldDrawLabel) {
          const isHighlighted = isWinner && (sim.slowMoActive || isFinished);
          const fontSize =
            totalRunners <= 12 ? 12.5 : totalRunners <= 24 ? 10.5 : 10;
          ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;

          const displayName =
            r.participant.name.length > 20
              ? `${r.participant.name.slice(0, 18)}…`
              : r.participant.name;
          const textW = ctx.measureText(displayName).width;
          const padX = 7;
          const tagW = textW + padX * 2;
          const tagH = fontSize + 6;

          // When <=24 lanes, place tag horizontally behind runner in their own lane so lanes never collide
          const useLaneTrailingTag = totalRunners <= 24;
          const tagX = useLaneTrailingTag
            ? rx - 18 * runnerScale - tagW
            : rx - tagW / 2;
          const tagY = useLaneTrailingTag
            ? ry - 20 * runnerScale - tagH / 2
            : ry - 48 * runnerScale - tagH;

          ctx.fillStyle = isHighlighted
            ? 'rgba(245, 158, 11, 0.96)'
            : 'rgba(11, 17, 32, 0.88)';
          ctx.beginPath();
          ctx.roundRect(tagX, tagY, tagW, tagH, 4);
          ctx.fill();

          ctx.strokeStyle = isHighlighted
            ? '#FEF08A'
            : 'rgba(255, 255, 255, 0.22)';
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.fillStyle = isHighlighted ? '#0F172A' : '#F8FAFC';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(displayName, tagX + tagW / 2, tagY + tagH / 2 + 0.5);
        }
      }

      ctx.restore();

      // 8. Broadcast HUD Overlays inside Canvas Frame (always razor-sharp screen space)
      // Top-left Live Race Clock & Slow-Motion Badge
      if (status !== 'IDLE') {
        ctx.save();
        ctx.fillStyle = 'rgba(11, 17, 32, 0.85)';
        ctx.beginPath();
        ctx.roundRect(16, 16, sim.slowMoActive ? 248 : 138, 38, 6);
        ctx.fill();
        ctx.strokeStyle = sim.slowMoActive
          ? 'rgba(245, 158, 11, 0.7)'
          : 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        ctx.font = '700 17px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${sim.elapsed.toFixed(2)}s`, 30, 35);

        if (sim.slowMoActive) {
          ctx.fillStyle = '#F59E0B';
          ctx.font = '800 14px "Barlow Condensed", sans-serif';
          ctx.fillText('PHOTO FINISH · SLOW-MO', 108, 35);
        }
        ctx.restore();
      }

      // Empty state message inside canvas if zero eligible runners
      if (sim.runners.length === 0) {
        ctx.save();
        ctx.fillStyle = 'rgba(11, 17, 32, 0.82)';
        ctx.beginPath();
        ctx.roundRect(viewW / 2 - 220, viewH / 2 - 44, 440, 88, 10);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        ctx.font = '700 22px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('NO ELIGIBLE RUNNERS ON THE TRACK', viewW / 2, viewH / 2 - 10);
        ctx.fillStyle = '#94A3B8';
        ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(
          'Add participants or click "Allow All Eligible" to race.',
          viewW / 2,
          viewH / 2 + 18
        );
        ctx.restore();
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#070B14] rounded-lg border border-white/10">
      <canvas
        ref={canvasRef}
        className="w-full h-full block"
        aria-label="Interactive running raffle stadium track"
      />
    </div>
  );
}
