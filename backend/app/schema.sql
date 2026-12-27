CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('student', 'admin')),
    college TEXT,
    class_name TEXT,
    avatar TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS leave_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    scene TEXT,
    reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 5 AND 500),
    start_at TEXT NOT NULL,
    end_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected')),
    submit_at TEXT NOT NULL,
    reviewer_id INTEGER,
    review_comment TEXT,
    reviewed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (student_id) REFERENCES users (id),
    FOREIGN KEY (reviewer_id) REFERENCES users (id),
    CHECK (end_at > start_at),
    CHECK (
        (status = 'pending' AND reviewer_id IS NULL AND review_comment IS NULL AND reviewed_at IS NULL)
        OR
        (status IN ('approved', 'rejected') AND reviewer_id IS NOT NULL
            AND review_comment IS NOT NULL AND reviewed_at IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_requests_student_created
    ON leave_requests (student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_requests_status_created
    ON leave_requests (status, created_at ASC);
