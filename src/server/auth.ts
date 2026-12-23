import type { Request, Response, NextFunction } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import dotenv from "dotenv";
import type {
  AuthenticatedUser,
  FactoryScope,
  QueryScope,
  UserRole,
} from "./types.js";

dotenv.config();

const JWT_ALGORITHM = "HS256";
const EXPECTED_ISSUER = "factoryops-express";
const EXPECTED_AUDIENCE = "factoryops-rag";

const ALLOWED_ROLES = new Set<UserRole>([
  "SUPER_ADMIN",
  "ADMIN",
  "MANAGER_SUPERVISOR",
  "PRODUCTION_PLANNER",
  "TECHNICIAN",
]);

const REQUIRED_CLAIMS = [
  "exp",
  "iat",
  "sub",
  "role",
  "factory_id",
  "factory_scope",
  "query_scope",
  "iss",
  "aud",
];

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

const DEFAULT_LOCAL_USER: AuthenticatedUser = {
  user_id: "local-session-user",
  role: "TECHNICIAN",
  factory_id: "FAC-001",
  factory_scope: "SINGLE_FACTORY",
  query_scope: "GENERAL",
  user_name: "Local Demo User",
  user_email: null,
  profile_id: null,
};

export function verifyToken(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  const requireJwtAuth = process.env.REQUIRE_JWT_AUTH === "true";
  const jwtSecret = process.env.RAG_INTERNAL_JWT_SECRET;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    if (requireJwtAuth) {
      res.status(401).json({ detail: "Missing authorization token" });
      return;
    }
    // Compatibility bridge: original Streamlit app.py does not attach a Bearer header.
    req.user = DEFAULT_LOCAL_USER;
    next();
    return;
  }

  if (!jwtSecret) {
    res.status(500).json({ detail: "RAG_INTERNAL_JWT_SECRET is missing" });
    return;
  }

  const token = authHeader.slice("Bearer ".length).trim();

  try {
    const decoded = jwt.verify(token, jwtSecret, {
      algorithms: [JWT_ALGORITHM],
      issuer: EXPECTED_ISSUER,
      audience: EXPECTED_AUDIENCE,
    });

    if (typeof decoded !== "object" || decoded === null) {
      res.status(401).json({ detail: "Invalid authentication token" });
      return;
    }

    const payload = decoded as JwtPayload & Record<string, unknown>;

    for (const claim of REQUIRED_CLAIMS) {
      if (!(claim in payload)) {
        res.status(401).json({ detail: "Invalid authentication token" });
        return;
      }
    }

    const role = payload.role as UserRole;
    const factoryId =
      payload.factory_id === null ? null : String(payload.factory_id);
    const factoryScope = payload.factory_scope as FactoryScope;
    const queryScope = payload.query_scope as QueryScope;

    if (!ALLOWED_ROLES.has(role)) {
      res.status(403).json({ detail: "Unauthorized role" });
      return;
    }

    if (factoryScope !== "GLOBAL" && factoryScope !== "SINGLE_FACTORY") {
      res.status(403).json({ detail: "Invalid factory scope" });
      return;
    }

    if (queryScope !== "GENERAL" && queryScope !== "PERSONAL") {
      res.status(403).json({ detail: "Invalid query scope" });
      return;
    }

    if (role === "SUPER_ADMIN") {
      if (factoryScope === "GLOBAL" && factoryId !== null) {
        res.status(403).json({ detail: "Invalid global factory context" });
        return;
      }
      if (factoryScope === "SINGLE_FACTORY" && !factoryId) {
        res.status(403).json({ detail: "Factory assignment required" });
        return;
      }
    } else {
      if (factoryScope !== "SINGLE_FACTORY" || !factoryId) {
        res.status(403).json({ detail: "Factory assignment required" });
        return;
      }
    }

    req.user = {
      user_id: String(payload.sub),
      role,
      factory_id: factoryId,
      factory_scope: factoryScope,
      query_scope: queryScope,
      user_name:
        typeof payload.user_name === "string" ? payload.user_name : null,
      user_email:
        typeof payload.user_email === "string" ? payload.user_email : null,
      profile_id:
        typeof payload.profile_id === "string" ? payload.profile_id : null,
    };

    next();
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      res.status(401).json({ detail: "Token expired" });
      return;
    }
    res.status(401).json({ detail: "Invalid authentication token" });
  }
}
