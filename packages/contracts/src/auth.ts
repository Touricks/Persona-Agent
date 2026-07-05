// User account, session, register/login/logout request-response DTO schemas for PersonaMemory v10.
import { z } from "zod";
import { idStringSchema, isoDateTimeStringSchema, strictContractObject } from "./core";

export const authEmailSchema = z.string().trim().toLowerCase().email();
export const authPasswordMinLength = 8;
export const authPasswordMaxLength = 200;
export const authPasswordSchema = z.string().min(authPasswordMinLength).max(authPasswordMaxLength);

// Describes a durable user account row returned to the browser.
export const userSchema = strictContractObject({
  id: idStringSchema,
  email: authEmailSchema,
  createdAt: isoDateTimeStringSchema,
  updatedAt: isoDateTimeStringSchema
});

// Validates the register form submission before password hashing.
export const registerRequestSchema = strictContractObject({
  email: authEmailSchema,
  password: authPasswordSchema
});

// Validates the login form submission before credential verification.
export const loginRequestSchema = strictContractObject({
  email: authEmailSchema,
  password: authPasswordSchema
});

// Wraps the authenticated user returned by register/login/session routes.
export const sessionResponseSchema = strictContractObject({
  user: userSchema
});

// Wraps the empty-body confirmation returned by the logout route.
export const logoutResponseSchema = strictContractObject({
  loggedOutAt: isoDateTimeStringSchema
});

export type User = z.infer<typeof userSchema>;
export type RegisterRequest = z.infer<typeof registerRequestSchema>;
export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type SessionResponse = z.infer<typeof sessionResponseSchema>;
export type LogoutResponse = z.infer<typeof logoutResponseSchema>;
