import jwt from 'jsonwebtoken';
import config from '../config/index.js';

// Cookie transport for refresh tokens, used by the admin panel and the storefront.
//
// A client opts in with the header `X-Auth-Mode: cookie`. Then the refresh token is set as an
// httpOnly cookie (unreadable by page scripts) and left out of the JSON body. Without the
// header, tokens stay in the JSON body as before (Postman, scripts, mobile apps).
//
// The cookie is only read when that header is present. A custom header can't be sent
// cross-site without passing CORS, so other websites can't use the cookie (CSRF protection).

export const wantsCookie = (req) => req.get('x-auth-mode') === 'cookie';

/** One cookie: its name, and the path it is limited to (only that path's endpoints receive it). */
const createTransport = ({ name, sameSite, secure }, path) => {
  const baseOptions = { httpOnly: true, secure, sameSite, path };
  return {
    /** Sends a token pair: refresh token as a cookie (cookie mode) or in the body. */
    sendTokens(req, res, { refreshToken, ...rest }, status = 200) {
      if (!wantsCookie(req)) return res.status(status).json({ ...rest, refreshToken });
      const { exp } = jwt.decode(refreshToken);
      res.cookie(name, refreshToken, { ...baseOptions, maxAge: exp * 1000 - Date.now() });
      return res.status(status).json(rest);
    },
    /** The refresh token from the body, or from the cookie in cookie mode. */
    refreshTokenFrom: (req) => req.body?.refreshToken || (wantsCookie(req) ? req.cookies?.[name] : undefined),
    clearRefreshCookie: (res) => res.clearCookie(name, baseOptions),
  };
};

// Admin panel: cookie `admin_rt`, sent only to /api/admin/auth.
export const { sendTokens, refreshTokenFrom, clearRefreshCookie } = createTransport(config.adminCookie, '/api/admin/auth');

// Storefront: cookie `user_rt`, sent only to /api/auth.
export const userCookie = createTransport(config.userCookie, '/api/auth');
