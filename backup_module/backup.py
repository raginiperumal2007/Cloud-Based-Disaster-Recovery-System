import os
import uuid

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
from googleapiclient.discovery import build

SCOPES = ["https://www.googleapis.com/auth/drive"]
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CREDENTIALS_FILE = os.path.join(BASE_DIR, "credentials.json")
TOKEN_FILE = os.path.join(BASE_DIR, "token.json")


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


class RealDrive:
    """Real Google Drive. copy_file makes a separate copy with a new ID."""

    def __init__(self):
        self.service = build("drive", "v3", credentials=self._get_credentials())

    def _get_credentials(self):
        creds = None
        if os.path.exists(TOKEN_FILE):
            creds = Credentials.from_authorized_user_file(TOKEN_FILE, SCOPES)
        if not creds or not creds.valid:
            if creds and creds.expired and creds.refresh_token:
                creds.refresh(Request())
            else:
                flow = InstalledAppFlow.from_client_secrets_file(
                    CREDENTIALS_FILE, SCOPES
                )
                creds = flow.run_local_server(port=0)
            with open(TOKEN_FILE, "w") as token:
                token.write(creds.to_json())
        return creds

    def copy_file(self, file_id, new_name):
        copied = (
            self.service.files()
            .copy(fileId=file_id, body={"name": new_name}, fields="id")
            .execute()
        )
        return copied["id"]