
from app.db.database import get_db_connection

try:
    with get_db_connection() as conn:
        cur = conn.cursor()

        cur.execute("SELECT current_database()")
        print("Connected database:", cur.fetchone()[0])

        cur.execute("SELECT * FROM jobs")
        print("\nJobs:")
        for row in cur.fetchall():
            print(row)

        cur.execute("SELECT * FROM job_skills")
        print("\nJob Skills:")
        for row in cur.fetchall():
            print(row)

        cur.close()

except Exception as error:
    print("Database error:", error)
