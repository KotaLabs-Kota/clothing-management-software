import { money, type Bill, type Person } from './model';

// The shop's supplied invoice design. Coordinates use a high-resolution A4 canvas;
// drawing text on canvas keeps rupees and Hindi descriptions intact in the PDF.
export async function billPDF(bill: Bill, person: Person) {
  await Promise.all([
    document.fonts.load('24px Manrope'),
    document.fonts.load('bold 24px Manrope'),
    document.fonts.load('24px "Noto Sans Devanagari"', 'नमस्ते'),
  ]);
  await document.fonts.ready;
  const logo = new Image();
  logo.src = '/vastra-invoice-logo.png';
  await logo.decode();
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const canvas = document.createElement('canvas');
  canvas.width = 1240;
  canvas.height = 1754;
  const ctx = canvas.getContext('2d')!;
  const olive = '#50523f';
  let page = 0;
  let y = 0;
  function text(
    value: string,
    x: number,
    top: number,
    size = 24,
    bold = false,
    align: CanvasTextAlign = 'left',
    color = '#111',
  ) {
    ctx.font = `${bold ? 'bold ' : ''}${size}px Manrope, "Noto Sans Devanagari", sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'top';
    ctx.fillStyle = color;
    ctx.fillText(value, x, top);
  }
  function rule(top: number, left = 60, right = 1180, width = 3) {
    ctx.strokeStyle = olive;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(left, top);
    ctx.lineTo(right, top);
    ctx.stroke();
  }
  function wrap(value: string, width: number, size: number, bold = false) {
    ctx.font = `${bold ? 'bold ' : ''}${size}px Manrope, "Noto Sans Devanagari", sans-serif`;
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
  function footer() {
    rule(1510, 60, 415, 5);
    text('81188-25141', 75, 1560, 21);
    [
      '1-d-1, Sheela Choudhary Rd, New Rajeev',
      'Gandhi Nagar, SFS Colony, Talwandi, Kota,',
      'Rajasthan 324005',
    ].forEach((line, i) => text(line, 75, 1595 + i * 30, 20));
    text('Designed by KotaLabs', 1180, 1700, 16, false, 'right', olive);
    text(`${page + 1}`, 60, 1700, 16, false, 'left', olive);
  }
  function flush() {
    footer();
    if (page++) pdf.addPage();
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.96), 'JPEG', 0, 0, 595.28, 841.89);
  }
  function tableHeader(top: number) {
    rule(top, 60, 1180, 4);
    text('Description', 75, top + 33, 24, true, 'left', olive);
    text('Quantity', 570, top + 33, 24, true, 'center', olive);
    text('Unit Price', 800, top + 33, 24, true, 'center', olive);
    text('Amount', 1100, top + 33, 24, true, 'right', olive);
    rule(top + 100);
    y = top + 100;
  }
  function newPage(continued = false) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 1240, 1754);
    ctx.fillStyle = olive;
    ctx.fillRect(0, 44, 1240, 80);
    ctx.drawImage(logo, 55, 230, 178, 160);
    ctx.font = 'bold 64px Georgia, serif';
    ctx.fillStyle = '#12304a';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('INVOICE', 735, 232);
    text('Invoice Number:', 740, 333, 23, true);
    text(bill.bill_number, 740, 365, 22);
    text('Invoice Date:', 740, 403, 23, true);
    const date = new Date(`${bill.bill_date}T12:00:00`);
    text(
      Number.isNaN(date.getTime())
        ? bill.bill_date
        : date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
      740,
      435,
      23,
    );
    text('Invoice To :', 60, 480, 24, true);
    const names = wrap(person.name, 590, 36, true);
    names.forEach((line, i) => text(line, 60, 522 + i * 43, 36, true));
    const phoneY = 530 + names.length * 43;
    text(person.phone, 60, phoneY, 26);
    wrap(`Customer Id : ${person.customer_code}`, 470, 24).forEach((line, i) =>
      text(line, 700, 535 + i * 31, 24),
    );
    if (continued) text('Continued', 1180, phoneY + 42, 20, false, 'right', olive);
    tableHeader(Math.max(680, phoneY + 95));
  }
  newPage();
  const rowMin = bill.bill_items.length > 6 ? 42 : 86;
  for (const item of bill.bill_items) {
    const lines = wrap(item.description, 420, 23);
    const height = Math.max(rowMin, lines.length * 29 + (bill.bill_items.length > 6 ? 12 : 24));
    if (y + height > 1460) {
      flush();
      newPage(true);
    }
    const rowTop = y + (height - lines.length * 29) / 2;
    lines.forEach((line, i) => text(line, 75, rowTop + i * 29, 23));
    text('1', 570, rowTop, 23, false, 'center');
    text(money(item.amount), 865, rowTop, 22, false, 'right');
    text(money(item.amount), 1100, rowTop, 22, false, 'right');
    y += height;
    rule(y);
  }
  // Old bills and long descriptions can flow onto further pages without losing data.
  if (y + 260 > 1460) {
    flush();
    newPage(true);
  }
  y += 30;
  const summary = [
    ['Subtotal', bill.subtotal, true],
    ['Discount', bill.discount, false],
    ['Total', bill.total_amount, true],
    ['Advance paid', bill.advance_amount, false],
    ['Balance due', bill.balance_amount, true],
  ] as const;
  for (const [label, amount, bold] of summary) {
    if (label === 'Total') rule(y - 8, 675, 1165, 4);
    text(label, 740, y + 6, 24, bold);
    text(money(amount), 1100, y + 6, 24, bold, 'right');
    y += 46;
  }
  flush();
  return pdf.output('blob');
}
