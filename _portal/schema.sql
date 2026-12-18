-- La administración se realiza únicamente mediante Cloudflare D1.
CREATE TABLE IF NOT EXISTS people (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
  email TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK(email=lower(trim(email)) AND length(email) BETWEEN 5 AND 254 AND email LIKE '%_@_%._%'),
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 90),
  role TEXT NOT NULL CHECK(role IN ('cliente','colaborador')),
  phone TEXT NOT NULL DEFAULT '' CHECK(length(phone)<=30),
  login_hash TEXT CHECK(length(login_hash)=64),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  notices INTEGER NOT NULL DEFAULT 1 CHECK(notices IN (0,1)),
  created INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE TABLE IF NOT EXISTS sessions (
  digest TEXT PRIMARY KEY NOT NULL,
  person TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_exp ON sessions(expires);
CREATE INDEX IF NOT EXISTS sessions_owner ON sessions(person);
CREATE TABLE IF NOT EXISTS limits (
  bucket TEXT PRIMARY KEY NOT NULL, hits INTEGER NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS limits_exp ON limits(expires);
CREATE TABLE IF NOT EXISTS groups_cc (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
  course TEXT NOT NULL CHECK(length(trim(course)) BETWEEN 1 AND 110),
  schedule TEXT NOT NULL DEFAULT '' CHECK(length(schedule)<=115),
  teacher TEXT REFERENCES people(id),
  room TEXT NOT NULL DEFAULT '' CHECK(room='' OR room LIKE 'https://%'),
  classroom TEXT NOT NULL DEFAULT '' CHECK(classroom='' OR classroom LIKE 'https://%')
);
CREATE INDEX IF NOT EXISTS groups_teacher ON groups_cc(teacher);
CREATE TABLE IF NOT EXISTS enrollments (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
  person TEXT NOT NULL REFERENCES people(id),
  group_id TEXT NOT NULL REFERENCES groups_cc(id),
  student TEXT NOT NULL CHECK(length(trim(student)) BETWEEN 1 AND 90),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  UNIQUE(person,group_id,student)
);
CREATE INDEX IF NOT EXISTS enrollments_group ON enrollments(group_id);
CREATE TABLE IF NOT EXISTS lessons (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
  group_id TEXT NOT NULL REFERENCES groups_cc(id),
  starts TEXT NOT NULL CHECK(strftime('%Y-%m-%dT%H:%M',starts) IS starts),
  topic TEXT NOT NULL DEFAULT '' CHECK(length(topic)<=100),
  state TEXT NOT NULL DEFAULT 'programada' CHECK(state IN ('programada','suspendida')),
  UNIQUE(group_id,starts)
);
CREATE TABLE IF NOT EXISTS attendance (
  lesson TEXT NOT NULL REFERENCES lessons(id),
  enrollment TEXT NOT NULL REFERENCES enrollments(id),
  state TEXT NOT NULL CHECK(state IN ('presente','ausente','justificada')),
  recorded_by TEXT NOT NULL REFERENCES people(id),
  PRIMARY KEY(lesson,enrollment)
);
CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
  enrollment TEXT NOT NULL REFERENCES enrollments(id),
  kind TEXT NOT NULL CHECK(kind IN ('Ausencia','Recuperar clase','Certificado','Consulta')),
  message TEXT NOT NULL CHECK(length(trim(message)) BETWEEN 2 AND 500),
  reply TEXT CHECK(length(trim(reply)) BETWEEN 2 AND 500),
  answered_by TEXT REFERENCES people(id),
  created INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS requests_owner ON requests(enrollment,created);
CREATE UNIQUE INDEX IF NOT EXISTS pending_request ON requests(enrollment,kind,message) WHERE reply IS NULL;
CREATE TABLE IF NOT EXISTS awards (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
  enrollment TEXT NOT NULL REFERENCES enrollments(id),
  student TEXT NOT NULL CHECK(length(trim(student)) BETWEEN 1 AND 90),
  course TEXT NOT NULL CHECK(length(trim(course)) BETWEEN 1 AND 110),
  title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 88),
  issued TEXT NOT NULL DEFAULT (date('now','-3 hours')) CHECK(date(issued) IS issued),
  revoked INTEGER NOT NULL DEFAULT 0 CHECK(revoked IN (0,1))
);
CREATE UNIQUE INDEX IF NOT EXISTS issued_once ON awards(enrollment,title) WHERE revoked=0;
CREATE TABLE IF NOT EXISTS outbox (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
  person TEXT NOT NULL REFERENCES people(id),
  event TEXT NOT NULL CHECK(event IN ('alta','clave','certificado','solicitud','respuesta','agenda')),
  source TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendiente' CHECK(status IN ('pendiente','enviando','enviado','revisar','cancelado')),
  created INTEGER NOT NULL DEFAULT (unixepoch()),
  claimed INTEGER, receipt TEXT
);
CREATE INDEX IF NOT EXISTS mail_queue ON outbox(status,created);
CREATE INDEX IF NOT EXISTS mail_target ON outbox(person,status);
CREATE TRIGGER IF NOT EXISTS welcome AFTER INSERT ON people WHEN NEW.active=1 BEGIN
  INSERT INTO outbox(person,event,source) VALUES(NEW.id,'alta',NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS invalidate AFTER UPDATE OF active,login_hash,role,email ON people BEGIN
  DELETE FROM sessions WHERE person=NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS cancel_mail AFTER UPDATE OF notices,active,email ON people BEGIN
  UPDATE outbox SET status='cancelado' WHERE person=NEW.id AND status='pendiente'
    AND (NEW.active=0 OR OLD.email<>NEW.email OR (NEW.notices=0 AND event NOT IN ('alta','clave')));
END;
CREATE TRIGGER IF NOT EXISTS check_teacher BEFORE INSERT ON groups_cc WHEN NEW.teacher IS NOT NULL BEGIN
  SELECT CASE WHEN (SELECT role FROM people WHERE id=NEW.teacher) IS NOT 'colaborador' THEN RAISE(ABORT,'Docente inválido') END;
END;
CREATE TRIGGER IF NOT EXISTS check_change BEFORE UPDATE OF teacher ON groups_cc WHEN NEW.teacher IS NOT NULL BEGIN
  SELECT CASE WHEN (SELECT role FROM people WHERE id=NEW.teacher) IS NOT 'colaborador' THEN RAISE(ABORT,'Docente inválido') END;
END;
CREATE TRIGGER IF NOT EXISTS check_owner BEFORE INSERT ON enrollments BEGIN
  SELECT CASE WHEN (SELECT role FROM people WHERE id=NEW.person) IS NOT 'cliente' THEN RAISE(ABORT,'Titular inválido') END;
END;
CREATE TRIGGER IF NOT EXISTS issued_mail AFTER INSERT ON awards WHEN NEW.revoked=0 BEGIN
  INSERT INTO outbox(person,event,source) SELECT person,'certificado',NEW.id FROM enrollments WHERE id=NEW.enrollment;
END;
CREATE TRIGGER IF NOT EXISTS cancel_revoked AFTER UPDATE OF revoked ON awards WHEN NEW.revoked=1 BEGIN
  UPDATE outbox SET status='cancelado' WHERE event='certificado' AND source=NEW.id AND status='pendiente';
END;
CREATE TRIGGER IF NOT EXISTS request_mail AFTER INSERT ON requests BEGIN
  INSERT INTO outbox(person,event,source)
    SELECT g.teacher,'solicitud',NEW.id FROM groups_cc g JOIN enrollments e ON g.id=e.group_id
    WHERE e.id=NEW.enrollment AND g.teacher IS NOT NULL;
END;
CREATE TRIGGER IF NOT EXISTS reply_mail AFTER UPDATE OF reply ON requests WHEN OLD.reply IS NULL AND NEW.reply IS NOT NULL BEGIN
  INSERT INTO outbox(person,event,source) SELECT person,'respuesta',NEW.id FROM enrollments WHERE id=NEW.enrollment;
END;
CREATE TRIGGER IF NOT EXISTS agenda_mail AFTER INSERT ON lessons BEGIN
  INSERT INTO outbox(person,event,source) SELECT DISTINCT person,'agenda',NEW.id FROM enrollments
    WHERE group_id=NEW.group_id AND active=1;
END;
CREATE TRIGGER IF NOT EXISTS agenda_update AFTER UPDATE OF starts,state ON lessons WHEN OLD.starts<>NEW.starts OR OLD.state<>NEW.state BEGIN
  INSERT INTO outbox(person,event,source) SELECT DISTINCT person,'agenda',NEW.id FROM enrollments
    WHERE group_id=NEW.group_id AND active=1;
END;
CREATE TRIGGER IF NOT EXISTS honor_preferences AFTER INSERT ON outbox WHEN NOT EXISTS (
  SELECT 1 FROM people WHERE id=NEW.person AND active=1 AND (notices=1 OR NEW.event IN ('alta','clave'))
) BEGIN
  UPDATE outbox SET status='cancelado' WHERE id=NEW.id;
END;
