import uuid


class FakeDrive:
    """Pretend Google Drive for testing. Nothing is really uploaded."""

    def __init__(self):
        self.files = {"FAKE_ORIGINAL_1": "report.pdf"}

    def copy_file(self, file_id, new_name):
        if file_id not in self.files:
            raise FileNotFoundError("File not found in Drive: " + file_id)
        new_id = "FAKE_BACKUP_" + uuid.uuid4().hex[:6]
        self.files[new_id] = new_name
        return new_id