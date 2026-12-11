import * as settings from '../models/settings.store.js';

// Store settings for staff (req.admin set by authenticateAdmin). Bodies validated by validate().

export const get = async (_req, res) => res.json({ settings: await settings.get() });

export const updateDelivery = async (req, res) => {
  res.json({ settings: await settings.updateDelivery(req.body, { id: req.admin.id, name: req.admin.name }) });
};

export const updateProfile = async (req, res) => {
  res.json({ settings: await settings.updateProfile(req.body, { id: req.admin.id, name: req.admin.name }) });
};
