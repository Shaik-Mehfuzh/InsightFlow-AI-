import re
import duckdb
from typing import Tuple

FORBIDDEN_KEYWORDS = [
    "DROP", "DELETE", "UPDATE", "INSERT", "ALTER", "CREATE", "ATTACH",
    "DETACH", "PRAGMA", "VACUUM", "REPLACE", "TRUNCATE", "COPY", "EXPORT",
    "IMPORT", "CALL", "EXEC"
]


def validate_readonly_sql(raw_sql: str, allowed_table: str, max_rows: int = 500) -> Tuple[bool, str, str]:
    """Validate that generated SQL is a single read-only SELECT/WITH query targeting allowed_table."""
    if not raw_sql or not raw_sql.strip():
        return False, "", "SQL query is empty."

    cleaned = re.sub(r"/\*[\s\S]*?\*/", " ", raw_sql)
    cleaned = re.sub(r"--[^\r\n]*", " ", cleaned).strip()
    if cleaned.endswith(";"):
        cleaned = cleaned[:-1].strip()

    without_strings = re.sub(r"'([^']|'')*'", "''", cleaned)
    if ";" in without_strings:
        return False, "", "Multiple SQL statements are prohibited."

    if not re.match(r"^(SELECT|WITH)\b", without_strings, flags=re.IGNORECASE):
        return False, "", "Only read-only SELECT or WITH queries are permitted."

    for kw in FORBIDDEN_KEYWORDS:
        if re.search(rf"\b{kw}\b", without_strings, flags=re.IGNORECASE):
            return False, "", f"Forbidden SQL keyword detected: {kw}"

    from_tables = re.findall(r"\b(?:FROM|JOIN)\s+([a-zA-Z_\"][a-zA-Z0-9_\"]*)", without_strings, flags=re.IGNORECASE)
    cte_names = {m.lower() for m in re.findall(r"\bWITH\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+AS\b", without_strings, flags=re.IGNORECASE)}
    if not from_tables:
        return False, "", f"Query must reference '{allowed_table}'."

    for tbl in from_tables:
        t_clean = tbl.strip('"').lower()
        if t_clean != allowed_table.lower() and t_clean not in cte_names:
            return False, "", f"Unauthorized table reference '{t_clean}'."

    limit_match = re.search(r"\bLIMIT\s+(\d+)\b", without_strings, flags=re.IGNORECASE)
    if limit_match:
        if int(limit_match.group(1)) > max_rows:
            cleaned = re.sub(r"\bLIMIT\s+\d+\b", f"LIMIT {max_rows}", cleaned, flags=re.IGNORECASE)
    else:
        cleaned = f"{cleaned} LIMIT {max_rows}"

    return True, cleaned, "Validated read-only SELECT query."


def execute_duckdb_readonly(conn: duckdb.DuckDBPyConnection, sql: str, allowed_table: str):
    valid, safe_sql, reason = validate_readonly_sql(sql, allowed_table)
    if not valid:
        raise ValueError(reason)
    df = conn.execute(safe_sql).fetchdf()
    return safe_sql, df.columns.tolist(), df.to_dict(orient="records")
