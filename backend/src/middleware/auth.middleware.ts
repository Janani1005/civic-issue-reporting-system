import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '@/config';
import { UserRole } from '@/types';
import { AuthService } from '@/services/auth.service';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    role: UserRole;
  };
}

/**
 * JWT Authentication Middleware
 */
export const authenticateToken = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

    if (!token) {
      res.status(401).json({ success: false, error: 'Access token required' });
      return;
    }

    const decoded = jwt.verify(token, config.jwt.secret) as { userId: string; role: UserRole };
    
    // Verify user still exists and is active
    const user = await AuthService.getUserById(decoded.userId);
    if (!user || !user.isActive) {
      res.status(401).json({ success: false, error: 'Invalid or inactive user' });
      return;
    }

    req.user = {
      id: decoded.userId,
      role: decoded.role,
    };

    next();
  } catch (error) {
    res.status(403).json({ success: false, error: 'Invalid or expired token' });
  }
};

/**
 * Role-based authorization middleware
 */
export const authorize = (...roles: UserRole[]) => {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Authentication required' });
      return;
    }

    if (!roles.includes(req.user.role)) {
      res.status(403).json({ success: false, error: 'Insufficient permissions' });
      return;
    }

    next();
  };
};

/**
 * Optional authentication middleware (doesn't fail if no token)
 */
export const optionalAuth = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.split(' ')[1];

    if (token) {
      const decoded = jwt.verify(token, config.jwt.secret) as { userId: string; role: UserRole };
      const user = await AuthService.getUserById(decoded.userId);
      
      if (user && user.isActive) {
        req.user = {
          id: decoded.userId,
          role: decoded.role,
        };
      }
    }

    next();
  } catch (error) {
    // Continue without authentication
    next();
  }
};

/**
 * Admin only middleware
 */
export const adminOnly = authorize(UserRole.ADMIN);

/**
 * Moderator or Admin middleware
 */
export const moderatorOrAdmin = authorize(UserRole.MODERATOR, UserRole.ADMIN);

/**
 * Municipal official or higher middleware
 */
export const municipalOfficialOrHigher = authorize(
  UserRole.MUNICIPAL_OFFICIAL,
  UserRole.MODERATOR,
  UserRole.ADMIN
);

/**
 * Verifier or higher middleware
 */
export const verifierOrHigher = authorize(
  UserRole.VERIFIER,
  UserRole.NGO,
  UserRole.RWA,
  UserRole.MUNICIPAL_OFFICIAL,
  UserRole.MODERATOR,
  UserRole.ADMIN
);

/**
 * Resource ownership middleware
 * Checks if the user owns the resource or has admin privileges
 */
export const checkResourceOwnership = (resourceIdParam: string = 'id') => {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Authentication required' });
      return;
    }

    // Admin can access any resource
    if (req.user.role === UserRole.ADMIN) {
      next();
      return;
    }

    const resourceId = req.params[resourceIdParam];
    if (!resourceId) {
      res.status(400).json({ success: false, error: 'Resource ID required' });
      return;
    }

    // Check if user owns the resource
    // This is a generic implementation - specific resources should implement their own logic
    try {
      // For issues, check if user is the reporter
      if (req.baseUrl.includes('/issues')) {
        const { db } = await import('@/config/database');
        const issue = await db('issues').where('id', resourceId).first();
        
        if (!issue) {
          res.status(404).json({ success: false, error: 'Resource not found' });
          return;
        }

        if (issue.reporter_id !== req.user.id) {
          res.status(403).json({ success: false, error: 'Access denied' });
          return;
        }
      }

      next();
    } catch (error) {
      res.status(500).json({ success: false, error: 'Authorization check failed' });
    }
  };
};
