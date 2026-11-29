import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import RefreshToken from '../models/RefreshToken.js';
import AppError from '../utils/AppError.js';

// ---------------------------------------------------------------------------
// Configuration (read lazily — dotenv is loaded after modules are imported)
// ---------------------------------------------------------------------------
const INSECURE_DEFAULT = 'your-secret-key-change-in-production';

export const getAccessSecret = () =>
  process.env.JWT_SECRET ||
  (process.env.SESSION_SECRET ? `${process.env.SESSION_SECRET}:access` : INSECURE_DEFAULT);

const getAccessTtl = () => process.env.JWT_ACCESS_EXPIRATION || '15m';

const getRefreshTtlDays = () => Number(process.env.JWT_REFRESH_EXPIRATION_DAYS) || 30;

// After a refresh token is rotated, the old one stays valid this long so that
// parallel requests / a second open tab don't log the user out.
const ROTATION_GRACE_MS = 60 * 1000;

// Used to keep login timing identical whether or not the username exists
const DUMMY_HASH = bcrypt.hashSync('rentpilot-dummy-password', 10);

// ---------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

export const signAccessToken = (user) =>
  jwt.sign(
    { sub: user._id.toString(), username: user.username, role: user.role },
    getAccessSecret(),
    { expiresIn: getAccessTtl() }
  );

export const verifyAccessToken = (token) => jwt.verify(token, getAccessSecret());

const issueRefreshToken = async (user, userAgent, family = crypto.randomUUID()) => {
  const token = crypto.randomBytes(48).toString('base64url');
  await RefreshToken.create({
    user: user._id,
    tokenHash: hashToken(token),
    family,
    expiresAt: new Date(Date.now() + getRefreshTtlDays() * 24 * 60 * 60 * 1000),
    userAgent: userAgent?.slice(0, 255),
  });
  return token;
};

const buildSession = async (user, userAgent, family) => ({
  accessToken: signAccessToken(user),
  refreshToken: await issueRefreshToken(user, userAgent, family),
  user: user.toPublic(),
});

// ---------------------------------------------------------------------------
// Auth flows
// ---------------------------------------------------------------------------
export const login = async (username, password, userAgent) => {
  const user = await User.findOne({ username: String(username).toLowerCase().trim() }).select('+password');

  // Always run bcrypt so response time doesn't reveal whether the user exists
  const valid = user
    ? await user.comparePassword(password)
    : await bcrypt.compare(String(password), DUMMY_HASH);

  if (!user || !valid || !user.isActive) {
    throw new AppError('Invalid username or password', 401);
  }

  user.lastLoginAt = new Date();
  await user.save();

  return buildSession(user, userAgent);
};

export const refresh = async (refreshToken, userAgent) => {
  if (!refreshToken || typeof refreshToken !== 'string') {
    throw new AppError('Refresh token is required', 401);
  }

  const stored = await RefreshToken.findOne({ tokenHash: hashToken(refreshToken) });
  if (!stored || stored.expiresAt <= new Date()) {
    throw new AppError('Session expired. Please log in again.', 401);
  }

  const user = await User.findById(stored.user);
  if (!user || !user.isActive) {
    await RefreshToken.deleteMany({ user: stored.user });
    throw new AppError('Session expired. Please log in again.', 401);
  }

  // Rotate: the old token now expires after a short grace period
  const graceEnd = new Date(Date.now() + ROTATION_GRACE_MS);
  if (stored.expiresAt > graceEnd) {
    stored.expiresAt = graceEnd;
    await stored.save();
  }

  return buildSession(user, userAgent, stored.family);
};

// Signs out this device: revokes the token and every token in its family
export const logout = async (refreshToken) => {
  if (!refreshToken || typeof refreshToken !== 'string') return;
  const stored = await RefreshToken.findOne({ tokenHash: hashToken(refreshToken) });
  if (stored) await RefreshToken.deleteMany({ family: stored.family });
};

export const MIN_PASSWORD_LENGTH = 8;

export const changePassword = async (userId, currentPassword, newPassword) => {
  if (typeof newPassword !== 'string' || newPassword.length < MIN_PASSWORD_LENGTH) {
    throw new AppError(`New password must be at least ${MIN_PASSWORD_LENGTH} characters`, 400);
  }
  const user = await User.findById(userId).select('+password');
  if (!user || !(await user.comparePassword(currentPassword))) {
    throw new AppError('Current password is incorrect', 400);
  }
  user.password = newPassword;
  await user.save();
  // Sign out every device; the caller gets a fresh session
  await RefreshToken.deleteMany({ user: user._id });
  return user;
};

export const createSessionFor = (user, userAgent) => buildSession(user, userAgent);
