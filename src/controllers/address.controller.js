import * as addressService from '../services/address.service.js';

// The customer's address book (req.user set by authenticate). Bodies validated by validate().

export const list = async (req, res) => res.json({ addresses: await addressService.list(req.user.id) });

export const create = async (req, res) => res.status(201).json({ address: await addressService.create(req.user.id, req.body) });

export const update = async (req, res) => res.json({ address: await addressService.update(req.user.id, req.params.id, req.body) });

export const makeDefault = async (req, res) => res.json({ addresses: await addressService.makeDefault(req.user.id, req.params.id) });

export const remove = async (req, res) => res.json({ addresses: await addressService.remove(req.user.id, req.params.id) });
