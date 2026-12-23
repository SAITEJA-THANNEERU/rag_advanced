export type UserRole =
  | "SUPER_ADMIN"
  | "ADMIN"
  | "MANAGER_SUPERVISOR"
  | "PRODUCTION_PLANNER"
  | "TECHNICIAN";

export type FactoryScope = "GLOBAL" | "SINGLE_FACTORY";
export type QueryScope = "GENERAL" | "PERSONAL";

export interface AuthenticatedUser {
  user_id: string;
  role: UserRole;
  factory_id: string | null;
  factory_scope: FactoryScope;
  query_scope: QueryScope;
  user_name?: string | null;
  user_email?: string | null;
  profile_id?: string | null;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface DocumentChunk {
  id: string;
  pageContent: string;
  metadata: {
    source: string;
    doc_id: string;
    corpus: string;
    factory_id: string;
    section?: string;
    subsection?: string;
    topic?: string;
    allowed_roles: string[];
    verification_status: string;
    safety_critical: boolean;
    start_index?: number;
    score?: number;
  };
}
