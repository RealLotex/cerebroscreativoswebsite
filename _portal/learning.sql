-- Una práctica opcional por material o grabación. Cada estudiante lleva su avance.
CREATE TABLE IF NOT EXISTS practice(
  material TEXT PRIMARY KEY NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  question TEXT NOT NULL CHECK(length(question) BETWEEN 1 AND 250),
  a TEXT NOT NULL CHECK(length(a) BETWEEN 1 AND 140),
  b TEXT NOT NULL CHECK(length(b) BETWEEN 1 AND 140),
  c TEXT NOT NULL CHECK(length(c) BETWEEN 1 AND 140),
  answer TEXT NOT NULL CHECK(answer IN ('a','b','c')),
  hint TEXT NOT NULL CHECK(length(hint) BETWEEN 1 AND 320)
);
CREATE TABLE IF NOT EXISTS progress(
  enrollment TEXT NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
  material TEXT NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0),
  completed INTEGER CHECK(completed>0),
  PRIMARY KEY(enrollment,material)
);
CREATE INDEX IF NOT EXISTS progress_item ON progress(material);
CREATE INDEX IF NOT EXISTS upcoming_lessons ON lessons(starts,group_id);
CREATE INDEX IF NOT EXISTS enrollments_owner ON enrollments(person,active);
CREATE INDEX IF NOT EXISTS materials_group ON materials(group_id,visible);
CREATE INDEX IF NOT EXISTS dues_enrollment ON dues(enrollment);
CREATE INDEX IF NOT EXISTS requests_pending ON requests(reply,created);
