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
    if (statusCode >= 500) this.logger.error({ event: 'request_failed', statusCode });
    const body: ApiFailure = {
      statusCode,
      message: messages[statusCode] ?? 'Request failed',
      timestamp: new Date().toISOString(),
    };
    host.switchToHttp().getResponse<Response>().status(statusCode).json(body);
  }
}
