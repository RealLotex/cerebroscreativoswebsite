-- Solo se configura desde la cuenta del titular y requiere volver a validar la clave.
CREATE TABLE IF NOT EXISTS transfer_settings(
  id INTEGER PRIMARY KEY CHECK(id=1),
  destination TEXT NOT NULL CHECK(length(destination) BETWEEN 6 AND 22),
  holder TEXT NOT NULL CHECK(length(holder) BETWEEN 1 AND 100),
  bank TEXT NOT NULL CHECK(length(bank) BETWEEN 1 AND 70),
  revision INTEGER NOT NULL DEFAULT 1,
  updated INTEGER NOT NULL DEFAULT (unixepoch())
);
