import * as reports from '../services/report.service.js';
import * as stock from '../services/stock.service.js';

// Staff reports (req.admin set by authenticateAdmin).

export const sales = async (_req, res) => res.json(await reports.sales());

export const stockLevels = async (_req, res) => res.json(await reports.stockLevels());

export const stockMovements = async (req, res) => res.json(await stock.listMovements(req.validatedQuery));
