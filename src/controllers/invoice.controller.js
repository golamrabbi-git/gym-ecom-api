import * as invoices from '../services/invoice.service.js';

// PDFs for an order. `?download=1` saves the file; otherwise the browser shows it.
const send = (req, res, pdf, name) => {
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Length': pdf.length,
    'Content-Disposition': `${req.query.download ? 'attachment' : 'inline'}; filename="${name}.pdf"`,
    'Cache-Control': 'private, no-store',
  });
  res.end(pdf);
};

// Customer (req.user): the invoice of their own order.
export const mine = async (req, res) =>
  send(req, res, await invoices.customerInvoice(req.user.id, req.params.number), `invoice-${req.params.number}`);

// Staff (req.admin): the invoice or packing slip of any order.
export const staffInvoice = async (req, res) =>
  send(req, res, await invoices.staffDocument(req.params.number, 'invoice'), `invoice-${req.params.number}`);

export const packingSlip = async (req, res) =>
  send(req, res, await invoices.staffDocument(req.params.number, 'packing-slip'), `packing-slip-${req.params.number}`);
