from backup_module.backup_history import init_db, get_restores_for_user
from backup_module.backup import FakeDrive
from backup_module.backup_service import create_backup
from backup_module.restore import restore_backup

init_db()
drive = FakeDrive()

backup = create_backup("user_A", "FAKE_ORIGINAL_1", "report.pdf", drive)
print("BACKUP:", backup["status"], backup["backup_file_id"])

restored = restore_backup(backup["id"], "user_A", drive)
print("RESTORE:", restored)

print("User B tries:", restore_backup(backup["id"], "user_B", drive))
print("Restore history:", len(get_restores_for_user("user_A")), "row(s)")