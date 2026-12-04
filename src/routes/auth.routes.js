import { Router } from 'express';
import * as auth from '../controllers/auth.controller.js';
import { authenticate } from '../middlewares/auth.js';
import { authLimiter, uploadLimiter } from '../middlewares/rateLimit.js';
import { IMAGE_TYPES, uploadSingle } from '../middlewares/upload.js';
import { validate } from '../middlewares/validate.js';
import {
  checkPhoneSchema,
  loginSchema,
  optionalRefreshTokenSchema,
  registerSchema,
  updateProfileSchema,
} from '../validators/auth.validator.js';

const router = Router();

router.post('/register', authLimiter, validate({ body: registerSchema }), auth.register);
// Checkout by phone: { exists } decides between login and register.
router.post('/check-phone', authLimiter, validate({ body: checkPhoneSchema }), auth.checkPhone);
router.post('/login', authLimiter, validate({ body: loginSchema }), auth.login);
// The refresh token comes in the body, or from the user_rt cookie in cookie mode.
router.post('/refresh', authLimiter, validate({ body: optionalRefreshTokenSchema }), auth.refresh);
router.post('/logout', validate({ body: optionalRefreshTokenSchema }), auth.logout);
router.get('/me', authenticate, auth.me);
router.patch('/me', authenticate, validate({ body: updateProfileSchema }), auth.updateMe);
// multipart/form-data, field "avatar": JPG, PNG or WebP up to 2 MB
router.put('/me/avatar', authenticate, uploadLimiter, uploadSingle('avatar', { maxMB: 2, types: IMAGE_TYPES }), auth.uploadAvatar);
router.delete('/me/avatar', authenticate, auth.deleteAvatar);

export default router;
