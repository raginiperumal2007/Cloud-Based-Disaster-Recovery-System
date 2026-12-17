from backup_module import backup_history


def create_backup(user_id, original_file_id, original_file_name, drive):
    backup_id = backup_history.add_backup(user_id, original_file_id, original_file_name)
    try:
        backup_history.update_backup_status(backup_id, "in_progress")
        backup_name = "BACKUP_" + original_file_name
        backup_file_id = drive.copy_file(original_file_id, backup_name)
        backup_history.update_backup_status(
            backup_id, "completed", backup_file_id=backup_file_id
        )
    except Exception as error:
        backup_history.update_backup_status(
            backup_id, "failed", error_message=str(error)
        )
    return backup_history.get_backup(backup_id, user_id)