import { supabase } from "./supabaseClient.js";
import { authorizeTableAccess } from "./permissions.js";
import type { AuthenticatedUser } from "./types.js";

export const TABLE_COLUMNS: Record<string, string[]> = {
  machines: [
    "machine_id", "machine_name", "status", "health_score",
    "temperature_c", "vibration_mms", "pressure_bar",
    "speed_rpm", "oee", "factory_id",
  ],
  production_records: [
    "production_id", "machine_id", "date", "shift",
    "planned_units", "actual_units", "good_units",
    "defect_units", "downtime_minutes",
    "actual_cycle_time_seconds", "oee_percent", "factory_id",
  ],
  incidents: [
    "incident_id", "machine_id", "machine_name",
    "incident_type", "severity", "failure_category",
    "problem_description", "root_cause", "action_taken",
    "downtime_minutes", "defect_units",
    "technician_id", "technician_name",
    "reported_by", "reported_by_user_id",
    "status", "reported_at", "resolved_at", "factory_id",
  ],
  maintenance_records: [
    "maintenance_id", "machine_id", "machine_name",
    "maintenance_type", "priority", "status",
    "technician_id", "technician_name",
    "failure_category", "problem_description",
    "root_cause", "action_taken",
    "start_time", "end_time", "duration_minutes",
    "downtime_minutes", "factory_id",
  ],
  work_orders: [
    "work_order_id", "machine_id", "machine_name",
    "maintenance_id", "incident_id", "production_id",
    "work_order_type", "priority", "status",
    "technician_id", "technician_name",
    "failure_category", "problem_description",
    "root_cause", "action_taken",
    "start_time", "end_time", "duration_minutes",
    "downtime_minutes", "factory_id",
  ],
  spare_parts: [
    "part_number", "name", "category", "stock_quantity",
    "min_reorder_level", "unit_cost_usd", "supplier",
    "location_bin", "machine_compatibility", "factory_id",
  ],
  notifications: [
    "recipient_user_id", "recipient_role", "factory_id",
    "title", "message", "notification_type", "priority",
    "related_module", "related_record_id",
    "target_path", "is_read", "created_at",
  ],
  data_quality_metrics: [
    "sensor_name", "machine_id", "uptime_percentage",
    "data_completeness_pct", "latency_ms",
    "anomalies_detected", "status", "last_sync",
    "factory_id",
  ],
  sops: [
    "sop_id", "title", "machine_type", "category",
    "version", "last_updated", "author", "steps",
    "safety_precautions", "target_audience", "factory_id",
  ],
};

export const LISTING_COLUMNS: Record<string, string[]> = {
  machines: [
    "machine_id", "machine_name", "status",
    "health_score", "temperature_c", "vibration_mms",
    "oee", "factory_id",
  ],
  production_records: [
    "production_id", "machine_id", "date", "shift",
    "planned_units", "actual_units", "good_units",
    "defect_units", "downtime_minutes",
    "oee_percent", "factory_id",
  ],
  incidents: [
    "incident_id", "machine_id", "machine_name",
    "incident_type", "severity", "failure_category",
    "problem_description", "status",
    "technician_id", "technician_name",
    "reported_by", "reported_by_user_id",
    "reported_at", "resolved_at", "factory_id",
  ],
  maintenance_records: [
    "maintenance_id", "machine_id", "machine_name",
    "maintenance_type", "priority", "status",
    "technician_id", "technician_name",
    "problem_description", "action_taken",
    "start_time", "end_time", "duration_minutes",
    "factory_id",
  ],
  work_orders: [
    "work_order_id", "machine_id", "machine_name",
    "work_order_type", "priority", "status",
    "technician_id", "technician_name",
    "problem_description", "action_taken",
    "start_time", "end_time", "duration_minutes",
    "factory_id",
  ],
  spare_parts: [
    "part_number", "name", "category",
    "stock_quantity", "min_reorder_level",
    "supplier", "machine_compatibility", "factory_id",
  ],
  notifications: [
    "recipient_user_id", "recipient_role",
    "title", "message", "notification_type",
    "priority", "related_module",
    "related_record_id", "is_read",
    "created_at", "factory_id",
  ],
  data_quality_metrics: [
    "sensor_name", "machine_id",
    "uptime_percentage", "data_completeness_pct",
    "latency_ms", "anomalies_detected",
    "status", "last_sync", "factory_id",
  ],
  sops: [
    "sop_id", "title", "machine_type", "category",
    "version", "last_updated", "author",
    "steps", "safety_precautions",
    "target_audience", "factory_id",
  ],
};

const PRIMARY_KEY_COLUMN: Record<string, string> = {
  machines: "machine_id",
  production_records: "production_id",
  incidents: "incident_id",
  maintenance_records: "maintenance_id",
  work_orders: "work_order_id",
  spare_parts: "part_number",
  notifications: "related_record_id",
  data_quality_metrics: "sensor_name",
  sops: "sop_id",
};

const RECENT_ORDER_COLUMN: Record<string, string> = {
  machines: "machine_id",
  production_records: "date",
  incidents: "reported_at",
  maintenance_records: "start_time",
  work_orders: "start_time",
  spare_parts: "part_number",
  notifications: "created_at",
  data_quality_metrics: "last_sync",
  sops: "last_updated",
};

const ALLOWED_FILTERS: Record<string, string[]> = {
  machines: ["machine_id", "status", "machine_name"],
  production_records: ["machine_id", "date", "shift"],
  incidents: ["incident_id", "machine_id", "status", "severity", "incident_type"],
  maintenance_records: ["maintenance_id", "machine_id", "status", "priority", "maintenance_type"],
  work_orders: ["work_order_id", "machine_id", "status", "priority", "work_order_type"],
  spare_parts: ["part_number", "category"],
  notifications: ["is_read", "priority", "notification_type"],
  data_quality_metrics: ["machine_id", "status", "sensor_name"],
  sops: ["sop_id", "category", "machine_type"],
};

export const OPEN_WORK_ORDER_STATUSES = [
  "Open",
  "Pending",
  "Pending Parts",
  "Scheduled",
  "In Progress",
];

export const UNRESOLVED_INCIDENT_STATUSES = ["Investigating"];

const TECHNICIAN_ALLOWED_TABLES = new Set([
  "machines",
  "incidents",
  "maintenance_records",
  "work_orders",
  "notifications",
  "sops",
]);

const DEFAULT_LIST_LIMIT = 15;
const MAX_LIST_LIMIT = 25;
const DEFAULT_PAGE_SIZE = 500;
const MAX_PAGE_SIZE = 1000;

const DEFAULT_LIMITS: Record<string, number> = {
  machines: 25,
  spare_parts: 25,
  production_records: DEFAULT_LIST_LIMIT,
  incidents: DEFAULT_LIST_LIMIT,
  maintenance_records: DEFAULT_LIST_LIMIT,
  work_orders: DEFAULT_LIST_LIMIT,
  notifications: DEFAULT_LIST_LIMIT,
  data_quality_metrics: DEFAULT_LIST_LIMIT,
  sops: DEFAULT_LIST_LIMIT,
};

export type FilterValue = string | number | boolean | Array<string | number>;
export type TableFilters = Record<string, FilterValue>;

function validateUser(user: AuthenticatedUser, table: string) {
  if (!user || typeof user !== "object") {
    throw new Error("PermissionError: Invalid user context.");
  }
  const { role, user_id, factory_scope, query_scope } = user;
  if (!role || !user_id?.trim()) {
    throw new Error("PermissionError: Invalid authenticated user.");
  }
  if (query_scope !== "GENERAL" && query_scope !== "PERSONAL") {
    throw new Error("PermissionError: Invalid query scope.");
  }

  const factoryId = authorizeTableAccess(user, table);

  if (role === "SUPER_ADMIN") {
    if (factory_scope === "GLOBAL" && factoryId !== null) {
      throw new Error("PermissionError: GLOBAL context must not contain a factory ID.");
    }
    if (factory_scope === "SINGLE_FACTORY" && (!factoryId || !factoryId.trim())) {
      throw new Error("PermissionError: SINGLE_FACTORY context requires a factory ID.");
    }
  } else {
    if (factory_scope !== "SINGLE_FACTORY") {
      throw new Error("PermissionError: Non-Super-Admin users require SINGLE_FACTORY scope.");
    }
    if (!factoryId || !factoryId.trim()) {
      throw new Error("PermissionError: Factory assignment required.");
    }
  }

  if (role === "TECHNICIAN" && !TECHNICIAN_ALLOWED_TABLES.has(table)) {
    throw new Error("PermissionError: Technicians cannot access this table.");
  }

  return { factoryId, role, userId: user_id };
}

function validateFilters(table: string, filters?: TableFilters): TableFilters {
  if (!filters) return {};
  const allowed = ALLOWED_FILTERS[table] ?? [];
  for (const [col, val] of Object.entries(filters)) {
    if (!allowed.includes(col)) {
      throw new Error(`Filtering by '${col}' is not allowed.`);
    }
    if (Array.isArray(val) && val.length === 0) {
      throw new Error(`Filter values for '${col}' cannot be empty.`);
    }
  }
  return filters;
}

function buildAuthorizedQuery(
  user: AuthenticatedUser,
  table: string,
  filters?: TableFilters,
  columns?: string[],
  count?: "exact"
) {
  if (!supabase) {
    throw new Error("DatabaseOfflineError: Supabase credentials are not configured.");
  }
  if (!(table in TABLE_COLUMNS)) {
    throw new Error(`Table not allowed: ${table}`);
  }

  const validatedFilters = validateFilters(table, filters);
  const { factoryId, role, userId } = validateUser(user, table);
  const selectedColumns = columns ?? TABLE_COLUMNS[table];

  if (!selectedColumns.length) {
    throw new Error("At least one column must be selected.");
  }
  const allowedColSet = new Set(TABLE_COLUMNS[table]);
  for (const col of selectedColumns) {
    if (!allowedColSet.has(col)) {
      throw new Error("Unauthorized column selection.");
    }
  }

  let query = supabase
    .from(table)
    .select(selectedColumns.join(","), count ? { count } : undefined);

  if (factoryId !== null) {
    query = query.eq("factory_id", factoryId);
  } else if (!(role === "SUPER_ADMIN" && user.factory_scope === "GLOBAL")) {
    throw new Error("PermissionError: Unscoped database query is not authorized.");
  }

  if (user.query_scope === "PERSONAL") {
    if (table === "incidents") {
      query = query.eq("reported_by_user_id", userId);
    } else if (
      role === "TECHNICIAN" &&
      (table === "maintenance_records" || table === "work_orders")
    ) {
      query = query.eq("technician_id", userId);
    } else {
      throw new Error("PermissionError: PERSONAL access is not supported for this table.");
    }
  } else if (user.query_scope === "GENERAL") {
    if (role === "TECHNICIAN" && !TECHNICIAN_ALLOWED_TABLES.has(table)) {
      throw new Error("PermissionError: Technician access denied.");
    }
    if (table === "notifications") {
      query = query.eq("recipient_user_id", userId);
    }
  } else {
    throw new Error("PermissionError: Invalid query scope.");
  }

  for (const [col, val] of Object.entries(validatedFilters)) {
    if (Array.isArray(val)) {
      query = query.in(col, val);
    } else {
      query = query.eq(col, val);
    }
  }

  return query;
}

export async function queryFactoryTable(
  user: AuthenticatedUser,
  table: string,
  filters?: TableFilters,
  limit = 100,
  offset = 0,
  columns?: string[]
): Promise<Record<string, unknown>[]> {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 100, MAX_PAGE_SIZE));
  const safeOffset = Math.max(0, Number(offset) || 0);

  const query = buildAuthorizedQuery(user, table, filters, columns);
  const { data, error } = await query.range(safeOffset, safeOffset + safeLimit - 1);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as Record<string, unknown>[];
}

export async function getAllAuthorizedRecords(
  user: AuthenticatedUser,
  table: string,
  filters?: TableFilters,
  pageSize = DEFAULT_PAGE_SIZE,
  columns?: string[]
): Promise<Record<string, unknown>[]> {
  const safePageSize = Math.max(1, Math.min(Number(pageSize) || DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE));
  const allRecords: Record<string, unknown>[] = [];
  let offset = 0;

  while (true) {
    const page = await queryFactoryTable(user, table, filters, safePageSize, offset, columns);
    allRecords.push(...page);
    if (page.length < safePageSize) break;
    offset += safePageSize;
  }

  return allRecords;
}

export async function getAuthorizedCount(
  user: AuthenticatedUser,
  table: string,
  filters?: TableFilters
): Promise<number> {
  const primaryKey = PRIMARY_KEY_COLUMN[table];
  if (!primaryKey) {
    throw new Error(`Primary count column missing for ${table}.`);
  }
  const query = buildAuthorizedQuery(user, table, filters, [primaryKey], "exact");
  const { count, error } = await query.limit(1);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function queryPaginatedListing(
  user: AuthenticatedUser,
  table: string,
  filters?: TableFilters,
  limit?: number,
  offset = 0
): Promise<{
  total_authorized_records: number;
  returned_records_count: number;
  is_limited: boolean;
  records: Record<string, unknown>[];
}> {
  const effectiveLimit = limit ?? DEFAULT_LIMITS[table] ?? DEFAULT_LIST_LIMIT;
  const safeLimit = Math.max(1, Math.min(Number(effectiveLimit) || DEFAULT_LIST_LIMIT, MAX_LIST_LIMIT));
  const safeOffset = Math.max(0, Number(offset) || 0);

  const totalCount = await getAuthorizedCount(user, table, filters);
  const columns = LISTING_COLUMNS[table];
  let query = buildAuthorizedQuery(user, table, filters, columns);

  const orderCol = RECENT_ORDER_COLUMN[table];
  if (orderCol) {
    query = query.order(orderCol, { ascending: false });
  }

  const { data, error } = await query.range(safeOffset, safeOffset + safeLimit - 1);
  if (error) throw new Error(error.message);

  const records = (data ?? []) as unknown as Record<string, unknown>[];
  return {
    total_authorized_records: totalCount,
    returned_records_count: records.length,
    is_limited: safeOffset + records.length < totalCount,
    records,
  };
}

export async function getMachineCount(user: AuthenticatedUser): Promise<number> {
  return getAuthorizedCount(user, "machines");
}

export async function getMachineDetails(
  user: AuthenticatedUser,
  machineId: string
): Promise<Record<string, unknown> | null> {
  const normalized = machineId.trim().toUpperCase();
  const records = await queryFactoryTable(
    user,
    "machines",
    { machine_id: normalized },
    1
  );
  return records[0] ?? null;
}

function safeNumber(value: unknown): number {
  if (value === null || value === undefined) return 0;
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

export async function getProductionSummary(
  user: AuthenticatedUser,
  filters?: TableFilters
): Promise<Record<string, unknown>> {
  const summaryColumns = [
    "production_id",
    "planned_units",
    "actual_units",
    "good_units",
    "defect_units",
    "downtime_minutes",
    "oee_percent",
    "actual_cycle_time_seconds",
  ];

  const records = await getAllAuthorizedRecords(
    user,
    "production_records",
    filters,
    DEFAULT_PAGE_SIZE,
    summaryColumns
  );

  const numericFields = [
    "planned_units",
    "actual_units",
    "good_units",
    "defect_units",
    "downtime_minutes",
  ];

  const summary: Record<string, unknown> = {
    total_records: records.length,
  };

  for (const field of numericFields) {
    summary[field] = records.reduce((acc, r) => acc + safeNumber(r[field]), 0);
  }

  const oeeValues = records
    .filter((r) => r.oee_percent !== null && r.oee_percent !== undefined)
    .map((r) => safeNumber(r.oee_percent));

  const cycleValues = records
    .filter(
      (r) =>
        r.actual_cycle_time_seconds !== null &&
        r.actual_cycle_time_seconds !== undefined
    )
    .map((r) => safeNumber(r.actual_cycle_time_seconds));

  summary.average_oee_percent = oeeValues.length
    ? Number((oeeValues.reduce((a, b) => a + b, 0) / oeeValues.length).toFixed(2))
    : null;

  summary.average_cycle_time_seconds = cycleValues.length
    ? Number(
        (cycleValues.reduce((a, b) => a + b, 0) / cycleValues.length).toFixed(2)
      )
    : null;

  summary.data_scope =
    "All records returned by paginated authorized database queries.";

  return summary;
}

export function isSupabaseConnected(): boolean {
  return supabase !== null;
}
