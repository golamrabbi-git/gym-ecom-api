import PDFDocument from 'pdfkit';
import * as orders from '../models/order.store.js';
import * as settings from '../models/settings.store.js';
import AppError from '../utils/AppError.js';

// PDF documents for an order: the invoice (customer and staff) and the packing slip (staff only:
// what to pack and what the courier collects, no prices per line). Design: docs/REQUIREMENTS.md, "Invoices".
// Built-in PDF fonts only cover Latin text, so taka is written "Tk".

const PAGE = { size: 'A4', margin: 48 };
const W = 595.28 - PAGE.margin * 2; // content width
const INK = '#1f1f1f';
const MUTED = '#6b6b6b';
const LINE = '#d9d9d9';
const ACCENT = '#e8590c';

const money = (n) => `Tk ${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(n)}`;
const day = (d) =>
  new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' });
const localPhone = (p) => (p?.startsWith('+880') ? `0${p.slice(4)}` : (p ?? ''));

const STATUS = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  processing: 'Processing',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  returned: 'Returned',
};
const PAYMENT_METHOD = { cod: 'Cash on delivery' };
const PAYMENT = { unpaid: 'Unpaid', paid: 'Paid', refunded: 'Refunded' };

/** Renders into a Buffer (the documents are small). */
const render = (draw) =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({ ...PAGE, bufferPages: true, info: {} });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      draw(doc);
      doc.end();
    } catch (err) {
      reject(err);
    }
  });

/** Store details on the left, document title and facts on the right. Returns the y below it. */
const header = (doc, store, title, facts) => {
  const top = PAGE.margin;
  doc.fillColor(INK).font('Helvetica-Bold').fontSize(18).text(store.name, PAGE.margin, top, { width: W * 0.55 });
  doc.font('Helvetica').fontSize(9).fillColor(MUTED);
  for (const line of [store.address, store.phone, store.email].filter(Boolean)) doc.text(line, { width: W * 0.55 });
  const leftBottom = doc.y;

  const rx = PAGE.margin + W * 0.55;
  const rw = W * 0.45;
  doc.font('Helvetica-Bold').fontSize(18).fillColor(ACCENT).text(title, rx, top, { width: rw, align: 'right' });
  doc.moveDown(0.2);
  for (const [label, value] of facts) {
    const y = doc.y;
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(label, rx, y, { width: rw * 0.45 });
    doc.font('Helvetica-Bold').fillColor(INK).text(value, rx + rw * 0.45, y, { width: rw * 0.55, align: 'right' });
  }
  const bottom = Math.max(leftBottom, doc.y) + 14;
  doc.moveTo(PAGE.margin, bottom).lineTo(PAGE.margin + W, bottom).lineWidth(0.75).strokeColor(LINE).stroke();
  return bottom + 14;
};

/** Two labelled blocks side by side (Bill to / Deliver to). Returns the y below them. */
const blocks = (doc, y, columns) => {
  const colW = (W - 24) / columns.length;
  let bottom = y;
  columns.forEach(([label, lines], i) => {
    const x = PAGE.margin + i * (colW + 24);
    doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED).text(label.toUpperCase(), x, y, { width: colW, characterSpacing: 0.6 });
    doc.moveDown(0.3);
    lines.filter(Boolean).forEach((line, j) => {
      doc.font(j === 0 ? 'Helvetica-Bold' : 'Helvetica').fontSize(10).fillColor(INK).text(line, x, doc.y, { width: colW });
    });
    bottom = Math.max(bottom, doc.y);
  });
  return bottom + 18;
};

/**
 * A table that continues on new pages, repeating its header. `cols` are { label, width, align };
 * each row is an array of cells, a cell being a string or [main, sub] (sub in small grey).
 */
const table = (doc, y, cols, rows) => {
  const drawHead = (top) => {
    doc.rect(PAGE.margin, top, W, 20).fill('#f3f3f3');
    let x = PAGE.margin;
    doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED);
    for (const c of cols) {
      doc.text(c.label.toUpperCase(), x + 6, top + 6, { width: c.width - 12, align: c.align ?? 'left', characterSpacing: 0.4 });
      x += c.width;
    }
    return top + 26;
  };
  let top = drawHead(y);
  const bottomLimit = 842 - PAGE.margin - 40;
  for (const row of rows) {
    // Measure the row (the tallest cell) before drawing it.
    const height = Math.max(
      ...row.map((cell, i) => {
        const [main, sub] = Array.isArray(cell) ? cell : [cell];
        const w = cols[i].width - 12;
        doc.font('Helvetica').fontSize(10);
        let h = doc.heightOfString(main ?? '', { width: w });
        if (sub) {
          doc.fontSize(8);
          h += doc.heightOfString(sub, { width: w }) + 2;
        }
        return h;
      }),
    );
    if (top + height > bottomLimit) {
      doc.addPage();
      top = drawHead(PAGE.margin);
    }
    let x = PAGE.margin;
    row.forEach((cell, i) => {
      const [main, sub] = Array.isArray(cell) ? cell : [cell];
      const opts = { width: cols[i].width - 12, align: cols[i].align ?? 'left' };
      doc.font('Helvetica').fontSize(10).fillColor(INK).text(main ?? '', x + 6, top, opts);
      if (sub) doc.fontSize(8).fillColor(MUTED).text(sub, x + 6, doc.y + 2, opts);
      x += cols[i].width;
    });
    top += height + 10;
    doc.moveTo(PAGE.margin, top - 5).lineTo(PAGE.margin + W, top - 5).lineWidth(0.5).strokeColor(LINE).stroke();
  }
  return top + 6;
};

/** Label/value rows aligned right, under the table. The last one is the bold total. */
const totals = (doc, y, rows) => {
  const x = PAGE.margin + W * 0.5;
  const w = W * 0.5 - 6; // right edge lines up with the table's padded Amount column
  if (y + rows.length * 18 + 20 > 842 - PAGE.margin - 40) {
    doc.addPage();
    y = PAGE.margin;
  }
  rows.forEach(([label, value, strong], i) => {
    if (strong) {
      doc.moveTo(x, y).lineTo(x + w, y).lineWidth(0.75).strokeColor(INK).stroke();
      y += 6;
    }
    doc.font(strong ? 'Helvetica-Bold' : 'Helvetica').fontSize(strong ? 12 : 10).fillColor(strong ? INK : MUTED);
    doc.text(label, x, y, { width: w * 0.55 });
    doc.fillColor(INK).text(value, x + w * 0.55, y, { width: w * 0.45, align: 'right' });
    y += strong ? 22 : 18;
    if (i === rows.length - 1) y += 4;
  });
  return y;
};

/** A large faint word across the page for orders that won't be fulfilled. */
const stamp = (doc, word) => {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    doc.save();
    doc.rotate(-30, { origin: [297, 421] });
    doc.font('Helvetica-Bold').fontSize(90).fillColor('#c92a2a').opacity(0.12).text(word, 0, 380, { width: 595, align: 'center' });
    doc.restore();
  }
};

/** Footer on every page: a note and "Page n of m". */
const footer = (doc, note) => {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    const y = 842 - PAGE.margin - 14;
    doc.font('Helvetica').fontSize(8).fillColor(MUTED);
    doc.text(note, PAGE.margin, y, { width: W * 0.75, lineBreak: false });
    doc.text(`Page ${i - range.start + 1} of ${range.count}`, PAGE.margin + W * 0.75, y, { width: W * 0.25, align: 'right', lineBreak: false });
  }
};

const addressLines = (a) => [a.name, localPhone(a.phone), a.street, `${a.area}, ${a.district}`, `${a.division} Division`];

export const invoicePdf = (order, store) =>
  render((doc) => {
    doc.info.Title = `Invoice ${order.number}`;
    doc.info.Author = store.name;
    let y = header(doc, store, 'INVOICE', [
      ['Invoice no.', order.number],
      ['Order date', day(order.createdAt)],
      ['Status', STATUS[order.status]],
      ['Payment', `${PAYMENT_METHOD[order.paymentMethod] ?? order.paymentMethod} · ${PAYMENT[order.paymentStatus]}`],
    ]);
    y = blocks(doc, y, [
      ['Bill to', [order.customer.name, localPhone(order.customer.phone), order.customer.email]],
      ['Deliver to', addressLines(order.address)],
    ]);
    y = table(
      doc,
      y,
      [
        { label: '#', width: 26 },
        { label: 'Item', width: W - 26 - 40 - 90 - 90 },
        { label: 'Qty', width: 40, align: 'right' },
        { label: 'Unit price', width: 90, align: 'right' },
        { label: 'Amount', width: 90, align: 'right' },
      ],
      order.items.map((i, n) => [
        String(n + 1),
        [i.title, `${i.weight} · ${i.flavour} · SKU ${i.sku}`],
        String(i.quantity),
        money(i.unitPrice),
        money(i.lineTotal),
      ]),
    );
    const due = order.paymentStatus === 'unpaid' && !['cancelled', 'returned'].includes(order.status);
    y = totals(doc, y, [
      ['Subtotal', money(order.subtotal)],
      ['Delivery', order.deliveryCharge === 0 ? 'Free' : money(order.deliveryCharge)],
      ...(order.discount > 0 ? [[`Discount${order.coupon?.code ? ` (${order.coupon.code})` : ''}`, `- ${money(order.discount)}`]] : []),
      [due ? 'Total to pay on delivery' : 'Total', money(order.total), true],
    ]);
    if (order.paymentStatus === 'paid') {
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#2b8a3e').text('PAID', PAGE.margin + W * 0.5, y, { width: W * 0.5 - 6, align: 'right' });
      y = doc.y + 8;
    }
    if (store.invoiceNote) {
      doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(store.invoiceNote, PAGE.margin, y + 8, { width: W });
    }
    if (order.status === 'cancelled') stamp(doc, 'CANCELLED');
    if (order.status === 'returned') stamp(doc, 'RETURNED');
    footer(doc, `Thank you for shopping with ${store.name}.`);
  });

export const packingSlipPdf = (order, store) =>
  render((doc) => {
    doc.info.Title = `Packing slip ${order.number}`;
    doc.info.Author = store.name;
    const itemCount = order.items.reduce((n, i) => n + i.quantity, 0);
    const collect = order.paymentStatus === 'unpaid' ? money(order.total) : 'Nothing (paid)';
    let y = header(doc, store, 'PACKING SLIP', [
      ['Order no.', order.number],
      ['Order date', day(order.createdAt)],
      ['Items', String(itemCount)],
      ...(order.trackingNumber ? [['Tracking', order.trackingNumber]] : []),
    ]);
    y = blocks(doc, y, [
      ['Deliver to', [...addressLines(order.address), order.address.note && `Note: ${order.address.note}`]],
      ['Courier collects', [collect, PAYMENT_METHOD[order.paymentMethod] ?? order.paymentMethod]],
    ]);
    y = table(
      doc,
      y,
      [
        { label: 'Packed', width: 50 },
        { label: 'Item', width: W - 50 - 130 - 50 },
        { label: 'SKU', width: 130 },
        { label: 'Qty', width: 50, align: 'right' },
      ],
      order.items.map((i) => ['[   ]', [i.title, `${i.weight} · ${i.flavour}`], i.sku, String(i.quantity)]),
    );
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('Packed by: ____________________      Checked by: ____________________', PAGE.margin, y + 16, { width: W });
    if (order.status === 'cancelled') stamp(doc, 'CANCELLED');
    footer(doc, `${order.number} · ${itemCount} ${itemCount === 1 ? 'item' : 'items'}`);
  });

const notFound = () => new AppError(404, 'Order not found');

/** The customer's own invoice. */
export const customerInvoice = async (userId, number) => {
  const order = await orders.findByNumber(number, { userId });
  if (!order) throw notFound();
  return invoicePdf(order, (await settings.get()).profile);
};

/** Staff: the invoice or the packing slip of any order. */
export const staffDocument = async (number, kind) => {
  const order = await orders.findByNumber(number);
  if (!order) throw notFound();
  const store = (await settings.get()).profile;
  return kind === 'packing-slip' ? packingSlipPdf(order, store) : invoicePdf(order, store);
};
