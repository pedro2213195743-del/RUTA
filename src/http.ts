import type { Request, Response, NextFunction, RequestHandler } from "express";
import { isUuid } from "./domain.js";

/**
 * Envuelve controladores asíncronos en Express 4 para propagar cualquier rechazo de promesa
 * hacia el middleware central de errores y evitar caídas del proceso Node.js.
 */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/**
 * Valida que los parámetros de ruta indicados tengan formato UUID válido antes de consultar PostgreSQL.
 */
export function requireUuidParams(...paramNames: string[]): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    for (const name of paramNames) {
      const value = req.params[name];
      if (!isUuid(value)) {
        res.status(400).json({ error: "Identificador inválido" });
        return;
      }
    }
    next();
  };
}
