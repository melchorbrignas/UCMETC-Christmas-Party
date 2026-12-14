import * as XLSX from 'xlsx';
import type { WinnerRecord } from '../types/raffle';

const HEADER_CANDIDATES = [
  'name',
  'full name',
  'fullname',
  'participant',
  'participant name',
  'student',
  'employee',
  'player',
  'runner',
];

export async function parseParticipantNamesFromFile(file: File): Promise<string[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];

  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (rows.length === 0) return [];

  // Detect if first row is a header row and which column holds names
  const firstRow = rows[0].map((cell) => String(cell ?? '').trim());
  let nameColIndex = -1;
  let startRowIndex = 0;

  for (let col = 0; col < firstRow.length; col++) {
    const lower = firstRow[col].toLowerCase();
    if (HEADER_CANDIDATES.includes(lower)) {
      nameColIndex = col;
      startRowIndex = 1;
      break;
    }
  }

  // Fallback: pick first non-empty column in first data row
  if (nameColIndex === -1) {
    nameColIndex = Math.max(
      0,
      firstRow.findIndex((cell) => cell.length > 0)
    );
    // If the cell literally says "names" or "list", skip header
    const lowerFirst = firstRow[nameColIndex]?.toLowerCase() ?? '';
    if (
      lowerFirst === 'names' ||
      lowerFirst === 'list' ||
      lowerFirst === 'entry'
    ) {
      startRowIndex = 1;
    }
  }

  const names: string[] = [];
  for (let r = startRowIndex; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;
    const raw = String(row[nameColIndex] ?? '').trim();
    if (raw.length > 0) {
      names.push(raw);
    }
  }
  return names;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportWinnersToCsv(winners: WinnerRecord[], filename = 'ucmetc-raffle-2026-winners.csv') {
  const headers = ['Round', 'Winner Name', 'Date & Time', 'Eligible Participants'];
  const escapeCsv = (val: string | number) => {
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = winners.map((w) => [
    w.round,
    w.participantName,
    new Date(w.wonAt).toLocaleString(),
    w.totalEligible,
  ]);

  const csvContent =
    [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename);
}

export function exportWinnersToExcel(
  winners: WinnerRecord[],
  filename = 'ucmetc-raffle-2026-winners.xlsx'
) {
  const data = winners.map((w) => ({
    Round: w.round,
    'Winner Name': w.participantName,
    'Date & Time': new Date(w.wonAt).toLocaleString(),
    'Eligible Participants': w.totalEligible,
  }));

  const worksheet = XLSX.utils.json_to_sheet(data);
  worksheet['!cols'] = [{ wch: 10 }, { wch: 30 }, { wch: 24 }, { wch: 22 }];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Winners');
  const wbOut = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbOut], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, filename);
}

function loadArenaLogoImage(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = '/assets/aistudio/UC_LOGO_c23bcfcc.png';
  });
}

/**
 * Draws an offline 1920x1080 Broadcast Photo-Finish Winner Certificate PNG
 * and triggers a browser download.
 */
export async function downloadWinnerCertificatePng(winner: WinnerRecord) {
  const logoImg = await loadArenaLogoImage();
  const canvas = document.createElement('canvas');
  canvas.width = 1920;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Stadium night gradient background
  const bg = ctx.createLinearGradient(0, 0, 0, 1080);
  bg.addColorStop(0, '#070B14');
  bg.addColorStop(0.6, '#0F172A');
  bg.addColorStop(1, '#1E293B');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1920, 1080);

  // Subtle floodlight beams
  const beam1 = ctx.createRadialGradient(350, 80, 20, 480, 420, 750);
  beam1.addColorStop(0, 'rgba(245, 158, 11, 0.16)');
  beam1.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = beam1;
  ctx.fillRect(0, 0, 1920, 1080);

  const beam2 = ctx.createRadialGradient(1570, 80, 20, 1440, 420, 750);
  beam2.addColorStop(0, 'rgba(16, 185, 129, 0.14)');
  beam2.addColorStop(1, 'rgba(16, 185, 129, 0)');
  ctx.fillStyle = beam2;
  ctx.fillRect(0, 0, 1920, 1080);

  // Track surface band at bottom
  ctx.fillStyle = '#9E2A22';
  ctx.fillRect(0, 790, 1920, 290);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 4;
  for (let y = 840; y <= 1040; y += 65) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1920, y);
    ctx.stroke();
  }

  // Checkered finish line vertical strip
  const finishX = 1480;
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 2; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#FFFFFF' : '#0F172A';
      ctx.fillRect(finishX + col * 24, 790 + row * 24, 24, 24);
    }
  }

  // Confetti particles
  const confettiColors = ['#F59E0B', '#10B981', '#38BDF8', '#F43F5E', '#FDE047'];
  for (let i = 0; i < 90; i++) {
    ctx.save();
    const x = ((i * 211) % 1840) + 40;
    const y = ((i * 137) % 760) + 40;
    ctx.translate(x, y);
    ctx.rotate((i * 37) % Math.PI);
    ctx.fillStyle = confettiColors[i % confettiColors.length];
    ctx.globalAlpha = 0.85;
    ctx.fillRect(-10, -5, 20, 10);
    ctx.restore();
  }

  // Gold Outer Frame
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
  ctx.lineWidth = 6;
  ctx.strokeRect(48, 48, 1824, 984);

  // University of Cebu Arena Logo plaque (top-left inside frame)
  if (logoImg && logoImg.naturalWidth > 0) {
    const plaqueX = 96;
    const plaqueY = 92;
    const plaqueW = 190;
    const plaqueH = 114;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(plaqueX, plaqueY, plaqueW, plaqueH, 10);
    ctx.fill();

    const pad = 12;
    const scale = Math.min(
      (plaqueW - pad * 2) / logoImg.naturalWidth,
      (plaqueH - pad * 2) / logoImg.naturalHeight
    );
    const dw = logoImg.naturalWidth * scale;
    const dh = logoImg.naturalHeight * scale;
    ctx.drawImage(
      logoImg,
      plaqueX + (plaqueW - dw) / 2,
      plaqueY + (plaqueH - dh) / 2,
      dw,
      dh
    );
  }

  // Header
  ctx.fillStyle = '#F59E0B';
  ctx.font = '700 42px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`UCMETC RAFFLE 2026  ·  ABELLA GYM  ·  ROUND ${winner.round} OFFICIAL WINNER`, 960, 165);

  // Winner Name
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 132px "Barlow Condensed", sans-serif';
  ctx.fillText(winner.participantName.toUpperCase(), 960, 355);

  // Gold horizontal rule
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(660, 405, 600, 6);

  // Metadata line
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 32px "Plus Jakarta Sans", sans-serif';
  const formattedDate = new Date(winner.wonAt).toLocaleString();
  ctx.fillText(
    `1st Place Photo Finish  ·  ${winner.totalEligible} Eligible Runners  ·  ${formattedDate}`,
    960,
    475
  );

  // Draw the winning runner avatar in center-bottom celebrating
  const cx = 960;
  const cy = 770;
  const app = winner.appearance;

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 120, 68, 18, 0, 0, Math.PI * 2);
  ctx.fill();

  // Legs
  ctx.strokeStyle = app.skinColor;
  ctx.lineWidth = 22;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 18, cy + 45);
  ctx.lineTo(cx - 32, cy + 112);
  ctx.moveTo(cx + 18, cy + 45);
  ctx.lineTo(cx + 34, cy + 112);
  ctx.stroke();

  // Shorts
  ctx.fillStyle = app.shortsColor;
  ctx.fillRect(cx - 34, cy + 25, 68, 34);

  // Raised celebratory arms
  ctx.strokeStyle = app.skinColor;
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(cx - 32, cy - 35);
  ctx.lineTo(cx - 82, cy - 95);
  ctx.moveTo(cx + 32, cy - 35);
  ctx.lineTo(cx + 82, cy - 95);
  ctx.stroke();

  // Torso jersey
  ctx.fillStyle = app.jerseyColor;
  ctx.beginPath();
  ctx.roundRect(cx - 38, cy - 52, 76, 86, 14);
  ctx.fill();

  // Bib
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(cx - 22, cy - 26, 44, 30);
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(String(app.bibNumber), cx, cy - 3);

  // Head
  ctx.fillStyle = app.skinColor;
  ctx.beginPath();
  ctx.arc(cx, cy - 90, 34, 0, Math.PI * 2);
  ctx.fill();

  // Hair
  ctx.fillStyle = app.hairColor;
  ctx.beginPath();
  ctx.arc(cx, cy - 98, 34, Math.PI, Math.PI * 2);
  ctx.fill();

  canvas.toBlob((blob) => {
    if (blob) {
      triggerDownload(
        blob,
        `ucmetc-raffle-2026-round-${winner.round}-${winner.participantName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')}.png`
      );
    }
  }, 'image/png');
}
