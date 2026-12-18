CREATE TABLE IF NOT EXISTS activations (
  person TEXT PRIMARY KEY NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  digest TEXT NOT NULL CHECK(length(digest)=64),
  expires INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS remove_code AFTER UPDATE OF active,email,login_hash ON people BEGIN
  DELETE FROM activations WHERE person=NEW.id;
END;
CREATE UNIQUE INDEX IF NOT EXISTS single_invitation ON outbox(person) WHERE status IN ('pendiente','enviando') AND event IN ('alta','clave');
CREATE TABLE IF NOT EXISTS reminders(
  category TEXT NOT NULL,
  item TEXT NOT NULL,
  person TEXT NOT NULL REFERENCES people(id),
  PRIMARY KEY(category,item,person)
);
CREATE TRIGGER IF NOT EXISTS enqueue_reminder AFTER INSERT ON reminders BEGIN
  INSERT INTO outbox(person,event,source) VALUES(NEW.person,'agenda',NEW.category||'/'||NEW.item);
END;
