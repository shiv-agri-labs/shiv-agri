const express = require('express');
const router = express.Router();
const { googleLogin, googleLoginWithCode, refreshAccessToken, logout, getCurrentUser, getAuthConfig, updateCurrentUserProfile, requestProfilePhoneOtp, verifyProfilePhoneOtp, setProfilePhone, setProfileEmail } = require('../controllers/authController');
const { requestOtp, verifyOtp } = require('../controllers/otpAuthController');
const { authenticate } = require('../middleware/auth');
const { requireOtpEnabled } = require('../middleware/featureFlags');
const { simpleRateLimit } = require('../middleware/simpleRateLimit');

/**
 * Suppress all HTTP caching on user-state endpoints. Without this, browsers
 * and intermediate proxies can serve a 304 Not Modified after the user
 * mutates their profile (email/phone change, role swap, etc.) — leaving the
 * SPA showing stale data until a hard reload.
 *
 * `private` keeps the data out of shared caches; `no-store` prevents disk
 * caching; `no-cache` forces revalidation when the client does cache; and
 * dropping ETag prevents Express from generating one that would trigger 304.
 */
const noCacheUserState = (req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private, max-age=0');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  // Prevent Express from sending an ETag that the browser could revalidate
  // (which is what produces the 304).
  res.removeHeader && res.removeHeader('ETag');
  next();
};

// Public routes
router.get('/config', getAuthConfig);
router.post('/google', googleLogin);
router.post('/google-code', googleLoginWithCode);
router.post('/refresh', refreshAccessToken);

// Pickup booking lets unregistered numbers ask for a code, so those requests are also limited
// per IP address. Ordinary login keeps its existing per-number limits only.
const pickupOtpLimit = simpleRateLimit({ windowMs: 60 * 60 * 1000, max: 20, name: 'pickup-otp' });
const limitPickupOtp = (req, res, next) =>
  (req.body?.purpose === 'sample_pickup' ? pickupOtpLimit(req, res, next) : next());

// Phone OTP login — disabled when OTP_LOGIN_ENABLED=false
router.post('/otp/request', requireOtpEnabled, limitPickupOtp, requestOtp);
router.post('/otp/verify', requireOtpEnabled, verifyOtp);

// Protected routes
router.post('/logout', authenticate, logout);
router.get('/me', authenticate, noCacheUserState, getCurrentUser);

// Admin-only direct phone change (normal users cannot edit a set number)
router.patch('/profile', authenticate, updateCurrentUserProfile);

// Self-service phone attach via OTP (only when no number exists yet) — disabled in Google-only mode
router.post('/profile/phone/request-otp', authenticate, requireOtpEnabled, requestProfilePhoneOtp);
router.post('/profile/phone/verify-otp', authenticate, requireOtpEnabled, verifyProfilePhoneOtp);

// Self-service MANUAL phone attach (no OTP) — used only when OTP login is disabled
router.post('/profile/phone', authenticate, setProfilePhone);

// Self-service email attach (only when no email exists yet)
router.post('/profile/email', authenticate, setProfileEmail);

module.exports = router;
