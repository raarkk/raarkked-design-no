import type {
  AccountBackupPayloadDTO,
  AdminStatsDTO,
  SurveyWithGuestDTO,
} from '../types/wedding';

interface RsvpPdfReportInput {
  partnerNames: string;
  eventDate: string;
  venueName: string;
  stats: AdminStatsDTO;
  responses: SurveyWithGuestDTO[];
}

function toAsciiSafe(input: string | number | null | undefined): string {
  if (input === null || input === undefined) return '';
  return String(input)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[—–]/g, '-')
    .replace(/·/g, '|')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapePdfString(text: string): string {
  return toAsciiSafe(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = toAsciiSafe(text);
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (word.length > maxChars) {
      if (current) {
        lines.push(current);
        current = '';
      }
      for (let i = 0; i < word.length; i += maxChars) {
        lines.push(word.slice(i, i + maxChars));
      }
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

interface TextOp {
  x: number;
  y: number;
  size: number;
  font: 'F1' | 'F2';
  rgb: [number, number, number];
  text: string;
}

interface RuleOp {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  rgb: [number, number, number];
}

interface PageBuilder {
  texts: TextOp[];
  rules: RuleOp[];
}

function buildPdfBytes(pages: PageBuilder[]): Uint8Array {
  const pageWidth = 612;
  const pageHeight = 792;
  const objects: string[] = [];

  // 1: Catalog, 2: Pages, 3: Helvetica Regular, 4: Helvetica Bold
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  const pageObjNums: number[] = [];
  const firstPageObjNum = 5;

  for (let i = 0; i < pages.length; i++) {
    pageObjNums.push(firstPageObjNum + i * 2);
  }

  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`
  );
  objects.push(
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n'
  );
  objects.push(
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n'
  );

  for (let i = 0; i < pages.length; i++) {
    const pageObjNum = firstPageObjNum + i * 2;
    const contentObjNum = pageObjNum + 1;
    const page = pages[i];

    const cmds: string[] = [];
    for (const r of page.rules) {
      cmds.push(
        `${r.width.toFixed(2)} w ${r.rgb[0].toFixed(3)} ${r.rgb[1].toFixed(3)} ${r.rgb[2].toFixed(3)} RG ${r.x1.toFixed(1)} ${r.y1.toFixed(1)} m ${r.x2.toFixed(1)} ${r.y2.toFixed(1)} l S`
      );
    }
    for (const t of page.texts) {
      cmds.push(
        `BT /${t.font} ${t.size} Tf ${t.rgb[0].toFixed(3)} ${t.rgb[1].toFixed(3)} ${t.rgb[2].toFixed(3)} rg 1 0 0 1 ${t.x.toFixed(1)} ${t.y.toFixed(1)} Tm (${escapePdfString(t.text)}) Tj ET`
      );
    }

    const streamStr = cmds.join('\n');
    objects.push(
      `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentObjNum} 0 obj\n<< /Length ${streamStr.length} >>\nstream\n${streamStr}\nendstream\nendobj\n`
    );
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) {
    bytes[i] = pdf.charCodeAt(i) & 0xff;
  }
  return bytes;
}

export function downloadRsvpPdfReport({
  partnerNames,
  eventDate,
  venueName,
  stats,
  responses,
}: RsvpPdfReportInput): void {
  const marginX = 46;
  const pageTop = 746;
  const pageBottom = 56;
  const pages: PageBuilder[] = [];

  const createPage = (): PageBuilder => {
    const p: PageBuilder = { texts: [], rules: [] };
    pages.push(p);
    return p;
  };

  let page = createPage();
  let y = pageTop;

  const burgundy: [number, number, number] = [0.42, 0.059, 0.102];
  const darkInk: [number, number, number] = [0.165, 0.031, 0.047];
  const mutedInk: [number, number, number] = [0.42, 0.22, 0.25];
  const goldRule: [number, number, number] = [0.769, 0.573, 0.263];
  const lightRule: [number, number, number] = [0.89, 0.82, 0.80];
  const greenInk: [number, number, number] = [0.184, 0.435, 0.306];
  const redInk: [number, number, number] = [0.6, 0.106, 0.106];

  const drawHeaderOnFirstPage = () => {
    page.texts.push({
      x: marginX,
      y,
      size: 18,
      font: 'F2',
      rgb: burgundy,
      text: `${toAsciiSafe(partnerNames)} - Wedding RSVP Responses`,
    });
    y -= 18;
    page.texts.push({
      x: marginX,
      y,
      size: 9.5,
      font: 'F1',
      rgb: mutedInk,
      text: `${toAsciiSafe(eventDate)} | ${toAsciiSafe(venueName)} | Exported ${new Date().toLocaleString()}`,
    });
    y -= 14;
    page.rules.push({ x1: marginX, y1: y, x2: 566, y2: y, width: 1.1, rgb: goldRule });
    y -= 16;
    page.texts.push({
      x: marginX,
      y,
      size: 9.5,
      font: 'F2',
      rgb: darkInk,
      text: `Summary: Invited ${stats.totalInvited}   |   Attending ${stats.confirmedAttending}   |   Declined ${stats.declined}   |   Total Responses ${responses.length}`,
    });
    y -= 12;
    page.rules.push({ x1: marginX, y1: y, x2: 566, y2: y, width: 0.6, rgb: lightRule });
    y -= 18;
  };

  drawHeaderOnFirstPage();

  const ensureSpace = (neededHeight: number) => {
    if (y - neededHeight < pageBottom) {
      page = createPage();
      y = pageTop;
      page.texts.push({
        x: marginX,
        y,
        size: 10,
        font: 'F2',
        rgb: burgundy,
        text: `${toAsciiSafe(partnerNames)} - RSVP Responses (Continued)`,
      });
      y -= 10;
      page.rules.push({ x1: marginX, y1: y, x2: 566, y2: y, width: 0.8, rgb: goldRule });
      y -= 18;
    }
  };

  if (responses.length === 0) {
    page.texts.push({
      x: marginX,
      y,
      size: 10,
      font: 'F1',
      rgb: mutedInk,
      text: 'No RSVP responses have been recorded yet.',
    });
  } else {
    responses.forEach((resp, idx) => {
      const detailParts: string[] = [];
      if (resp.attending) {
        if (resp.partySize != null) detailParts.push(`Seats: ${resp.partySize}`);
        detailParts.push(`Joining: ${resp.attendanceScope || 'Ceremony & Reception'}`);
        if (resp.dietaryNotes) detailParts.push(`Meal: ${resp.dietaryNotes}`);
        if (resp.songRequest) detailParts.push(`Song: ${resp.songRequest}`);
      } else if (resp.absenceReason) {
        detailParts.push(`Reason: ${resp.absenceReason}`);
      }
      if (resp.coupleMessage) {
        detailParts.push(`Message: "${resp.coupleMessage}"`);
      }

      const detailLines = wrapText(detailParts.join(' | '), 90);
      const blockHeight = 28 + detailLines.length * 13 + 10;
      ensureSpace(blockHeight);

      const submittedStr = new Date(resp.submittedAt).toLocaleString([], {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      page.texts.push({
        x: marginX,
        y,
        size: 10.5,
        font: 'F2',
        rgb: darkInk,
        text: `${idx + 1}. ${toAsciiSafe(resp.guestName)}`,
      });

      page.texts.push({
        x: 340,
        y,
        size: 9.5,
        font: 'F2',
        rgb: resp.attending ? greenInk : redInk,
        text: resp.attending ? 'ATTENDING' : 'DECLINED',
      });

      page.texts.push({
        x: 445,
        y,
        size: 8.5,
        font: 'F1',
        rgb: mutedInk,
        text: submittedStr,
      });

      y -= 14;
      for (const line of detailLines) {
        page.texts.push({
          x: marginX + 12,
          y,
          size: 8.8,
          font: 'F1',
          rgb: mutedInk,
          text: line,
        });
        y -= 12.5;
      }

      y -= 4;
      page.rules.push({ x1: marginX, y1: y, x2: 566, y2: y, width: 0.4, rgb: lightRule });
      y -= 13;
    });
  }

  pages.forEach((p, idx) => {
    p.rules.push({ x1: marginX, y1: 40, x2: 566, y2: 40, width: 0.5, rgb: lightRule });
    p.texts.push({
      x: marginX,
      y: 26,
      size: 8,
      font: 'F1',
      rgb: mutedInk,
      text: `${toAsciiSafe(partnerNames)} Wedding Portal | RSVP Export`,
    });
    p.texts.push({
      x: 506,
      y: 26,
      size: 8,
      font: 'F1',
      rgb: mutedInk,
      text: `Page ${idx + 1} of ${pages.length}`,
    });
  });

  const pdfBytes = buildPdfBytes(pages);
  const blob = new Blob([pdfBytes.slice()], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `wedding-rsvp-responses-${new Date().toISOString().slice(0, 10)}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadUserBackupPdf(
  backup: AccountBackupPayloadDTO,
  partnerNames: string,
  portalOrigin: string
): void {
  const marginX = 52;
  const page: PageBuilder = { texts: [], rules: [] };
  let y = 736;

  const burgundy: [number, number, number] = [0.42, 0.059, 0.102];
  const darkInk: [number, number, number] = [0.165, 0.031, 0.047];
  const mutedInk: [number, number, number] = [0.42, 0.22, 0.25];
  const goldRule: [number, number, number] = [0.769, 0.573, 0.263];
  const lightRule: [number, number, number] = [0.89, 0.82, 0.80];

  const writeRow = (label: string, value: string, highlight = false) => {
    page.texts.push({
      x: marginX,
      y,
      size: 10,
      font: 'F2',
      rgb: mutedInk,
      text: label,
    });
    page.texts.push({
      x: marginX + 165,
      y,
      size: highlight ? 14 : 10.5,
      font: highlight ? 'F2' : 'F1',
      rgb: highlight ? burgundy : darkInk,
      text: toAsciiSafe(value),
    });
    y -= highlight ? 24 : 18;
  };

  page.texts.push({
    x: marginX,
    y,
    size: 19,
    font: 'F2',
    rgb: burgundy,
    text: `${toAsciiSafe(partnerNames)} - Account Backup`,
  });
  y -= 18;
  page.texts.push({
    x: marginX,
    y,
    size: 9.5,
    font: 'F1',
    rgb: mutedInk,
    text: `Generated ${new Date(backup.backedUpAt).toLocaleString()} | Keep this PDF in a safe place`,
  });
  y -= 14;
  page.rules.push({ x1: marginX, y1: y, x2: 560, y2: y, width: 1.2, rgb: goldRule });
  y -= 26;

  page.texts.push({
    x: marginX,
    y,
    size: 11,
    font: 'F2',
    rgb: burgundy,
    text: 'SIMPLE ACCOUNT RECOVERY CODE',
  });
  y -= 22;
  writeRow('Recovery Code:', backup.backupCode, true);
  page.texts.push({
    x: marginX,
    y,
    size: 9,
    font: 'F1',
    rgb: mutedInk,
    text: 'Use this code on the login screen under "Recover Deleted Account" to restore your account & settings.',
  });
  y -= 16;
  page.rules.push({ x1: marginX, y1: y, x2: 560, y2: y, width: 0.7, rgb: lightRule });
  y -= 24;

  page.texts.push({
    x: marginX,
    y,
    size: 11,
    font: 'F2',
    rgb: burgundy,
    text: 'ACCOUNT DETAILS',
  });
  y -= 20;
  writeRow('Full Name:', backup.fullName);
  writeRow('Role:', backup.role.toUpperCase());
  writeRow('6-Digit Unique ID:', backup.inviteCode || 'Not assigned');
  writeRow(
    'Direct Invite URL:',
    backup.inviteCode ? `${portalOrigin}/${backup.inviteCode}` : portalOrigin
  );
  writeRow('RSVP Status:', backup.surveySubmitted ? 'Submitted' : 'Pending');
  writeRow('Profile Picture:', backup.hasProfilePicture ? 'Saved on account' : 'None');
  y -= 8;
  page.rules.push({ x1: marginX, y1: y, x2: 560, y2: y, width: 0.7, rgb: lightRule });
  y -= 24;

  page.texts.push({
    x: marginX,
    y,
    size: 11,
    font: 'F2',
    rgb: burgundy,
    text: 'SAVED USER SETTINGS',
  });
  y -= 20;
  writeRow('Theme Mode:', backup.settings.isDark ? 'Dark Mode' : 'Light Mode');
  writeRow('Design Preset:', backup.settings.designPreset.toUpperCase());
  writeRow('Preload Pages:', backup.settings.preloadEnabled ? 'Enabled' : 'Disabled');
  writeRow('Language:', 'English (EN)');
  y -= 12;
  page.rules.push({ x1: marginX, y1: y, x2: 560, y2: y, width: 0.7, rgb: lightRule });
  y -= 22;

  const instructions = wrapText(
    'How to recover: If your account is accidentally deleted or scheduled for deletion, open the wedding portal login screen, tap "Recover Deleted Account", and enter the 6-character Recovery Code shown above. Your guest profile, RSVP, and saved settings will be restored automatically.',
    84
  );
  for (const line of instructions) {
    page.texts.push({
      x: marginX,
      y,
      size: 9.2,
      font: 'F1',
      rgb: darkInk,
      text: line,
    });
    y -= 14;
  }

  page.rules.push({ x1: marginX, y1: 42, x2: 560, y2: 42, width: 0.5, rgb: lightRule });
  page.texts.push({
    x: marginX,
    y: 28,
    size: 8,
    font: 'F1',
    rgb: mutedInk,
    text: `${toAsciiSafe(partnerNames)} Wedding Portal | Personal Account Backup`,
  });

  const pdfBytes = buildPdfBytes([page]);
  const blob = new Blob([pdfBytes.slice()], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `wedding-account-backup-${backup.backupCode}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
