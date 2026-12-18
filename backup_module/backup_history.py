import os
import sqlite3
from datetime import datetime

DB_PATH = os.path.join(os.path.dirname(__file__), "backup.db")


def get_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def now():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def init_db():
    with get_connection() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS backups (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                original_file_id TEXT NOT NULL,
                original_file_name TEXT,
                backup_file_id TEXT,
                status TEXT NOT NULL DEFAULT 'pending',
                error_message TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS restores (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                backup_id INTEGER NOT NULL,
                user_id TEXT NOT NULL,
                restored_file_id TEXT,
                restored_file_name TEXT,
                status TEXT NOT NULL DEFAULT 'pending',
                error_message TEXT,
                created_at TEXT NOT NULL
            )
        """)


def add_backup(user_id, original_file_id, original_file_name):
    with get_connection() as conn:
        cursor = conn.execute(
            """INSERT INTO backups
               (user_id, original_file_id, original_file_name,
                status, created_at, updated_at)
               VALUES (?, ?, ?, 'pending', ?, ?)""",
            (user_id, original_file_id, original_file_name, now(), now()),
        )
        return cursor.lastrowid


def update_backup_status(backup_id, status, backup_file_id=None, error_message=None):
    with get_connection() as conn:
        conn.execute(
            """UPDATE backups
               SET status = ?,
                   backup_file_id = COALESCE(?, backup_file_id),
                   error_message = ?,
                   updated_at = ?
               WHERE id = ?""",
            (status, backup_file_id, error_message, now(), backup_id),
        )


def get_backups_for_user(user_id):
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM backups WHERE user_id = ? ORDER BY id DESC",
            (user_id,),
        ).fetchall()
        return [dict(row) for row in rows]


def get_backup(backup_id, user_id):
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM backups WHERE id = ? AND user_id = ?",
            (backup_id, user_id),
        ).fetchone()
        return dict(row) if row else None


def add_restore(backup_id, user_id, restored_file_name):
    with get_connection() as conn:
        cursor = conn.execute(
            """INSERT INTO restores
               (backup_id, user_id, restored_file_name, status, created_at)
               VALUES (?, ?, ?, 'pending', ?)""",
            (backup_id, user_id, restored_file_name, now()),
        )
        return cursor.lastrowid


def update_restore(restore_id, status, restored_file_id=None, error_message=None):
    with get_connection() as conn:
        conn.execute(
            """UPDATE restores
               SET status = ?,
                   restored_file_id = COALESCE(?, restored_file_id),
                   error_message = ?
               WHERE id = ?""",
            (status, restored_file_id, error_message, restore_id),
        )


def get_restore(restore_id, user_id):
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM restores WHERE id = ? AND user_id = ?",
            (restore_id, user_id),
        ).fetchone()
        return dict(row) if row else None


def get_restores_for_user(user_id):
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM restores WHERE user_id = ? ORDER BY id DESC",
            (user_id,),
        ).fetchall()
        return [dict(row) for row in rows]