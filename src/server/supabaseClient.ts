import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import dotenv from "dotenv";

dotenv.config();

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

let supabase: SupabaseClient | null = null;

if (SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY) {
  try {
    supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    console.log("Supabase connected successfully!");
  } catch (error) {
    console.warn(
      "[AI Studio] Supabase initialization failed — live operational queries disabled:",
      error instanceof Error ? error.message : String(error)
    );
    supabase = null;
  }
} else {
  console.warn(
    "[AI Studio] Supabase credentials missing (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY) — running with local FactoryOps knowledge base only."
  );
}

export { supabase };
