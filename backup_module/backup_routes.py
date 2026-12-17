from flask import Blueprint, jsonify, request

from backup_module import backup_history, backup_service
from backup_module.backup import FakeDrive

backup_bp = Blueprint("backup", __name__, url_prefix="/api")
drive = FakeDrive()


def get_current_user_id():
    # TEMPORARY: replace with Member 1's login later
    return request.headers.get("X-Test-User", "user_A")


@backup_bp.route("/backups", methods=["POST"])
def create_backup_route():
    data = request.get_json(silent=True) or {}
    file_id = data.get("file_id")
    file_name = data.get("file_name")
    if not file_id or not file_name:
        return jsonify({"error": "file_id and file_name are required"}), 400

    backup = backup_service.create_backup(
        get_current_user_id(), file_id, file_name, drive
    )
    status_code = 201 if backup["status"] == "completed" else 500
    return jsonify(backup), status_code


@backup_bp.route("/backups", methods=["GET"])
def list_backups_route():
    return jsonify(backup_history.get_backups_for_user(get_current_user_id()))


@backup_bp.route("/backups/<int:backup_id>", methods=["GET"])
def get_backup_route(backup_id):
    backup = backup_history.get_backup(backup_id, get_current_user_id())
    if backup is None:
        return jsonify({"error": "Backup not found"}), 404
    return jsonify(backup)