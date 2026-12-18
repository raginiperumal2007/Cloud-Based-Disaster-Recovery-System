from backup_module import backup_history


def restore_backup(backup_id, user_id, drive):
    backup = backup_history.get_backup(backup_id, user_id)
    if backup is None:
        return {"error": "Backup not found"}
    if backup["status"] != "completed" or not backup["backup_file_id"]:
        return {"error": "Only completed backups can be restored"}

    restored_name = "RESTORED_" + backup["original_file_name"]
    restore_id = backup_history.add_restore(backup_id, user_id, restored_name)
    try:
        backup_history.update_restore(restore_id, "in_progress")
        new_file_id = drive.copy_file(backup["backup_file_id"], restored_name)
        backup_history.update_restore(
            restore_id, "completed", restored_file_id=new_file_id
        )
    except Exception as error:
        backup_history.update_restore(restore_id, "failed", error_message=str(error))
    return backup_history.get_restore(restore_id, user_id)