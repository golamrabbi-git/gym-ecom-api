import * as authService from '../services/auth.service.js';
import AppError from '../utils/AppError.js';
import { userCookie, wantsCookie } from '../utils/authCookie.js';

// Bodies are already validated by the validate() middleware on each route.
// Token pairs go out through userCookie.sendTokens: refresh token in an httpOnly cookie when the
// client sends `X-Auth-Mode: cookie` (the storefront), otherwise in the JSON body (Postman, apps).
// Express 5 forwards rejected promises to the error handler, so no try/catch is needed here.

export const register = async (req, res) => userCookie.sendTokens(req, res, await authService.register(req.body), 201);

export const checkPhone = async (req, res) => {
  res.json({ exists: await authService.isPhoneRegistered(req.body.phone) });
};

export const login = async (req, res) => userCookie.sendTokens(req, res, await authService.login(req.body));

export const refresh = async (req, res) => {
  const refreshToken = userCookie.refreshTokenFrom(req);
  if (!refreshToken) throw new AppError(401, 'Refresh token missing');
  try {
    userCookie.sendTokens(req, res, await authService.refresh(refreshToken));
  } catch (err) {
    if (wantsCookie(req)) userCookie.clearRefreshCookie(res); // don't keep a dead cookie around
    throw err;
  }
};

export const logout = async (req, res) => {
  const refreshToken = userCookie.refreshTokenFrom(req);
  if (refreshToken) await authService.logout(refreshToken);
  if (wantsCookie(req)) userCookie.clearRefreshCookie(res);
  res.status(204).end();
};

export const me = async (req, res) => {
  res.json({ user: await authService.getUserById(req.user.id) });
};

export const updateMe = async (req, res) => {
  res.json({ user: await authService.updateProfile(req.user.id, req.body) });
};

export const uploadAvatar = async (req, res) => {
  res.json({ user: await authService.setAvatar(req.user.id, req.file) });
};

export const deleteAvatar = async (req, res) => {
  res.json({ user: await authService.removeAvatar(req.user.id) });
};
