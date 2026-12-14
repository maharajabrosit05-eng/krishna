import { Injectable } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ToastService } from './toast.service';

// ── API Error Severity Levels ─────────────────────────────────────────────────
export type ErrorSeverity = 'silent' | 'warn' | 'error' | 'critical';

// ── Standard Error Context (for structured logging) ───────────────────────────
export interface ApiErrorContext {
  module: string;         // e.g. 'POS', 'KOT', 'Payment', 'Branch'
  action: string;         // e.g. 'saveKOT', 'loadProducts', 'saveBill'
  severity?: ErrorSeverity;
  showToast?: boolean;    // default: true
}

// ── Parsed Error Result ───────────────────────────────────────────────────────
export interface ParsedApiError {
  userMessage: string;    // Human-friendly message for UI
  technicalDetail: string; // Full error detail for console/logging
  statusCode: number | null;
  isNetworkError: boolean;
}

/**
 * ── ApiErrorService ───────────────────────────────────────────────────────────
 * Centralized error handling service for all HTTP API failures.
 *
 * Usage:
 *   this.apiErrorService.handle(err, { module: 'POS', action: 'saveKOT' });
 *
 * Features:
 *   - Parses HTTP status codes to user-friendly messages
 *   - Logs structured error context to console
 *   - Shows toast notification (via ToastService) unless disabled
 *   - Network error detection (status 0 = no connection)
 *
 * TODO (Logging Phase):
 *   - Replace console.error calls with a structured LoggerService
 *   - Send critical errors to monitoring service (Sentry, Application Insights, etc.)
 */
@Injectable({
  providedIn: 'root'
})
export class ApiErrorService {

  constructor(private toastService: ToastService) {}

  /**
   * Main handler — call from any catch/error block.
   * Parses the error, logs it, and optionally shows a toast.
   */
  handle(error: any, context: ApiErrorContext): ParsedApiError {
    const parsed = this.parse(error);
    const severity = context.severity ?? 'error';
    const showToast = context.showToast ?? true;

    // ── Structured Console Logging ──────────────────────────────────────────
    const logPrefix = `[${context.module}] ${context.action}`;
    if (severity === 'silent') {
      // Silent — only log, no UI
    } else if (severity === 'warn') {
      console.warn(`${logPrefix} warning:`, parsed.technicalDetail, error);
    } else {
      console.error(`${logPrefix} failed:`, parsed.technicalDetail, error);
    }

    // TODO (Logging Phase): Send to monitoring service here
    // Example: this.loggerService.logError(context, parsed, error);

    // ── Toast Notification ──────────────────────────────────────────────────
    if (showToast && severity !== 'silent') {
      const toastType = severity === 'warn' ? 'error' : 'error';
      this.toastService.show(toastType, parsed.userMessage);
    }

    return parsed;
  }

  /**
   * Parse any error (HttpErrorResponse, generic Error, or unknown) into structured output.
   */
  parse(error: any): ParsedApiError {
    if (error instanceof HttpErrorResponse) {
      return this.parseHttpError(error);
    }

    const message = error?.message || String(error) || 'An unexpected error occurred';
    return {
      userMessage: 'An unexpected error occurred. Please try again.',
      technicalDetail: message,
      statusCode: null,
      isNetworkError: false
    };
  }

  /**
   * Maps HTTP status codes to user-friendly messages.
   */
  private parseHttpError(error: HttpErrorResponse): ParsedApiError {
    let userMessage: string;
    const statusCode = error.status;
    const isNetworkError = statusCode === 0;

    switch (statusCode) {
      case 0:
        userMessage = 'Network error — please check your connection and try again.';
        break;
      case 400:
        userMessage = this.extractBackendMessage(error) || 'Invalid request data. Please check inputs and retry.';
        break;
      case 401:
        userMessage = 'Session expired. Please log in again.';
        // TODO (Auth Phase): Trigger logout / redirect to login
        break;
      case 403:
        userMessage = 'Access denied. You do not have permission for this action.';
        break;
      case 404:
        userMessage = 'The requested resource was not found.';
        break;
      case 409:
        userMessage = this.extractBackendMessage(error) || 'A conflict occurred. The record may already exist.';
        break;
      case 422:
        userMessage = this.extractBackendMessage(error) || 'Validation failed. Please review the entered data.';
        break;
      case 500:
        userMessage = 'Server error — our team has been notified. Please try again shortly.';
        break;
      case 503:
        userMessage = 'Service temporarily unavailable. Please try again in a moment.';
        break;
      default:
        userMessage = `Request failed (${statusCode}). Please try again.`;
    }

    const technicalDetail = `HTTP ${statusCode}: ${error.message} | URL: ${error.url}`;

    return { userMessage, technicalDetail, statusCode, isNetworkError };
  }

  /**
   * Attempts to extract a backend-provided error message from response body.
   * Handles both string and object response bodies.
   */
  private extractBackendMessage(error: HttpErrorResponse): string | null {
    try {
      const body = error.error;
      if (typeof body === 'string' && body.length < 200) return body;
      if (typeof body === 'object' && body !== null) {
        return body.message || body.Message || body.error || body.Error || null;
      }
    } catch {
      // Ignore parsing errors
    }
    return null;
  }

  /**
   * Convenience method: returns user-friendly string from any error.
   * Use when you only need the message without the full ParsedApiError object.
   */
  getMessageForUser(error: any): string {
    return this.parse(error).userMessage;
  }
}
