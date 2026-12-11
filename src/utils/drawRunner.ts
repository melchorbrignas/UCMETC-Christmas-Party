import type { RunnerAppearance } from '../types/raffle';

export interface DrawRunnerOptions {
  ctx: CanvasRenderingContext2D;
  x: number;
  y: number;
  scale: number;
  appearance: RunnerAppearance;
  stridePhase: number;
  speedRatio: number; // 0 = standing ready, 0.5..1.4 = sprinting
  pose: 'ready' | 'running' | 'celebrating';
  showBib?: boolean;
}

/**
 * Draws an articulated 2D human athlete in side-3/4 broadcast perspective.
 * Anchor (x, y) is the runner's foot contact center on the track.
 */
export function drawRunner({
  ctx,
  x,
  y,
  scale,
  appearance,
  stridePhase,
  speedRatio,
  pose,
  showBib = true,
}: DrawRunnerOptions) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 2, 16, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();

  const isRunning = pose === 'running';
  const isCelebrating = pose === 'celebrating';

  const bounce = isRunning
    ? Math.abs(Math.sin(stridePhase)) * -4.2 * Math.min(1.2, speedRatio)
    : isCelebrating
    ? Math.abs(Math.sin(stridePhase)) * -6
    : 0;

  const torsoLean = isRunning
    ? 0.22 * Math.min(1.3, speedRatio)
    : pose === 'ready'
    ? 0.28
    : -0.04;

  const hipX = 0;
  const hipY = -20 + bounce;

  const legSwing = isRunning ? Math.sin(stridePhase) * 0.85 : pose === 'ready' ? 0.38 : 0.15;
  const backLegSwing = isRunning
    ? Math.sin(stridePhase + Math.PI) * 0.85
    : pose === 'ready'
    ? -0.35
    : -0.15;

  const drawLimb = (
    sx: number,
    sy: number,
    angle1: number,
    len1: number,
    angle2: number,
    len2: number,
    color: string,
    width: number,
    shoeColor?: string
  ) => {
    const mx = sx + Math.sin(angle1) * len1;
    const my = sy + Math.cos(angle1) * len1;
    const ex = mx + Math.sin(angle2) * len2;
    const ey = my + Math.cos(angle2) * len2;

    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(mx, my);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    if (shoeColor) {
      ctx.fillStyle = shoeColor;
      ctx.beginPath();
      ctx.ellipse(ex + 3, ey + 1, 5.5, 2.8, -0.15, 0, Math.PI * 2);
      ctx.fill();
      // White sole trim
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(ex - 1.5, ey + 2, 9, 1.4);
    }
  };

  // Back leg
  const backKneeBend = isRunning
    ? Math.max(0, -Math.cos(stridePhase + Math.PI)) * 0.85
    : pose === 'ready'
    ? 0.55
    : 0.1;
  drawLimb(
    hipX - 2,
    hipY,
    backLegSwing,
    11,
    backLegSwing - backKneeBend,
    11,
    shadeColor(appearance.skinColor, -22),
    4.6,
    '#0F172A'
  );

  // Back arm
  const shoulderX = hipX + Math.sin(torsoLean) * 18;
  const shoulderY = hipY - Math.cos(torsoLean) * 18;

  if (isCelebrating) {
    drawLimb(
      shoulderX - 2,
      shoulderY + 2,
      -2.35,
      10,
      -2.55 + Math.sin(stridePhase) * 0.2,
      9,
      shadeColor(appearance.skinColor, -18),
      3.8
    );
  } else {
    const backArmSwing = isRunning ? Math.sin(stridePhase) * 0.9 : pose === 'ready' ? -0.5 : 0.1;
    drawLimb(
      shoulderX - 2,
      shoulderY + 2,
      backArmSwing,
      9,
      backArmSwing + 1.15,
      8.5,
      shadeColor(appearance.skinColor, -18),
      3.8
    );
  }

  // Shorts
  ctx.save();
  ctx.translate(hipX, hipY);
  ctx.rotate(torsoLean * 0.5);
  ctx.fillStyle = appearance.shortsColor;
  ctx.beginPath();
  ctx.roundRect(-6.5, -4, 13, 9, 3);
  ctx.fill();
  ctx.restore();

  // Torso Jersey
  ctx.save();
  ctx.translate(hipX, hipY);
  ctx.rotate(torsoLean);
  ctx.fillStyle = appearance.jerseyColor;
  ctx.beginPath();
  ctx.roundRect(-6.5, -20, 13, 18, 4);
  ctx.fill();

  // Jersey accent stripe
  ctx.fillStyle = appearance.jerseyAccent;
  ctx.fillRect(-2.5, -20, 5, 17);

  // Race bib
  if (showBib) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(-4.5, -14, 9, 6.5);
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 4.8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(appearance.bibNumber), 0, -10.5);
  }
  ctx.restore();

  // Front leg
  const frontKneeBend = isRunning
    ? Math.max(0, -Math.cos(stridePhase)) * 0.85
    : pose === 'ready'
    ? 0.45
    : 0.1;
  drawLimb(
    hipX + 2,
    hipY,
    legSwing,
    11,
    legSwing - frontKneeBend,
    11,
    appearance.skinColor,
    4.8,
    appearance.jerseyColor
  );

  // Head
  const headX = shoulderX + Math.sin(torsoLean) * 8;
  const headY = shoulderY - Math.cos(torsoLean) * 8;

  // Neck
  ctx.strokeStyle = appearance.skinColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(shoulderX, shoulderY);
  ctx.lineTo(headX, headY + 4);
  ctx.stroke();

  // Face
  ctx.fillStyle = appearance.skinColor;
  ctx.beginPath();
  ctx.arc(headX, headY, 6.8, 0, Math.PI * 2);
  ctx.fill();

  // Eye (looking forward right)
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.arc(headX + 3.2, headY - 0.5, 1.05, 0, Math.PI * 2);
  ctx.fill();

  // Hair / Cap
  ctx.fillStyle = appearance.hairColor;
  switch (appearance.hairStyle) {
    case 'cap':
      ctx.fillStyle = appearance.jerseyColor;
      ctx.beginPath();
      ctx.arc(headX, headY - 1.5, 7, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(headX + 2, headY - 2.5, 8.5, 2.2);
      break;
    case 'afro':
      ctx.beginPath();
      ctx.arc(headX - 1, headY - 2.2, 8.2, 0, Math.PI * 2);
      ctx.fill();
      // Re-draw lower face over afro circle
      ctx.fillStyle = appearance.skinColor;
      ctx.beginPath();
      ctx.arc(headX + 1.5, headY + 1.2, 5.2, -0.5, Math.PI * 0.95);
      ctx.fill();
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(headX + 3.4, headY - 0.3, 1.05, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'ponytail':
      ctx.beginPath();
      ctx.arc(headX, headY - 1.5, 6.9, Math.PI * 0.9, Math.PI * 2.05);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(headX - 8.5, headY - 1.5, 4.5, 2.2, -0.35, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'spiky':
      ctx.beginPath();
      ctx.moveTo(headX - 6, headY - 3);
      ctx.lineTo(headX - 4, headY - 10);
      ctx.lineTo(headX - 1, headY - 7);
      ctx.lineTo(headX + 2, headY - 10.5);
      ctx.lineTo(headX + 4, headY - 6.5);
      ctx.lineTo(headX + 6.5, headY - 3);
      ctx.closePath();
      ctx.fill();
      break;
    case 'bob':
      ctx.beginPath();
      ctx.arc(headX - 0.5, headY - 1, 7.2, Math.PI * 0.75, Math.PI * 2.05);
      ctx.fill();
      break;
    case 'short':
    default:
      ctx.beginPath();
      ctx.arc(headX - 0.3, headY - 1.5, 6.9, Math.PI * 0.92, Math.PI * 2.02);
      ctx.fill();
      break;
  }

  // Front arm
  if (isCelebrating) {
    drawLimb(
      shoulderX + 2,
      shoulderY + 2,
      2.35,
      10,
      2.55 - Math.sin(stridePhase) * 0.2,
      9,
      appearance.skinColor,
      4
    );
  } else {
    const frontArmSwing = isRunning
      ? Math.sin(stridePhase + Math.PI) * 0.9
      : pose === 'ready'
      ? 0.55
      : -0.1;
    drawLimb(
      shoulderX + 2,
      shoulderY + 2,
      frontArmSwing,
      9.5,
      frontArmSwing + 1.15,
      8.5,
      appearance.skinColor,
      4
    );
  }

  ctx.restore();
}

function shadeColor(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const num = parseInt(clean, 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 0xff) + amount));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + amount));
  const b = Math.min(255, Math.max(0, (num & 0xff) + amount));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}
