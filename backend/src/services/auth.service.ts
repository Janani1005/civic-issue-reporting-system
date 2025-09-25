import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { db } from '@/config/database';
import { config } from '@/config';
import { User, UserRole } from '@/types';
import { v4 as uuidv4 } from 'uuid';

export class AuthService {
  /**
   * Register a new user
   */
  static async register(userData: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    phone?: string;
    role?: UserRole;
    consentForPublicUse?: boolean;
    consentForDataProcessing?: boolean;
  }): Promise<{ user: User; token: string; refreshToken: string }> {
    const { email, password, firstName, lastName, phone, role = UserRole.CITIZEN, consentForPublicUse = false, consentForDataProcessing = false } = userData;

    // Check if user already exists
    const existingUser = await db('users').where('email', email).first();
    if (existingUser) {
      throw new Error('User already exists with this email');
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, config.security.bcryptRounds);

    // Generate verification token
    const emailVerificationToken = uuidv4();

    // Create user
    const [user] = await db('users')
      .insert({
        email,
        password_hash: passwordHash,
        first_name: firstName,
        last_name: lastName,
        phone,
        role,
        consent_for_public_use: consentForPublicUse,
        consent_for_data_processing: consentForDataProcessing,
        email_verification_token: emailVerificationToken,
        is_verified: false,
        is_active: true,
      })
      .returning('*');

    // Generate tokens
    const token = this.generateToken(user.id, user.role);
    const refreshToken = this.generateRefreshToken(user.id);

    return {
      user: this.mapUser(user),
      token,
      refreshToken,
    };
  }

  /**
   * Login user
   */
  static async login(email: string, password: string, deviceFingerprint?: string): Promise<{ user: User; token: string; refreshToken: string }> {
    // Find user
    const user = await db('users').where('email', email).first();
    if (!user) {
      throw new Error('Invalid credentials');
    }

    // Check if user is active
    if (!user.is_active) {
      throw new Error('Account is deactivated');
    }

    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.password_hash);
    if (!isValidPassword) {
      throw new Error('Invalid credentials');
    }

    // Update device fingerprint if provided
    if (deviceFingerprint) {
      await this.updateDeviceFingerprint(user.id, deviceFingerprint);
    }

    // Update last login
    await db('users')
      .where('id', user.id)
      .update({ last_login_at: new Date() });

    // Generate tokens
    const token = this.generateToken(user.id, user.role);
    const refreshToken = this.generateRefreshToken(user.id);

    return {
      user: this.mapUser(user),
      token,
      refreshToken,
    };
  }

  /**
   * Verify email
   */
  static async verifyEmail(token: string): Promise<boolean> {
    const user = await db('users')
      .where('email_verification_token', token)
      .first();

    if (!user) {
      throw new Error('Invalid verification token');
    }

    await db('users')
      .where('id', user.id)
      .update({
        is_verified: true,
        email_verification_token: null,
        updated_at: new Date(),
      });

    return true;
  }

  /**
   * Request password reset
   */
  static async requestPasswordReset(email: string): Promise<string> {
    const user = await db('users').where('email', email).first();
    if (!user) {
      throw new Error('User not found');
    }

    const resetToken = uuidv4();
    const resetExpires = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    await db('users')
      .where('id', user.id)
      .update({
        password_reset_token: resetToken,
        password_reset_expires: resetExpires,
      });

    return resetToken;
  }

  /**
   * Reset password
   */
  static async resetPassword(token: string, newPassword: string): Promise<boolean> {
    const user = await db('users')
      .where('password_reset_token', token)
      .where('password_reset_expires', '>', new Date())
      .first();

    if (!user) {
      throw new Error('Invalid or expired reset token');
    }

    const passwordHash = await bcrypt.hash(newPassword, config.security.bcryptRounds);

    await db('users')
      .where('id', user.id)
      .update({
        password_hash: passwordHash,
        password_reset_token: null,
        password_reset_expires: null,
        updated_at: new Date(),
      });

    return true;
  }

  /**
   * Refresh token
   */
  static async refreshToken(refreshToken: string): Promise<{ token: string; refreshToken: string }> {
    try {
      const decoded = jwt.verify(refreshToken, config.jwt.secret) as { userId: string };
      
      const user = await db('users').where('id', decoded.userId).first();
      if (!user || !user.is_active) {
        throw new Error('Invalid refresh token');
      }

      const newToken = this.generateToken(user.id, user.role);
      const newRefreshToken = this.generateRefreshToken(user.id);

      return { token: newToken, refreshToken: newRefreshToken };
    } catch (error) {
      throw new Error('Invalid refresh token');
    }
  }

  /**
   * Update device fingerprint
   */
  static async updateDeviceFingerprint(userId: string, fingerprint: string): Promise<void> {
    await db('users')
      .where('id', userId)
      .update({ device_fingerprint: fingerprint });
  }

  /**
   * Generate JWT token
   */
  private static generateToken(userId: string, role: UserRole): string {
    return jwt.sign(
      { userId, role },
      config.jwt.secret,
      { expiresIn: config.jwt.expiresIn }
    );
  }

  /**
   * Generate refresh token
   */
  private static generateRefreshToken(userId: string): string {
    return jwt.sign(
      { userId },
      config.jwt.secret,
      { expiresIn: config.jwt.refreshExpiresIn }
    );
  }

  /**
   * Map database user to User type
   */
  private static mapUser(dbUser: any): User {
    return {
      id: dbUser.id,
      email: dbUser.email,
      phone: dbUser.phone,
      firstName: dbUser.first_name,
      lastName: dbUser.last_name,
      role: dbUser.role,
      isVerified: dbUser.is_verified,
      isActive: dbUser.is_active,
      createdAt: dbUser.created_at,
      updatedAt: dbUser.updated_at,
      lastLoginAt: dbUser.last_login_at,
      deviceFingerprint: dbUser.device_fingerprint,
      location: dbUser.location,
    };
  }

  /**
   * Get user by ID
   */
  static async getUserById(userId: string): Promise<User | null> {
    const user = await db('users').where('id', userId).first();
    return user ? this.mapUser(user) : null;
  }

  /**
   * Update user profile
   */
  static async updateProfile(userId: string, updateData: {
    firstName?: string;
    lastName?: string;
    phone?: string;
    location?: { latitude: number; longitude: number; address?: string };
    consentForPublicUse?: boolean;
    consentForDataProcessing?: boolean;
  }): Promise<User> {
    const updateFields: any = {
      updated_at: new Date(),
    };

    if (updateData.firstName) updateFields.first_name = updateData.firstName;
    if (updateData.lastName) updateFields.last_name = updateData.lastName;
    if (updateData.phone) updateFields.phone = updateData.phone;
    if (updateData.location) updateFields.location = updateData.location;
    if (updateData.consentForPublicUse !== undefined) {
      updateFields.consent_for_public_use = updateData.consentForPublicUse;
      updateFields.consent_updated_at = new Date();
    }
    if (updateData.consentForDataProcessing !== undefined) {
      updateFields.consent_for_data_processing = updateData.consentForDataProcessing;
      updateFields.consent_updated_at = new Date();
    }

    const [updatedUser] = await db('users')
      .where('id', userId)
      .update(updateFields)
      .returning('*');

    return this.mapUser(updatedUser);
  }
}
