import logging
import os
import jwt

from dotenv import load_dotenv
from fastapi import HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

load_dotenv()

logger = logging.getLogger("factoryops.auth")

JWT_ALGORITHM = "HS256"

EXPECTED_ISSUER = "factoryops-express"
EXPECTED_AUDIENCE = "factoryops-rag"

bearer_scheme = HTTPBearer(auto_error=False)


def is_jwt_configured() -> bool:
    """Return True if RAG_INTERNAL_JWT_SECRET is set (never exposes secret)."""
    return bool(os.getenv("RAG_INTERNAL_JWT_SECRET", "").strip())


def verify_token(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme)
):
    jwt_secret = os.getenv("RAG_INTERNAL_JWT_SECRET", "").strip()
    if not jwt_secret:
        logger.error("Authentication rejected: RAG_INTERNAL_JWT_SECRET is missing")
        raise HTTPException(
            status_code=500,
            detail="Authentication secret is not configured"
        )

    if credentials is None:
        raise HTTPException(
            status_code=401,
            detail="Missing authorization token"
        )

    try:
        payload = jwt.decode(
            credentials.credentials,
            jwt_secret,
            algorithms=[JWT_ALGORITHM],
            issuer=EXPECTED_ISSUER,
            audience=EXPECTED_AUDIENCE,
            options={
                "require": [
                    "exp",
                    "iat",
                    "sub",
                    "role",
                    "factory_id",
                    "factory_scope",
                    "query_scope",
                    "iss",
                    "aud"
                ]
            }
        )

        role = payload["role"]
        factory_id = payload["factory_id"]
        factory_scope = payload["factory_scope"]
        query_scope = payload["query_scope"]

        allowed_roles = {
            "SUPER_ADMIN",
            "ADMIN",
            "MANAGER_SUPERVISOR",
            "PRODUCTION_PLANNER",
            "TECHNICIAN"
        }

        if role not in allowed_roles:
            raise HTTPException(
                status_code=403,
                detail="Unauthorized role"
            )

        if factory_scope not in {"GLOBAL", "SINGLE_FACTORY"}:
            raise HTTPException(
                status_code=403,
                detail="Invalid factory scope"
            )

        if query_scope not in {"GENERAL", "PERSONAL"}:
            raise HTTPException(
                status_code=403,
                detail="Invalid query scope"
            )

        if role == "SUPER_ADMIN":

            if factory_scope == "GLOBAL" and factory_id is not None:
                raise HTTPException(
                    status_code=403,
                    detail="Invalid global factory context"
                )

            if factory_scope == "SINGLE_FACTORY" and not factory_id:
                raise HTTPException(
                    status_code=403,
                    detail="Factory assignment required"
                )

        else:

            if factory_scope != "SINGLE_FACTORY" or not factory_id:
                raise HTTPException(
                    status_code=403,
                    detail="Factory assignment required"
                )

        return {
            "user_id": payload["sub"],
            "role": role,
            "factory_id": factory_id,
            "factory_scope": factory_scope,
            "query_scope": query_scope,
            "user_name": payload.get("user_name"),
            "user_email": payload.get("user_email"),
            "profile_id": payload.get("profile_id")
        }

    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=401,
            detail="Token expired"
        )

    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=401,
            detail="Invalid authentication token"
        )
