import type { ApiFailure } from '@cafe/contracts/auth';
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('HTTP');
  catch(exception: unknown, host: ArgumentsHost) {
    const statusCode = exception instanceof HttpException ? exception.getStatus() : 500;
    const messages: Record<number, string> = {
      400: 'Invalid request',
      401: 'Authentication required',
      403: 'Access denied',
      404: 'Not found',
      409: 'Conflict',
      429: 'Too many requests',
    };
    if (statusCode >= 500)
      this.logger.error(
        { event: 'request_failed', statusCode, reason: exception instanceof Error ? exception.message : String(exception) },
        exception instanceof Error ? exception.stack : undefined,
      );
    const exceptionBody = exception instanceof HttpException ? exception.getResponse() : undefined;
    const code =
      typeof exceptionBody === 'string'
        ? undefined
        : exceptionBody && typeof exceptionBody === 'object'
          ? ((exceptionBody as { code?: string; message?: unknown }).code ??
            (typeof (exceptionBody as { message?: unknown }).message === 'string'
              ? ((exceptionBody as { message: string }).message)
              : undefined))
          : undefined;
    const body: ApiFailure = {
      statusCode,
      message: messages[statusCode] ?? 'Request failed',
      ...(code && /^[A-Z][A-Z0-9_]{2,60}$/.test(code) ? { code } : {}),
      timestamp: new Date().toISOString(),
    };
    host.switchToHttp().getResponse<Response>().status(statusCode).json(body);
  }
}
