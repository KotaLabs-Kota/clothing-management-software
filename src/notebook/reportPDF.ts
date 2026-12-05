import { money, reportTotal, type ReportRow } from './model';

// Only the four requested columns are passed to the PDF renderer. Customer-only
// activity isn't an order; unpriced orders must not look like free work.
export function reportTableRows(rows: ReportRow[]) {
  return rows
    .filter((r) => r.kind !== 'Customer')
    .map((r) => ({
      order: r.order_number || r.bill_number || '—',
      customer: r.customer,
      price: r.kind === 'Bill' ? money(r.total) : '—',
      date: r.order_date || r.activity_date,
    }))
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.order.localeCompare(b.order, undefined, { numeric: true }),
    );
}

export async function reportPDF(records: ReportRow[], start: string, end: string) {
  const rows = reportTableRows(records);
  if (rows.length > 2000) throw new Error('Choose a shorter date range (up to 2,000 records).');
  await Promise.all([
    document.fonts.load('22px Manrope'),
    document.fonts.load('bold 22px Manrope'),
    document.fonts.load('22px "Noto Sans Devanagari"', 'नमस्ते'),
  ]);
  await document.fonts.ready;
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const canvas = document.createElement('canvas');
  canvas.width = 1240;
  canvas.height = 1754;
  const ctx = canvas.getContext('2d')!;
  const columns = [60, 370, 800, 990, 1180];
  let y = 0;
  let page = 0;
  function text(
    value: string,
    x: number,
    top: number,
    bold = false,
    align: CanvasTextAlign = 'left',
    size = 22,
  ) {
    ctx.font = `${bold ? 'bold ' : ''}${size}px Manrope, "Noto Sans Devanagari", sans-serif`;
    ctx.textBaseline = 'top';
    ctx.textAlign = align;
    ctx.fillText(value, x, top);
  }
  function wrap(value: string, width: number) {
    ctx.font = '22px Manrope, "Noto Sans Devanagari", sans-serif';
    const lines: string[] = [];
    let line = '';
    for (const char of value) {
      if (char === '\n' || (line && ctx.measureText(line + char).width > width)) {
        lines.push(line);
        line = char === '\n' ? '' : char;
      } else line += char;
    }
    lines.push(line);
    return lines;
  }
  function grid(top: number, height: number) {
    ctx.strokeStyle = '#b8c3c0';
    ctx.lineWidth = 1;
    ctx.strokeRect(60, top, 1120, height);
    for (const x of columns.slice(1, -1)) {
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, top + height);
      ctx.stroke();
    }
  }
  function newPage() {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 1240, 1754);
    ctx.fillStyle = '#173c32';
    text('Vastra · Order report', 60, 55, true, 'left', 34);
    ctx.fillStyle = '#485c55';
    text(`${start} to ${end} · ${rows.length} records`, 60, 112);
    ctx.fillStyle = '#245442';
    ctx.fillRect(60, 170, 1120, 52);
    ctx.fillStyle = '#fff';
    ['Order ID', 'Customer name', 'Price', 'Date'].forEach((label, i) => {
      text(
        label,
        i === 2 ? columns[i + 1] - 14 : columns[i] + 14,
        184,
        true,
        i === 2 ? 'right' : 'left',
      );
    });
    grid(170, 52);
    y = 222;
  }
  function flush() {
    ctx.fillStyle = '#52645d';
    text(
      'Date: order date, or bill date for a bill without an order. Price: final bill total; — means not billed.',
      60,
      1624,
      false,
      'left',
      18,
    );
    text(
      'Bills without an order use their bill number in the Order ID column.',
      60,
      1652,
      false,
      'left',
      18,
    );
    text('Designed by KotaLabs', 60, 1700, false, 'left', 18);
    text(`Page ${page + 1}`, 1180, 1700, false, 'right', 18);
    if (page++) pdf.addPage();
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, 595.28, 841.89);
  }
  newPage();
  rows.forEach((row, index) => {
    const cells = [row.order, row.customer, row.price, row.date].map((value, i) =>
      wrap(value, columns[i + 1] - columns[i] - 28),
    );
    const height = Math.max(44, Math.max(...cells.map((cell) => cell.length)) * 28 + 16);
    if (y + height > 1585) {
      flush();
      newPage();
    }
    ctx.fillStyle = index % 2 ? '#f0f5f2' : '#fff';
    ctx.fillRect(60, y, 1120, height);
    grid(y, height);
    ctx.fillStyle = '#182b24';
    cells.forEach((lines, i) =>
      lines.forEach((line, j) => {
        text(
          line,
          i === 2 ? columns[i + 1] - 14 : columns[i] + 14,
          y + 8 + j * 28,
          false,
          i === 2 ? 'right' : 'left',
        );
      }),
    );
    y += height;
  });
  if (y + 52 > 1585) {
    flush();
    newPage();
  }
  ctx.fillStyle = '#dcebe1';
  ctx.fillRect(60, y, 1120, 52);
  grid(y, 52);
  ctx.fillStyle = '#173c32';
  text('Total', 74, y + 13, true);
  text(money(reportTotal(records)), columns[3] - 14, y + 13, true, 'right');
  y += 52;
  if (!rows.length) {
    ctx.fillStyle = '#182b24';
    text('No orders or bills for these dates.', 74, y + 16);
  }
  flush();
  return pdf.output('blob');
}
