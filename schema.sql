-- 用户表
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nickname TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  avatar_url TEXT DEFAULT '',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 申请表（含保人机制）
CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  applicant_id INTEGER NOT NULL,
  applicant_name TEXT NOT NULL,
  guarantor_id INTEGER,
  guarantor_name TEXT DEFAULT '',
  reason TEXT DEFAULT '',
  status TEXT DEFAULT 'pending_guarantor',
  guarantor_confirmed_at DATETIME,
  reviewed_at DATETIME,
  reviewer_id INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 通知表
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT DEFAULT '',
  related_id INTEGER,
  is_read INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 身份登记表
CREATE TABLE IF NOT EXISTS member_registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  nickname TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT '外门弟子',
  title TEXT DEFAULT '',
  bio TEXT DEFAULT '',
  status TEXT DEFAULT 'pending',
  reviewer_id INTEGER,
  reviewed_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 创建索引
CREATE INDEX IF NOT EXISTS idx_users_nickname ON users(nickname);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_applications_applicant ON applications(applicant_id);
CREATE INDEX IF NOT EXISTS idx_applications_guarantor ON applications(guarantor_id);
CREATE INDEX IF NOT EXISTS idx_member_reg_user ON member_registrations(user_id);
CREATE INDEX IF NOT EXISTS idx_member_reg_status ON member_registrations(status);

-- 注册审核与首页公开的身份登记相互独立。重复执行本文件不会更改已审核的状态。
CREATE TABLE IF NOT EXISTS account_reviews (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  position TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'rejected', 'revoked')),
  reviewed_at DATETIME
);
CREATE INDEX IF NOT EXISTS idx_review_status ON account_reviews(status, user_id);

-- 升级旧站时保留原有用户的登录资格。
INSERT OR IGNORE INTO account_reviews(user_id, position, status, reviewed_at)
SELECT u.id, COALESCE((
  SELECT role FROM member_registrations
  WHERE user_id = u.id AND status = 'approved' ORDER BY id DESC LIMIT 1
), '未填写'), 'approved', u.created_at FROM users u;

CREATE TABLE IF NOT EXISTS registration_settings (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  auto_approve INTEGER NOT NULL CHECK(auto_approve IN (0, 1))
);
INSERT OR IGNORE INTO registration_settings VALUES (1, 0);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  scope TEXT NOT NULL CHECK(scope IN ('member', 'admin')),
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  CHECK((scope = 'member' AND user_id IS NOT NULL) OR (scope = 'admin' AND user_id IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS auth_limits (
  bucket TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_limits_expiry ON auth_limits(expires_at);
