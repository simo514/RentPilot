// app.js
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import morgan from 'morgan';
import rentalRoutes from './routes/rental.routes.js';
import carRoutes from './routes/car.routes.js';
import contractTemplateRoutes from './routes/contractTemplate.routes.js';
import authRoutes from './routes/auth.routes.js';
import { specs, swaggerUi } from './config/swagger.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import logger from './utils/logger.js';
import path from 'path';

// Crash early in production if no JWT signing secret is configured
// (JWT_SECRET, or SESSION_SECRET as a fallback for existing deployments)
if (process.env.NODE_ENV === 'production') {
  const secret = process.env.JWT_SECRET || process.env.SESSION_SECRET;
  if (!secret || secret === 'your-secret-key-change-in-production') {
    console.error('FATAL: JWT_SECRET env var is missing or set to the insecure default. Set a strong random secret before deploying.');
    process.exit(1);
  }
}

const app = express();

// Trust proxy - CRITICAL for Render deployment
app.set('trust proxy', 1);

// Logging middleware (development only)
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

app.use('/static', express.static(path.join(process.cwd(), 'uploads')));

// Security headers — strict CSP for the JSON API
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc:     ["'none'"],
      connectSrc:     ["'self'"],  // allow same-origin XHR/fetch (e.g. healthchecks)
      frameAncestors: ["'none'"],  // prevent clickjacking
      objectSrc:      ["'none'"],
      baseUri:        ["'none'"],
      formAction:     ["'none'"],
    },
  },
}));

// Rate limiting - allows 100 requests per 15 minutes per IP
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: 'Too many requests from this IP, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', limiter);

// CORS — auth uses Bearer tokens, so no cookies / credentials are needed
const allowedOrigins = process.env.CLIENT_URL 
  ? process.env.CLIENT_URL.split(',') 
  : ['http://localhost:5173'];

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, Postman, etc.)
    if (!origin) return callback(null, true);
    
    if (allowedOrigins.indexOf(origin) !== -1 || process.env.NODE_ENV === 'development') {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
}));

app.use(express.json({ limit: '10mb' }));

// Swagger Documentation
// Override CSP specifically for /api-docs — Swagger UI requires inline scripts/styles
app.use('/api-docs', (req, res, next) => {
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",  // swagger-ui bundles inline scripts
      "style-src 'self' 'unsafe-inline'",   // swagger-ui uses inline styles
      "img-src 'self' data:",                // swagger-ui logo uses data URIs
      "connect-src 'self'",
      "frame-ancestors 'none'",
    ].join('; ')
  );
  next();
});
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(specs, {
  explorer: true,
  customCss: '.swagger-ui .topbar { display: none }',
  customSiteTitle: 'RentPilot API Documentation',
}));

// API Documentation redirect
app.get('/docs', (req, res) => {
  res.redirect('/api-docs');
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/rentals', rentalRoutes);
app.use('/api/cars', carRoutes);
app.use('/api/templates', contractTemplateRoutes);

// Handle 404 - undefined routes
app.use(notFound);

// Global error handling middleware (must be last)
app.use(errorHandler);

export default app;
