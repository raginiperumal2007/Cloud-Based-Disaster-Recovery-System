from backup_module.backup_history import (
    init_db, add_backup, update_backup_status,
    get_backups_for_user, get_backup,
)

init_db()

id1 = add_backup("user_A", "FAKE_ORIGINAL_1", "report.pdf")
id2 = add_backup("user_B", "FAKE_ORIGINAL_2", "photo.jpg")

update_backup_status(id1, "completed", backup_file_id="FAKE_BACKUP_1")
update_backup_status(id2, "failed", error_message="Drive not reachable")

print("User A backups:", get_backups_for_user("user_A"))
print("User B backups:", get_backups_for_user("user_B"))
print("A tries to open B's backup:", get_backup(id2, "user_A"))