from backup_module.backup_history import init_db
from backup_module.backup import FakeDrive
from backup_module.backup_service import create_backup

init_db()
drive = FakeDrive()

good = create_backup("user_A", "FAKE_ORIGINAL_1", "report.pdf", drive)
print("GOOD BACKUP:", good)

bad = create_backup("user_A", "WRONG_ID", "missing.pdf", drive)
print("BAD BACKUP:", bad)

print("Original and backup IDs different?",
      good["original_file_id"] != good["backup_file_id"])