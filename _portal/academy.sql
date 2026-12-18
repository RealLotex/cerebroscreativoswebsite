-- Migración aditiva. Solo un operador de D1 puede habilitar al titular.
CREATE TABLE IF NOT EXISTS owners(
  person TEXT PRIMARY KEY NOT NULL REFERENCES people(id)
);
CREATE TRIGGER IF NOT EXISTS owner_only BEFORE INSERT ON owners BEGIN
  SELECT CASE WHEN (SELECT role FROM people WHERE id=NEW.person) IS NOT 'colaborador' THEN RAISE(ABORT,'Titular inválido') END;
END;
CREATE TABLE IF NOT EXISTS materials(
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
  group_id TEXT NOT NULL REFERENCES groups_cc(id),
  author TEXT NOT NULL REFERENCES people(id),
  kind TEXT NOT NULL CHECK(kind IN ('Material','Grabación','Tarea','Aviso')),
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 110),
  body TEXT NOT NULL CHECK(length(body)<=1200),
  link TEXT NOT NULL DEFAULT '',
  due TEXT CHECK(date(due) IS due),
  created INTEGER NOT NULL DEFAULT (unixepoch()),
  visible INTEGER NOT NULL DEFAULT 1 CHECK(visible IN (0,1))
);
CREATE INDEX IF NOT EXISTS library ON materials(group_id,visible,created);
CREATE UNIQUE INDEX IF NOT EXISTS resource_once ON materials(group_id,kind,title,body,link) WHERE visible=1;
CREATE TABLE IF NOT EXISTS work(
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
  task TEXT NOT NULL REFERENCES materials(id),
  enrollment TEXT NOT NULL REFERENCES enrollments(id),
  body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 1200),
  link TEXT NOT NULL DEFAULT '',
  submitted INTEGER NOT NULL DEFAULT (unixepoch()),
  feedback TEXT CHECK(length(feedback) BETWEEN 1 AND 1200),
  result TEXT CHECK(result IN ('Para revisar','Aprobada')),
  reviewer TEXT REFERENCES people(id),
  UNIQUE(task,enrollment)
);
CREATE INDEX IF NOT EXISTS work_member ON work(enrollment);
CREATE TABLE IF NOT EXISTS dues(
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(16)))),
  enrollment TEXT NOT NULL REFERENCES enrollments(id),
  concept TEXT NOT NULL CHECK(length(concept) BETWEEN 1 AND 85),
  cents INTEGER NOT NULL CHECK(cents BETWEEN 1 AND 99999999999),
  due TEXT NOT NULL CHECK(date(due) IS due),
  instructions TEXT NOT NULL DEFAULT '' CHECK(length(instructions)<=400),
  pay_link TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'Pendiente' CHECK(state IN ('Pendiente','En revisión','Pagada','Anulada')),
  reference TEXT CHECK(length(reference) BETWEEN 1 AND 160),
  reported INTEGER,
  paid INTEGER,
  resolution TEXT,
  created INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE UNIQUE INDEX IF NOT EXISTS unique_dues ON dues(enrollment,concept,due) WHERE state<>'Anulada';
CREATE INDEX IF NOT EXISTS dues_due ON dues(state,due);
CREATE TABLE IF NOT EXISTS proofs(
  charge TEXT PRIMARY KEY NOT NULL REFERENCES dues(id) ON DELETE CASCADE,
  mime TEXT NOT NULL CHECK(mime IN ('image/jpeg','image/png','application/pdf')),
  data BLOB NOT NULL CHECK(length(data) BETWEEN 20 AND 614400)
);
CREATE TABLE IF NOT EXISTS audit(
  id INTEGER PRIMARY KEY, at INTEGER NOT NULL DEFAULT (unixepoch()),
  actor TEXT NOT NULL REFERENCES people(id), action TEXT NOT NULL, target TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS new_resource AFTER INSERT ON materials BEGIN
  INSERT INTO outbox(person,event,source)
    SELECT DISTINCT person,'agenda','material/'||NEW.id FROM enrollments
    WHERE group_id=NEW.group_id AND active=1;
END;
CREATE TRIGGER IF NOT EXISTS new_work AFTER INSERT ON work BEGIN
  INSERT INTO outbox(person,event,source)
    SELECT teacher,'solicitud','trabajo/'||NEW.id FROM groups_cc WHERE teacher IS NOT NULL AND
    id=(SELECT group_id FROM materials WHERE id=NEW.task);
END;
CREATE TRIGGER IF NOT EXISTS new_review AFTER UPDATE OF result ON work WHEN NEW.result IS NOT NULL BEGIN
  INSERT INTO outbox(person,event,source)
    SELECT person,'respuesta','trabajo/'||NEW.id FROM enrollments WHERE id=NEW.enrollment;
END;
CREATE TRIGGER IF NOT EXISTS updated_work AFTER UPDATE OF submitted ON work WHEN NEW.result IS NULL BEGIN
  INSERT INTO outbox(person,event,source)
    SELECT teacher,'solicitud','trabajo/'||NEW.id FROM groups_cc WHERE teacher IS NOT NULL AND
    id=(SELECT group_id FROM materials WHERE id=NEW.task);
END;
CREATE TRIGGER IF NOT EXISTS new_charge AFTER INSERT ON dues BEGIN
  INSERT INTO outbox(person,event,source)
    SELECT person,'agenda','cuota/'||NEW.id FROM enrollments WHERE id=NEW.enrollment;
END;
CREATE TRIGGER IF NOT EXISTS paid_charge AFTER UPDATE OF state ON dues WHEN NEW.state<>OLD.state AND NEW.state<>'En revisión' BEGIN
  INSERT INTO outbox(person,event,source)
    SELECT person,'respuesta','cuota/'||NEW.id FROM enrollments WHERE id=NEW.enrollment;
END;
CREATE TRIGGER IF NOT EXISTS report_charge AFTER UPDATE OF state ON dues WHEN NEW.state='En revisión' AND OLD.state='Pendiente' BEGIN
  INSERT INTO outbox(person,event,source) SELECT person,'solicitud','pago/'||NEW.id FROM owners;
END;
CREATE TRIGGER IF NOT EXISTS no_teacher AFTER INSERT ON requests WHEN
  (SELECT teacher FROM groups_cc WHERE id=(SELECT group_id FROM enrollments WHERE id=NEW.enrollment)) IS NULL OR NEW.kind='Certificado'
BEGIN
  INSERT INTO outbox(person,event,source) SELECT person,'solicitud',NEW.id FROM owners;
END;
CREATE TRIGGER IF NOT EXISTS enrollment_mail AFTER INSERT ON enrollments BEGIN
  INSERT INTO outbox(person,event,source) VALUES(NEW.person,'agenda','curso/'||NEW.id);
  INSERT INTO outbox(person,event,source)
    SELECT teacher,'agenda','curso/'||NEW.id FROM groups_cc WHERE id=NEW.group_id AND teacher IS NOT NULL;
END;
CREATE TRIGGER IF NOT EXISTS group_mail AFTER UPDATE OF schedule,room,classroom,teacher ON groups_cc BEGIN
  INSERT INTO outbox(person,event,source)
    SELECT DISTINCT person,'agenda','grupo/'||NEW.id FROM enrollments WHERE group_id=NEW.id AND active=1;
END;
CREATE TRIGGER IF NOT EXISTS reset_inactive AFTER UPDATE OF active ON people WHEN NEW.active=0 BEGIN
  UPDATE people SET login_hash=NULL WHERE id=NEW.id;
END;
