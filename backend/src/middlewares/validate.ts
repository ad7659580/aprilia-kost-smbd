import { Request, Response, NextFunction } from 'express';
import { AnyZodObject } from 'zod';

export interface ValidateRequestOptions {
  fieldErrorCodes?: Record<string, string>;
}

export function validateRequest(schema: AnyZodObject, options?: ValidateRequestOptions) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = await schema.parseAsync({
        body: req.body,
        query: req.query,
        params: req.params
      });
      req.body = parsed.body ?? req.body;
      req.query = parsed.query ?? req.query;
      req.params = parsed.params ?? req.params;
      next();
    } catch (error) {
      if (options?.fieldErrorCodes && error && typeof error === 'object') {
        (error as { fieldErrorCodes?: Record<string, string> }).fieldErrorCodes = options.fieldErrorCodes;
      }
      next(error);
    }
  };
}
