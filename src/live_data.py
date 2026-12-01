from src.supabase_client import supabase
from src.permissions import authorize_table_access


# ============================================================
# 1. DATABASE CONFIGURATION
# ============================================================

TABLE_COLUMNS = {
    "machines": [
        "machine_id", "machine_name", "status", "health_score",
        "temperature_c", "vibration_mms", "pressure_bar",
        "speed_rpm", "oee", "factory_id"
    ],

    "production_records": [
        "production_id", "machine_id", "date", "shift",
        "planned_units", "actual_units", "good_units",
        "defect_units", "downtime_minutes",
        "actual_cycle_time_seconds", "oee_percent", "factory_id"
    ],

    "incidents": [
        "incident_id", "machine_id", "machine_name",
        "incident_type", "severity", "failure_category",
        "problem_description", "root_cause", "action_taken",
        "downtime_minutes", "defect_units",
        "technician_id", "technician_name",
        "reported_by", "reported_by_user_id",
        "status", "reported_at", "resolved_at", "factory_id"
    ],

    "maintenance_records": [
        "maintenance_id", "machine_id", "machine_name",
        "maintenance_type", "priority", "status",
        "technician_id", "technician_name",
        "failure_category", "problem_description",
        "root_cause", "action_taken",
        "start_time", "end_time", "duration_minutes",
        "downtime_minutes", "factory_id"
    ],

    "work_orders": [
        "work_order_id", "machine_id", "machine_name",
        "maintenance_id", "incident_id", "production_id",
        "work_order_type", "priority", "status",
        "technician_id", "technician_name",
        "failure_category", "problem_description",
        "root_cause", "action_taken",
        "start_time", "end_time", "duration_minutes",
        "downtime_minutes", "factory_id"
    ],

    "spare_parts": [
        "part_number", "name", "category", "stock_quantity",
        "min_reorder_level", "unit_cost_usd", "supplier",
        "location_bin", "machine_compatibility", "factory_id"
    ],

    "notifications": [
        "recipient_user_id", "recipient_role", "factory_id",
        "title", "message", "notification_type", "priority",
        "related_module", "related_record_id",
        "target_path", "is_read", "created_at"
    ],

    "data_quality_metrics": [
        "sensor_name", "machine_id", "uptime_percentage",
        "data_completeness_pct", "latency_ms",
        "anomalies_detected", "status", "last_sync",
        "factory_id"
    ],

    "sops": [
        "sop_id", "title", "machine_type", "category",
        "version", "last_updated", "author", "steps",
        "safety_precautions", "target_audience", "factory_id"
    ]
}


# Columns used for lightweight listing responses.
# These are intentionally smaller than TABLE_COLUMNS.

LISTING_COLUMNS = {
    "machines": [
        "machine_id", "machine_name", "status",
        "health_score", "temperature_c", "vibration_mms",
        "oee", "factory_id"
    ],

    "production_records": [
        "production_id", "machine_id", "date", "shift",
        "planned_units", "actual_units", "good_units",
        "defect_units", "downtime_minutes",
        "oee_percent", "factory_id"
    ],

    "incidents": [
        "incident_id", "machine_id", "machine_name",
        "incident_type", "severity", "failure_category",
        "problem_description", "status",
        "technician_id", "technician_name",
        "reported_by", "reported_by_user_id",
        "reported_at", "resolved_at", "factory_id"
    ],

    "maintenance_records": [
        "maintenance_id", "machine_id", "machine_name",
        "maintenance_type", "priority", "status",
        "technician_id", "technician_name",
        "problem_description", "action_taken",
        "start_time", "end_time", "duration_minutes",
        "factory_id"
    ],

    "work_orders": [
        "work_order_id", "machine_id", "machine_name",
        "work_order_type", "priority", "status",
        "technician_id", "technician_name",
        "problem_description", "action_taken",
        "start_time", "end_time", "duration_minutes",
        "factory_id"
    ],

    "spare_parts": [
        "part_number", "name", "category",
        "stock_quantity", "min_reorder_level",
        "supplier", "machine_compatibility", "factory_id"
    ],

    "notifications": [
        "recipient_user_id", "recipient_role",
        "title", "message", "notification_type",
        "priority", "related_module",
        "related_record_id", "is_read",
        "created_at", "factory_id"
    ],

    "data_quality_metrics": [
        "sensor_name", "machine_id",
        "uptime_percentage", "data_completeness_pct",
        "latency_ms", "anomalies_detected",
        "status", "last_sync", "factory_id"
    ],

    "sops": [
        "sop_id", "title", "machine_type", "category",
        "version", "last_updated", "author",
        "steps", "safety_precautions",
        "target_audience", "factory_id"
    ]
}


PRIMARY_KEY_COLUMN = {
    "machines": "machine_id",
    "production_records": "production_id",
    "incidents": "incident_id",
    "maintenance_records": "maintenance_id",
    "work_orders": "work_order_id",
    "spare_parts": "part_number",
    "notifications": "related_record_id",
    "data_quality_metrics": "sensor_name",
    "sops": "sop_id"
}


RECENT_ORDER_COLUMN = {
    "machines": "machine_id",
    "production_records": "date",
    "incidents": "reported_at",
    "maintenance_records": "start_time",
    "work_orders": "start_time",
    "spare_parts": "part_number",
    "notifications": "created_at",
    "data_quality_metrics": "last_sync",
    "sops": "last_updated"
}


# ============================================================
# 2. FILTER CONFIGURATION
# ============================================================

ALLOWED_FILTERS = {
    "machines": [
        "machine_id", "status", "machine_name"
    ],

    "production_records": [
        "machine_id", "date", "shift"
    ],

    "incidents": [
        "incident_id", "machine_id", "status",
        "severity", "incident_type"
    ],

    "maintenance_records": [
        "maintenance_id", "machine_id", "status",
        "priority", "maintenance_type"
    ],

    "work_orders": [
        "work_order_id", "machine_id", "status",
        "priority", "work_order_type"
    ],

    "spare_parts": [
        "part_number", "category"
    ],

    "notifications": [
        "is_read", "priority", "notification_type"
    ],

    "data_quality_metrics": [
        "machine_id", "status", "sensor_name"
    ],

    "sops": [
        "sop_id", "category", "machine_type"
    ]
}


OPEN_WORK_ORDER_STATUSES = [
    "Open",
    "Pending",
    "Pending Parts",
    "Scheduled",
    "In Progress"
]

UNRESOLVED_INCIDENT_STATUSES = [
    "Investigating"
]


TECHNICIAN_ALLOWED_TABLES = {
    "machines",
    "incidents",
    "maintenance_records",
    "work_orders",
    "notifications",
    "sops"
}


# ============================================================
# 3. PAGINATION AND PAYLOAD CONFIGURATION
# ============================================================

DEFAULT_LIST_LIMIT = 15
MAX_LIST_LIMIT = 25

MACHINE_LIST_LIMIT = 25
SPARE_PARTS_LIST_LIMIT = 25

DEFAULT_PAGE_SIZE = 500
MAX_PAGE_SIZE = 1000

# Compatibility aliases for pipeline implementations.
DEFAULT_LIMIT = DEFAULT_LIST_LIMIT
MACHINE_LIMIT = MACHINE_LIST_LIMIT
SPARE_PARTS_LIMIT = SPARE_PARTS_LIST_LIMIT
MAX_SAFE_RECORDS = MAX_LIST_LIMIT

DEFAULT_LIMITS = {
    "machines": MACHINE_LIST_LIMIT,
    "spare_parts": SPARE_PARTS_LIST_LIMIT,
    "production_records": DEFAULT_LIST_LIMIT,
    "incidents": DEFAULT_LIST_LIMIT,
    "maintenance_records": DEFAULT_LIST_LIMIT,
    "work_orders": DEFAULT_LIST_LIMIT,
    "notifications": DEFAULT_LIST_LIMIT,
    "data_quality_metrics": DEFAULT_LIST_LIMIT,
    "sops": DEFAULT_LIST_LIMIT
}


# ============================================================
# 4. USER AUTHORIZATION
# ============================================================

def _validate_user(user, table):
    """
    Validate authenticated identity, role, table permissions,
    factory scope and query scope.
    """

    if not isinstance(user, dict):
        raise PermissionError("Invalid user context.")

    role = user.get("role")
    user_id = user.get("user_id")
    factory_scope = user.get("factory_scope")
    query_scope = user.get("query_scope")

    if not isinstance(role, str) or not role:
        raise PermissionError("Invalid role.")

    if not isinstance(user_id, str) or not user_id.strip():
        raise PermissionError("Invalid user identity.")

    if query_scope not in {"GENERAL", "PERSONAL"}:
        raise PermissionError("Invalid query scope.")

    # Validate role and table access.
    factory_id = authorize_table_access(user, table)

    # Super Admin authorization.
    if role == "SUPER_ADMIN":

        if factory_scope == "GLOBAL":

            if factory_id is not None:
                raise PermissionError(
                    "GLOBAL context must not contain a factory ID."
                )

        elif factory_scope == "SINGLE_FACTORY":

            if not isinstance(factory_id, str) or not factory_id.strip():
                raise PermissionError(
                    "SINGLE_FACTORY context requires a factory ID."
                )

        else:
            raise PermissionError("Invalid Super Admin factory scope.")

    # Other roles must have a single factory assignment.
    else:

        if factory_scope != "SINGLE_FACTORY":
            raise PermissionError(
                "Non-Super-Admin users require SINGLE_FACTORY scope."
            )

        if not isinstance(factory_id, str) or not factory_id.strip():
            raise PermissionError("Factory assignment required.")

    # Technician-specific table permissions.
    if role == "TECHNICIAN":

        if table not in TECHNICIAN_ALLOWED_TABLES:
            raise PermissionError(
                "Technicians cannot access this table."
            )

    return factory_id, role, user_id


# ============================================================
# 5. FILTER VALIDATION
# ============================================================

def _validate_filters(table, filters):
    """Validate filters against the table-specific allowlist."""

    if filters is None:
        return {}

    if not isinstance(filters, dict):
        raise ValueError("Filters must be a dictionary.")

    allowed = ALLOWED_FILTERS.get(table, [])

    for column, value in filters.items():

        if column not in allowed:
            raise ValueError(
                f"Filtering by '{column}' is not allowed."
            )

        if isinstance(value, (list, tuple, set)):

            if not value:
                raise ValueError(
                    f"Filter values for '{column}' cannot be empty."
                )

    return filters


# ============================================================
# 6. AUTHORIZED DATABASE QUERY BUILDER
# ============================================================

def _build_authorized_query(
    user,
    table,
    filters=None,
    columns=None,
    count=None
):
    """
    Build a Supabase query with mandatory authorization filters.

    GENERAL:
        Factory-wide access to role-permitted records.

    PERSONAL incidents:
        Exact reported_by_user_id matching.

    PERSONAL technician maintenance/work orders:
        Exact technician_id matching.

    GLOBAL Super Admin:
        No factory filter, only when explicitly authorized.
    """

    if table not in TABLE_COLUMNS:
        raise ValueError(f"Table not allowed: {table}")

    filters = _validate_filters(table, filters)

    factory_id, role, user_id = _validate_user(user, table)

    selected_columns = columns or TABLE_COLUMNS[table]

    # Prevent arbitrary column selection.
    if not isinstance(selected_columns, (list, tuple)):
        raise ValueError("Invalid selected columns.")

    if not selected_columns:
        raise ValueError("At least one column must be selected.")

    if not set(selected_columns).issubset(set(TABLE_COLUMNS[table])):
        raise ValueError("Unauthorized column selection.")

    query = supabase.table(table).select(
    ",".join(selected_columns),
    count=count
)

    # --------------------------------------------------------
    # FACTORY SCOPE
    # --------------------------------------------------------

    if factory_id is not None:

        query = query.eq("factory_id", factory_id)

    elif not (
        role == "SUPER_ADMIN"
        and user.get("factory_scope") == "GLOBAL"
    ):

        raise PermissionError(
            "Unscoped database query is not authorized."
        )

    # --------------------------------------------------------
    # PERSONAL / GENERAL QUERY SCOPE
    # --------------------------------------------------------

    query_scope = user.get("query_scope")

    if query_scope == "PERSONAL":

        if table == "incidents":

            query = query.eq(
                "reported_by_user_id",
                user_id
            )

        elif (
            role == "TECHNICIAN"
            and table in {"maintenance_records", "work_orders"}
        ):

            query = query.eq(
                "technician_id",
                user_id
            )

        else:

            raise PermissionError(
                "PERSONAL access is not supported for this table."
            )

    elif query_scope == "GENERAL":

        if role == "TECHNICIAN":

            if table not in TECHNICIAN_ALLOWED_TABLES:
                raise PermissionError(
                    "Technician access denied."
                )

        # Notifications are always recipient-specific.
        if table == "notifications":

            query = query.eq(
                "recipient_user_id",
                user_id
            )

    else:

        raise PermissionError("Invalid query scope.")

    # --------------------------------------------------------
    # ADDITIONAL USER-REQUESTED FILTERS
    # --------------------------------------------------------

    for column, value in filters.items():

        if isinstance(value, (list, tuple, set)):

            query = query.in_(
                column,
                list(value)
            )

        else:

            query = query.eq(
                column,
                value
            )

    return query


# ============================================================
# 7. BASIC PAGINATED DATABASE ACCESS
# ============================================================

def query_factory_table(
    user,
    table,
    filters=None,
    limit=100,
    offset=0,
    columns=None
):
    """Fetch authorized records with bounded pagination."""

    try:
        limit = int(limit)
        offset = int(offset)

    except (TypeError, ValueError):
        raise ValueError("Invalid pagination values.")

    limit = max(1, min(limit, MAX_PAGE_SIZE))
    offset = max(0, offset)

    query = _build_authorized_query(
        user=user,
        table=table,
        filters=filters,
        columns=columns
    )

    response = query.range(
        offset,
        offset + limit - 1
    ).execute()

    return response.data or []


def get_all_authorized_records(
    user,
    table,
    filters=None,
    page_size=DEFAULT_PAGE_SIZE,
    columns=None
):
    """
    Retrieve all accessible records using pagination.

    Authorization is reapplied on every page.
    """

    try:
        page_size = int(page_size)

    except (TypeError, ValueError):
        raise ValueError("Invalid page size.")

    page_size = max(1, min(page_size, MAX_PAGE_SIZE))

    all_records = []
    offset = 0

    while True:

        page = query_factory_table(
            user=user,
            table=table,
            filters=filters,
            limit=page_size,
            offset=offset,
            columns=columns
        )

        all_records.extend(page)

        if len(page) < page_size:
            break

        offset += page_size

    return all_records
# ============================# ============================================================
# 8. EXACT AUTHORIZED RECORD COUNT
# ============================================================

def get_authorized_count(user, table, filters=None):
    """
    Return the exact number of authorized records using
    Supabase/PostgREST exact count.
    """

    if table not in TABLE_COLUMNS:
        raise ValueError(f"Table not allowed: {table}")

    filters = _validate_filters(table, filters)

    primary_key = PRIMARY_KEY_COLUMN.get(table)

    if not primary_key:
        raise ValueError(
            f"Primary count column missing for {table}."
        )

    query = _build_authorized_query(
        user=user,
        table=table,
        filters=filters,
        columns=[primary_key],
        count="exact"
    )

    response = query.limit(1).execute()

    return response.count or 0
# ============================================================
# 9. OPTIMIZED PAGINATED LISTING
# ============================================================

def query_paginated_listing(
    user,
    table,
    filters=None,
    limit=None,
    offset=0
):
    """
    Return a lightweight listing response.

    Output:
    {
        "total_authorized_records": int,
        "returned_records_count": int,
        "is_limited": bool,
        "records": [...]
    }
    """

    if table not in TABLE_COLUMNS:
        raise ValueError(f"Table not allowed: {table}")

    filters = _validate_filters(table, filters)

    if limit is None:
        limit = DEFAULT_LIMITS.get(
            table,
            DEFAULT_LIST_LIMIT
        )

    try:
        limit = int(limit)
        offset = int(offset)

    except (TypeError, ValueError):
        raise ValueError("Invalid pagination values.")

    limit = max(1, min(limit, MAX_LIST_LIMIT))
    offset = max(0, offset)

    # Exact count of authorized records.
    total_count = get_authorized_count(
        user=user,
        table=table,
        filters=filters
    )

    # Lightweight selected columns.
    columns = LISTING_COLUMNS[table]

    query = _build_authorized_query(
        user=user,
        table=table,
        filters=filters,
        columns=columns
    )

    # Order recent records first.
    order_column = RECENT_ORDER_COLUMN.get(table)

    if order_column:
        query = query.order(
            order_column,
            desc=True
        )

    response = query.range(
        offset,
        offset + limit - 1
    ).execute()

    records = response.data or []

    returned_count = len(records)

    return {
        "total_authorized_records": total_count,
        "returned_records_count": returned_count,
        "is_limited": (offset + returned_count) < total_count,
        "records": records
    }


# ============================================================
# 10. MACHINE DATA
# ============================================================

def get_machine_count(user):

    return get_authorized_count(
        user,
        "machines"
    )


def get_machine_details(user, machine_id):

    machine_id = str(machine_id).strip().upper()

    records = query_factory_table(
        user=user,
        table="machines",
        filters={"machine_id": machine_id},
        limit=1
    )

    return records[0] if records else None


def get_all_machines(user, limit=100):

    return query_factory_table(
        user=user,
        table="machines",
        limit=limit
    )


# ============================================================
# 11. PRODUCTION DATA
# ============================================================

def get_production_records(user, filters=None, limit=100):

    return query_factory_table(
        user=user,
        table="production_records",
        filters=filters,
        limit=limit
    )


def _safe_number(value):

    if value is None:
        return 0

    try:
        return float(value)

    except (TypeError, ValueError):
        return 0


def get_production_summary(user, filters=None):
    """
    Calculate totals from all authorized production records.

    Only required numeric columns are downloaded.
    """

    summary_columns = [
        "production_id",
        "planned_units",
        "actual_units",
        "good_units",
        "defect_units",
        "downtime_minutes",
        "oee_percent",
        "actual_cycle_time_seconds"
    ]

    records = get_all_authorized_records(
        user=user,
        table="production_records",
        filters=filters,
        columns=summary_columns
    )

    numeric_fields = [
        "planned_units",
        "actual_units",
        "good_units",
        "defect_units",
        "downtime_minutes"
    ]

    summary = {
        "total_records": len(records)
    }

    for field in numeric_fields:

        summary[field] = sum(
            _safe_number(record.get(field))
            for record in records
        )

    oee_values = [
        _safe_number(record.get("oee_percent"))
        for record in records
        if record.get("oee_percent") is not None
    ]

    cycle_values = [
        _safe_number(record.get("actual_cycle_time_seconds"))
        for record in records
        if record.get("actual_cycle_time_seconds") is not None
    ]

    summary["average_oee_percent"] = (
        round(sum(oee_values) / len(oee_values), 2)
        if oee_values else None
    )

    summary["average_cycle_time_seconds"] = (
        round(sum(cycle_values) / len(cycle_values), 2)
        if cycle_values else None
    )

    summary["data_scope"] = (
        "All records returned by paginated authorized database queries."
    )

    return summary


# ============================================================
# 12. INCIDENT DATA
# ============================================================

def get_incidents(user, filters=None, limit=100):

    return query_factory_table(
        user=user,
        table="incidents",
        filters=filters,
        limit=limit
    )


def get_my_incidents(user, limit=100):
    """
    Retrieve incidents reported by the authenticated user.

    The signed JWT must already contain query_scope=PERSONAL.

    This function never changes the authenticated user's scope.
    Historical incidents with NULL reporter IDs are not attributed
    to any user.
    """

    if not isinstance(user, dict):
        raise PermissionError("Invalid user context.")

    if user.get("query_scope") != "PERSONAL":
        raise PermissionError(
            "Personal incident access requires PERSONAL query scope."
        )

    return query_factory_table(
        user=user,
        table="incidents",
        limit=limit
    )


def get_unresolved_incidents(user, limit=200):

    return query_factory_table(
        user=user,
        table="incidents",
        filters={
            "status": UNRESOLVED_INCIDENT_STATUSES
        },
        limit=limit
    )


def get_unresolved_incident_count(user):

    return get_authorized_count(
        user=user,
        table="incidents",
        filters={
            "status": UNRESOLVED_INCIDENT_STATUSES
        }
    )


# ============================================================
# 13. MAINTENANCE DATA
# ============================================================

def get_maintenance_records(user, filters=None, limit=100):

    return query_factory_table(
        user=user,
        table="maintenance_records",
        filters=filters,
        limit=limit
    )


# ============================================================
# 14. WORK ORDER DATA
# ============================================================

def get_work_orders(user, filters=None, limit=100):

    return query_factory_table(
        user=user,
        table="work_orders",
        filters=filters,
        limit=limit
    )


def get_open_work_orders(user, limit=200):

    return query_factory_table(
        user=user,
        table="work_orders",
        filters={
            "status": OPEN_WORK_ORDER_STATUSES
        },
        limit=limit
    )


def get_all_open_work_orders(user):

    return get_all_authorized_records(
        user=user,
        table="work_orders",
        filters={
            "status": OPEN_WORK_ORDER_STATUSES
        }
    )


def get_open_work_order_count(user):

    return get_authorized_count(
        user=user,
        table="work_orders",
        filters={
            "status": OPEN_WORK_ORDER_STATUSES
        }
    )


# ============================================================
# 15. SPARE PARTS
# ============================================================

def get_spare_parts(user, filters=None, limit=100):

    return query_factory_table(
        user=user,
        table="spare_parts",
        filters=filters,
        limit=limit
    )


# ============================================================
# 16. NOTIFICATIONS
# ============================================================

def get_notifications(user, filters=None, limit=100):

    return query_factory_table(
        user=user,
        table="notifications",
        filters=filters,
        limit=limit
    )


# ============================================================
# 17. DATA QUALITY
# ============================================================

def get_data_quality_metrics(user, filters=None, limit=100):

    return query_factory_table(
        user=user,
        table="data_quality_metrics",
        filters=filters,
        limit=limit
    )


# ============================================================
# 18. SOP DATA
# ============================================================

def get_sops(user, filters=None, limit=100):

    return query_factory_table(
        user=user,
        table="sops",
        filters=filters,
        limit=limit
    )