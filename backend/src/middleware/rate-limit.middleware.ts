import rateLimit from 'express-rate-limit';
import slowDown from 'express-slow-down';
import ExpressBrute from 'express-brute';
import ExpressBruteRedis from 'express-brute-redis';
import { Request, Response } from 'express';
import { config } from '@/config';
import { DeviceFingerprintService } from '@/services/device-fingerprint.service';

// Redis store for brute force protection
const redisStore = new ExpressBruteRedis({
  host: config.redis.host,
  port: config.redis.port,
  password: config.redis.password,
});

const bruteForce = new ExpressBrute(redisStore, {
  freeRetries: 5,
  minWait: 5 * 60 * 1000, // 5 minutes
  maxWait: 15 * 60 * 1000, // 15 minutes
  refreshTimeoutOnRequest: false,
  skipFailedRequests: false,
  skipSuccessfulRequests: false,
});

/**
 * General rate limiting middleware
 */
export const generalRateLimit = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.maxRequests,
  message: {
    success: false,
    error: 'Too many requests from this IP, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req: Request, res: Response) => {
    res.status(429).json({
      success: false,
      error: 'Too many requests from this IP, please try again later.',
      retryAfter: Math.round(config.rateLimit.windowMs / 1000),
    });
  },
});

/**
 * Strict rate limiting for sensitive operations
 */
export const strictRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 requests per 15 minutes
  message: {
    success: false,
    error: 'Too many sensitive requests, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Device-based rate limiting
 */
export const deviceRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 20, // 20 requests per hour per device
  keyGenerator: async (req: Request) => {
    const fingerprint = req.headers['x-device-fingerprint'] as string;
    return fingerprint || req.ip;
  },
  message: {
    success: false,
    error: 'Too many requests from this device, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Issue submission rate limiting
 */
export const issueSubmissionRateLimit = rateLimit({
  windowMs: 24 * 60 * 60 * 1000, // 24 hours
  max: 10, // 10 issue submissions per day
  keyGenerator: async (req: Request) => {
    const fingerprint = req.headers['x-device-fingerprint'] as string;
    return fingerprint || req.ip;
  },
  message: {
    success: false,
    error: 'Daily issue submission limit reached. Please try again tomorrow.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Authentication rate limiting
 */
export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 login attempts per 15 minutes
  message: {
    success: false,
    error: 'Too many authentication attempts, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Password reset rate limiting
 */
export const passwordResetRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 3, // 3 password reset attempts per hour
  message: {
    success: false,
    error: 'Too many password reset attempts, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * API key rate limiting (for external integrations)
 */
export const apiKeyRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 100, // 100 requests per minute
  keyGenerator: (req: Request) => {
    const apiKey = req.headers['x-api-key'] as string;
    return apiKey || req.ip;
  },
  message: {
    success: false,
    error: 'API rate limit exceeded.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Slow down middleware for repeated requests
 */
export const speedLimiter = slowDown({
  windowMs: 15 * 60 * 1000, // 15 minutes
  delayAfter: 50, // Allow 50 requests per 15 minutes, then...
  delayMs: 500, // Add 500ms delay per request after delayAfter
  maxDelayMs: 20000, // Maximum delay of 20 seconds
  skipSuccessfulRequests: false,
  skipFailedRequests: false,
});

/**
 * Dynamic rate limiting based on device risk score
 */
export const dynamicRateLimit = async (req: Request, res: Response, next: Function) => {
  try {
    const fingerprint = req.headers['x-device-fingerprint'] as string;
    
    if (fingerprint) {
      const device = await DeviceFingerprintService.getByFingerprint(fingerprint);
      
      if (device) {
        // Adjust rate limit based on risk score
        let maxRequests = config.rateLimit.maxRequests;
        
        if (device.riskScore > 0.8) {
          maxRequests = 5; // Very restrictive for high-risk devices
        } else if (device.riskScore > 0.6) {
          maxRequests = 10; // Restrictive for medium-risk devices
        } else if (device.riskScore > 0.3) {
          maxRequests = 20; // Slightly restrictive for low-risk devices
        }

        // Apply dynamic rate limit
        const dynamicLimiter = rateLimit({
          windowMs: config.rateLimit.windowMs,
          max: maxRequests,
          keyGenerator: () => fingerprint,
          message: {
            success: false,
            error: `Rate limit exceeded for this device. Max ${maxRequests} requests per ${config.rateLimit.windowMs / 1000 / 60} minutes.`,
          },
        });

        return dynamicLimiter(req, res, next);
      }
    }

    // Fall back to general rate limit
    return generalRateLimit(req, res, next);
  } catch (error) {
    // Fall back to general rate limit on error
    return generalRateLimit(req, res, next);
  }
};

/**
 * Brute force protection for authentication
 */
export const bruteForceProtection = bruteForce.prevent;

/**
 * Brute force protection for password reset
 */
export const passwordResetBruteForce = new ExpressBrute(redisStore, {
  freeRetries: 3,
  minWait: 15 * 60 * 1000, // 15 minutes
  maxWait: 60 * 60 * 1000, // 1 hour
  refreshTimeoutOnRequest: false,
  skipFailedRequests: false,
  skipSuccessfulRequests: true,
});

/**
 * Geographic rate limiting (if needed)
 */
export const geographicRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 100, // 100 requests per hour per country
  keyGenerator: (req: Request) => {
    // This would require a geolocation service
    const country = req.headers['cf-ipcountry'] as string || 'unknown';
    return country;
  },
  message: {
    success: false,
    error: 'Rate limit exceeded for your region.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

export default {
  generalRateLimit,
  strictRateLimit,
  deviceRateLimit,
  issueSubmissionRateLimit,
  authRateLimit,
  passwordResetRateLimit,
  apiKeyRateLimit,
  speedLimiter,
  dynamicRateLimit,
  bruteForceProtection,
  passwordResetBruteForce,
  geographicRateLimit,
};
