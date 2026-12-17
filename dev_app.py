from flask import Flask

from backup_module.backup_history import init_db
from backup_module.backup_routes import backup_bp, pages_bp

app = Flask(__name__)
app.register_blueprint(backup_bp)
app.register_blueprint(pages_bp)
init_db()

if __name__ == "__main__":
    app.run(debug=True)