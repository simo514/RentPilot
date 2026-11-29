import express from 'express';
import rateLimit from 'express-rate-limit';
import AppError from '../utils/AppError.js';
import { catchAsync } from '../middleware/errorHandler.js';
import { requireAuth } from '../middleware/auth.js';
import User from '../models/User.js';
import * as authService from '../services/auth.service.js';

const router = express.Router();

// Brute-force protection: 10 failed logins per 15 minutes per IP
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many login attempts. Please try again in 15 minutes.' },
});

/**
 * @swagger
 * /api/auth/login:
 *   post:
 *     summary: Log in and receive an access token + refresh token
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [username, password]
 *             properties:
 *               username: { type: string }
 *               password: { type: string }
 *     responses:
 *       200:
 *         description: "{ success, accessToken, refreshToken, user }"
 *       401:
 *         description: Invalid credentials
 */
router.post('/login', loginLimiter, catchAsync(async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    throw new AppError('Please provide username and password', 400);
  }

  const session = await authService.login(username, password, req.get('user-agent'));
  res.status(200).json({ success: true, ...session });
}));

/**
 * @swagger
 * /api/auth/refresh:
 *   post:
 *     summary: Exchange a refresh token for a new access token (the refresh token is rotated)
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [refreshToken]
 *             properties:
 *               refreshToken: { type: string }
 *     responses:
 *       200:
 *         description: "{ success, accessToken, refreshToken, user }"
 *       401:
 *         description: Refresh token invalid or expired
 */
router.post('/refresh', catchAsync(async (req, res) => {
  const session = await authService.refresh(req.body?.refreshToken, req.get('user-agent'));
  res.status(200).json({ success: true, ...session });
}));

/**
 * @swagger
 * /api/auth/logout:
 *   post:
 *     summary: Revoke a refresh token (sign out this device)
 *     tags: [Auth]
 *     responses:
 *       200:
 *         description: Logout successful
 */
router.post('/logout', catchAsync(async (req, res) => {
  await authService.logout(req.body?.refreshToken);
  res.status(200).json({ success: true, message: 'Logout successful' });
}));

/**
 * @swagger
 * /api/auth/me:
 *   get:
 *     summary: Get the current user
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Current user
 *       401:
 *         description: Not authenticated
 */
router.get('/me', requireAuth, catchAsync(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user || !user.isActive) {
    throw new AppError('Authentication required. Please log in.', 401);
  }
  res.status(200).json({ success: true, isAuthenticated: true, user: user.toPublic() });
}));

/**
 * @swagger
 * /api/auth/change-password:
 *   post:
 *     summary: Change the current user's password (signs out all other devices)
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [currentPassword, newPassword]
 *             properties:
 *               currentPassword: { type: string }
 *               newPassword: { type: string, minLength: 8 }
 *     responses:
 *       200:
 *         description: "{ success, accessToken, refreshToken, user } — a fresh session for this device"
 */
router.post('/change-password', requireAuth, catchAsync(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword) {
    throw new AppError('Please provide currentPassword and newPassword', 400);
  }
  const user = await authService.changePassword(req.user.id, currentPassword, newPassword);
  const session = await authService.createSessionFor(user, req.get('user-agent'));
  res.status(200).json({ success: true, message: 'Password updated', ...session });
}));

export default router;
