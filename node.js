"use strict";

require("dotenv").config();

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const session = require("express-session");
const helmet = require("helmet");

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const DB_FILE = path.join(DATA_DIR, "sarana.sqlite");
const PORT = Number(process.env.PORT) || 3000;
const CATEGORIES = ["Dakwah", "Pendidikan", "Sosial", "Organisasi"];
const ROLES = ["admin", "petugas", "peminjam"];
const CONDITIONS = ["Sangat baik", "Baik", "Perlu perbaikan"];
const PURPOSES = [
  "Kegiatan dakwah dan pengajian",
  "Pendidikan dan perkaderan",
  "Sosial kemasyarakatan",
  "Organisasi Muhammadiyah",
];

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(DB_FILE);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'petugas', 'peminjam')),
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('Dakwah', 'Pendidikan', 'Sosial', 'Organisasi')),
    stock INTEGER NOT NULL CHECK (stock >= 0),
    available INTEGER NOT NULL CHECK (available >= 0 AND available <= stock),
    condition TEXT NOT NULL CHECK (condition IN ('Sangat baik', 'Baik', 'Perlu perbaikan')),
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS loans (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL REFERENCES items(id),
    user_id INTEGER NOT NULL REFERENCES users(id),
    borrower_name TEXT NOT NULL,
    purpose TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    requested_at TEXT NOT NULL DEFAULT (datetime('now')),
    due_date TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'queued', 'borrowed', 'returned', 'rejected')),
    condition_before TEXT,
    condition_after TEXT,
    approved_by INTEGER REFERENCES users(id),
    approved_at TEXT,
    returned_at TEXT
  );
  CREATE INDEX IF NOT EXISTS loans_item_status_idx ON loans(item_id, status, requested_at, id);
  CREATE INDEX IF NOT EXISTS loans_user_requested_idx ON loans(user_id, requested_at DESC);
  CREATE TABLE IF NOT EXISTS loan_events (
    id INTEGER PRIMARY KEY,
    loan_id INTEGER NOT NULL REFERENCES loans(id),
    actor_id INTEGER REFERENCES users(id),
    action TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    condition_before TEXT,
    condition_after TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS loan_events_loan_idx ON loan_events(loan_id, created_at DESC);
  CREATE TABLE IF NOT EXISTS sessions (
    sid TEXT PRIMARY KEY,
    sess TEXT NOT NULL,
    expires INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions(expires);
`);

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

class SQLiteSessionStore extends session.Store {
  get(sid, callback) {
    try {
      const record = db
        .prepare("SELECT sess, expires FROM sessions WHERE sid = ?")
        .get(sid);
      if (!record) return callback(null, null);
      if (record.expires <= Date.now()) {
        db.prepare("DELETE FROM sessions WHERE sid = ?").run(sid);
        return callback(null, null);
      }
      return callback(null, JSON.parse(record.sess));
    } catch (error) {
      return callback(error);
    }
  }

  set(sid, value, callback) {
    try {
      const cookieExpiry =
        value.cookie && value.cookie.expires
          ? new Date(value.cookie.expires).getTime()
          : Date.now() +
            (value.cookie && value.cookie.maxAge
              ? value.cookie.maxAge
              : 8 * 60 * 60 * 1000);
      db.prepare(
        `
        INSERT INTO sessions (sid, sess, expires) VALUES (?, ?, ?)
        ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expires = excluded.expires
      `,
      ).run(sid, JSON.stringify(value), cookieExpiry);
      if (callback) callback(null);
    } catch (error) {
      if (callback) callback(error);
    }
  }

  destroy(sid, callback) {
    try {
      db.prepare("DELETE FROM sessions WHERE sid = ?").run(sid);
      if (callback) callback(null);
    } catch (error) {
      if (callback) callback(error);
    }
  }

  touch(sid, value, callback) {
    this.set(sid, value, callback);
  }
}

function getSessionSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  let secret = db
    .prepare("SELECT value FROM app_meta WHERE key = 'session_secret'")
    .get();
  if (secret) return secret.value;
  secret = crypto.randomBytes(48).toString("hex");
  db.prepare(
    "INSERT INTO app_meta (key, value) VALUES ('session_secret', ?)",
  ).run(secret);
  return secret;
}

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    fullName: user.full_name,
    role: user.role,
  };
}

function requireAuth(req, res, next) {
  if (!req.session.userId)
    return next(new ApiError(401, "Silakan masuk terlebih dahulu."));
  const user = db
    .prepare(
      "SELECT id, username, full_name, role, active FROM users WHERE id = ?",
    )
    .get(req.session.userId);
  if (!user || !user.active) {
    req.session.destroy(() => {});
    return next(
      new ApiError(401, "Sesi tidak berlaku. Silakan masuk kembali."),
    );
  }
  req.user = user;
  return next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role))
      return next(
        new ApiError(
          403,
          "Akun ini tidak memiliki izin untuk tindakan tersebut.",
        ),
      );
    return next();
  };
}

function validText(value, maxLength) {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.trim().length <= maxLength
  );
}

function validUsername(value) {
  return typeof value === "string" && /^[a-zA-Z0-9._-]{3,32}$/.test(value);
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

function itemIcon(category) {
  return (
    { Dakwah: "📚", Pendidikan: "🎓", Sosial: "🤝", Organisasi: "📦" }[
      category
    ] || "📦"
  );
}

function logEvent(loanId, actorId, action, note, before, after) {
  db.prepare(
    `
    INSERT INTO loan_events (loan_id, actor_id, action, note, condition_before, condition_after)
    VALUES (?, ?, ?, ?, ?, ?)
  `,
  ).run(
    loanId,
    actorId || null,
    action,
    note || "",
    before || null,
    after || null,
  );
}

function effectiveAvailability(itemId, itemAvailable) {
  const pending = db
    .prepare(
      "SELECT COALESCE(SUM(quantity), 0) AS quantity FROM loans WHERE item_id = ? AND status = 'pending'",
    )
    .get(itemId);
  return itemAvailable - pending.quantity;
}

function promoteQueue(itemId, actorId) {
  const item = db
    .prepare("SELECT available FROM items WHERE id = ?")
    .get(itemId);
  if (!item) return 0;
  let effective = effectiveAvailability(itemId, item.available);
  let promoted = 0;
  const waiting = db
    .prepare(
      "SELECT id, quantity FROM loans WHERE item_id = ? AND status = 'queued' ORDER BY requested_at, id",
    )
    .all(itemId);
  for (const loan of waiting) {
    if (loan.quantity > effective) break;
    db.prepare(
      "UPDATE loans SET status = 'pending' WHERE id = ? AND status = 'queued'",
    ).run(loan.id);
    logEvent(
      loan.id,
      actorId,
      "queue-promoted",
      "Giliran tersedia; menunggu persetujuan petugas.",
    );
    effective -= loan.quantity;
    promoted += 1;
  }
  return promoted;
}

function loanView(row) {
  return {
    id: row.id,
    itemId: row.item_id,
    itemName: row.item_name,
    itemCode: row.item_code,
    borrowerName: row.borrower_name,
    username: row.username,
    purpose: row.purpose,
    quantity: row.quantity,
    requestedAt: row.requested_at,
    dueDate: row.due_date,
    status: row.status,
    conditionBefore: row.condition_before,
    conditionAfter: row.condition_after,
    approvedAt: row.approved_at,
    returnedAt: row.returned_at,
  };
}

function logIn(req, userId) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) return reject(error);
      req.session.userId = userId;
      return req.session.save((saveError) =>
        saveError ? reject(saveError) : resolve(),
      );
    });
  });
}

const app = express();
app.disable("x-powered-by");
app.use(helmet());
app.use(express.json({ limit: "32kb" }));
app.use(
  session({
    name: "sarana.sid",
    secret: getSessionSecret(),
    store: new SQLiteSessionStore(),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      maxAge: 8 * 60 * 60 * 1000,
    },
  }),
);

const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Terlalu banyak percobaan. Coba lagi beberapa saat." },
});

app.get("/", (req, res) => res.sendFile(path.join(ROOT, "index.html")));
app.get("/style.css", (req, res) => res.sendFile(path.join(ROOT, "style.css")));
app.get("/script.js", (req, res) => res.sendFile(path.join(ROOT, "script.js")));
app.get("/api/health", (req, res) => res.json({ status: "ok" }));

app.post("/api/auth/login", authRateLimit, async (req, res, next) => {
  try {
    const username =
      typeof req.body.username === "string"
        ? req.body.username.trim().toLowerCase()
        : "";
    const password =
      typeof req.body.password === "string" ? req.body.password : "";
    if (!username || !password)
      throw new ApiError(400, "Nama pengguna dan kata sandi wajib diisi.");
    const user = db
      .prepare("SELECT * FROM users WHERE username = ? AND active = 1")
      .get(username);
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      throw new ApiError(401, "Nama pengguna atau kata sandi salah.");
    }
    await logIn(req, user.id);
    res.json({ user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/register", authRateLimit, async (req, res, next) => {
  try {
    const { fullName, username, password } = req.body;
    if (
      !validText(fullName, 80) ||
      !validUsername(username) ||
      typeof password !== "string" ||
      password.length < 10 ||
      password.length > 128
    ) {
      throw new ApiError(
        400,
        "Lengkapi nama, nama pengguna (3–32 karakter), dan kata sandi (10–128 karakter).",
      );
    }
    const normalizedUsername = username.toLowerCase();
    const passwordHash = await bcrypt.hash(password, 12);
    let result;
    try {
      result = db
        .prepare(
          "INSERT INTO users (username, full_name, password_hash, role) VALUES (?, ?, ?, 'peminjam')",
        )
        .run(normalizedUsername, fullName.trim(), passwordHash);
    } catch (error) {
      if (error.code === "SQLITE_CONSTRAINT_UNIQUE")
        throw new ApiError(409, "Nama pengguna sudah digunakan.");
      throw error;
    }
    const user = db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(result.lastInsertRowid);
    await logIn(req, user.id);
    res.status(201).json({ user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/logout", (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie("sarana.sid", {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
    });
    return res.json({ message: "Berhasil keluar." });
  });
});

app.get("/api/auth/me", (req, res) => {
  if (!req.session.userId) return res.json({ user: null });
  const user = db
    .prepare(
      "SELECT id, username, full_name, role, active FROM users WHERE id = ?",
    )
    .get(req.session.userId);
  if (!user || !user.active) {
    req.session.destroy((error) => {
      if (error)
        return res.status(500).json({ error: "Sesi tidak dapat dihapus." });
      return res.json({ user: null });
    });
    return;
  }
  return res.json({ user: publicUser(user) });
});

app.use("/api", requireAuth);

app.get("/api/dashboard", (req, res) => {
  const summary = db
    .prepare(
      `
    SELECT
      COALESCE(SUM(stock), 0) AS total_units,
      COALESCE(SUM(available), 0) AS available_units
    FROM items WHERE active = 1
  `,
    )
    .get();
  const borrowed = db
    .prepare(
      "SELECT COALESCE(SUM(quantity), 0) AS units FROM loans WHERE status = 'borrowed'",
    )
    .get().units;
  const queued = db
    .prepare("SELECT COUNT(*) AS count FROM loans WHERE status = 'queued'")
    .get().count;
  const pending = db
    .prepare("SELECT COUNT(*) AS count FROM loans WHERE status = 'pending'")
    .get().count;
  const overdue = db
    .prepare(
      "SELECT COUNT(*) AS count FROM loans WHERE status = 'borrowed' AND due_date < date('now')",
    )
    .get().count;
  const monthly = db
    .prepare(
      "SELECT COUNT(*) AS count FROM loans WHERE requested_at >= date('now', 'start of month')",
    )
    .get().count;
  const categories = db
    .prepare(
      `
    SELECT category AS name, COALESCE(SUM(stock), 0) AS units
    FROM items WHERE active = 1 GROUP BY category
  `,
    )
    .all();
  const allCategories = CATEGORIES.map(
    (name) =>
      categories.find((category) => category.name === name) || {
        name,
        units: 0,
      },
  );
  res.json({
    totalUnits: summary.total_units,
    availableUnits: summary.available_units,
    borrowedUnits: borrowed,
    queuedRequests: queued,
    pendingRequests: pending,
    overdueLoans: overdue,
    monthlyTransactions: monthly,
    categories: allCategories,
  });
});

app.get("/api/items", (req, res) => {
  const items = db
    .prepare(
      `
    SELECT id, code, name, category, stock, available, condition, created_at
    FROM items WHERE active = 1 ORDER BY id DESC
  `,
    )
    .all()
    .map((item) => ({ ...item, icon: itemIcon(item.category) }));
  res.json({ items });
});

app.post("/api/items", requireRole("admin", "petugas"), (req, res) => {
  const { name, category, condition } = req.body;
  const stock = Number(req.body.stock);
  if (
    !validText(name, 100) ||
    !CATEGORIES.includes(category) ||
    !CONDITIONS.includes(condition) ||
    !Number.isInteger(stock) ||
    stock < 0 ||
    stock > 9999
  ) {
    throw new ApiError(
      400,
      "Periksa nama, kategori, kondisi, dan jumlah stok barang.",
    );
  }
  const codeNumber = db
    .prepare("SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM items")
    .get().next_id;
  const code = `INV-${String(codeNumber).padStart(4, "0")}`;
  const result = db
    .prepare(
      `
    INSERT INTO items (code, name, category, stock, available, condition) VALUES (?, ?, ?, ?, ?, ?)
  `,
    )
    .run(code, name.trim(), category, stock, stock, condition);
  res
    .status(201)
    .json({
      item: db
        .prepare("SELECT * FROM items WHERE id = ?")
        .get(result.lastInsertRowid),
    });
});

app.put("/api/items/:id", requireRole("admin", "petugas"), (req, res) => {
  const id = Number(req.params.id);
  const item = db
    .prepare("SELECT * FROM items WHERE id = ? AND active = 1")
    .get(id);
  if (!item) throw new ApiError(404, "Barang tidak ditemukan.");
  const { name, category, condition } = req.body;
  const stock = Number(req.body.stock);
  if (
    !validText(name, 100) ||
    !CATEGORIES.includes(category) ||
    !CONDITIONS.includes(condition) ||
    !Number.isInteger(stock) ||
    stock < 0 ||
    stock > 9999
  ) {
    throw new ApiError(
      400,
      "Periksa nama, kategori, kondisi, dan jumlah stok barang.",
    );
  }
  const borrowedUnits = item.stock - item.available;
  if (stock < borrowedUnits)
    throw new ApiError(
      409,
      `Stok tidak dapat di bawah ${borrowedUnits} unit yang sedang dipinjam.`,
    );
  db.prepare(
    `
    UPDATE items SET name = ?, category = ?, stock = ?, available = ?, condition = ? WHERE id = ?
  `,
  ).run(name.trim(), category, stock, stock - borrowedUnits, condition, id);
  res.json({ item: db.prepare("SELECT * FROM items WHERE id = ?").get(id) });
});

app.delete("/api/items/:id", requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const item = db
    .prepare("SELECT id FROM items WHERE id = ? AND active = 1")
    .get(id);
  if (!item) throw new ApiError(404, "Barang tidak ditemukan.");
  const activeLoans = db
    .prepare(
      "SELECT COUNT(*) AS count FROM loans WHERE item_id = ? AND status IN ('pending', 'queued', 'borrowed')",
    )
    .get(id).count;
  if (activeLoans)
    throw new ApiError(
      409,
      "Barang memiliki pengajuan, antrean, atau peminjaman aktif dan belum dapat diarsipkan.",
    );
  db.prepare("UPDATE items SET active = 0 WHERE id = ?").run(id);
  res.json({ message: "Barang diarsipkan." });
});

app.post("/api/loans", (req, res) => {
  const itemId = Number(req.body.itemId);
  const quantity = Number(req.body.quantity);
  const { purpose, dueDate } = req.body;
  if (
    !Number.isInteger(itemId) ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 99 ||
    !PURPOSES.includes(purpose) ||
    !validDate(dueDate) ||
    dueDate < new Date().toISOString().slice(0, 10)
  ) {
    throw new ApiError(
      400,
      "Periksa barang, jumlah (1–99), tujuan kegiatan, dan tanggal pengembalian.",
    );
  }
  const item = db
    .prepare("SELECT * FROM items WHERE id = ? AND active = 1")
    .get(itemId);
  if (!item) throw new ApiError(404, "Barang tidak ditemukan.");
  if (quantity > item.stock)
    throw new ApiError(
      409,
      `Jumlah pengajuan melebihi stok total (${item.stock} unit).`,
    );
  const effective = effectiveAvailability(item.id, item.available);
  const hasWaitingQueue = db
    .prepare(
      "SELECT 1 FROM loans WHERE item_id = ? AND status = 'queued' LIMIT 1",
    )
    .get(item.id);
  const status =
    effective >= quantity && !hasWaitingQueue ? "pending" : "queued";
  const result = db
    .prepare(
      `
    INSERT INTO loans (item_id, user_id, borrower_name, purpose, quantity, due_date, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `,
    )
    .run(
      item.id,
      req.user.id,
      req.user.full_name,
      purpose,
      quantity,
      dueDate,
      status,
    );
  logEvent(
    result.lastInsertRowid,
    req.user.id,
    status === "queued" ? "queued" : "requested",
    status === "queued"
      ? "Stok tidak tersedia; masuk antrean FIFO."
      : "Pengajuan menunggu persetujuan.",
  );
  const loan = db
    .prepare(
      `
    SELECT l.*, i.name AS item_name, i.code AS item_code, u.username
    FROM loans l JOIN items i ON i.id = l.item_id JOIN users u ON u.id = l.user_id
    WHERE l.id = ?
  `,
    )
    .get(result.lastInsertRowid);
  res.status(201).json({ loan: loanView(loan) });
});

app.get("/api/loans", (req, res) => {
  const status = typeof req.query.status === "string" ? req.query.status : "";
  if (
    status &&
    !["pending", "queued", "borrowed", "returned", "rejected"].includes(status)
  ) {
    throw new ApiError(400, "Filter status tidak dikenali.");
  }
  const where = [];
  const parameters = [];
  if (req.user.role === "peminjam") {
    where.push("l.user_id = ?");
    parameters.push(req.user.id);
  }
  if (status) {
    where.push("l.status = ?");
    parameters.push(status);
  }
  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const loans = db
    .prepare(
      `
    SELECT l.*, i.name AS item_name, i.code AS item_code, u.username
    FROM loans l JOIN items i ON i.id = l.item_id JOIN users u ON u.id = l.user_id
    ${clause} ORDER BY l.requested_at DESC, l.id DESC LIMIT 500
  `,
    )
    .all(...parameters)
    .map(loanView);
  res.json({ loans });
});

app.get("/api/history", (req, res) => {
  const parameters = [];
  const where = req.user.role === "peminjam" ? "WHERE l.user_id = ?" : "";
  if (where) parameters.push(req.user.id);
  const events = db
    .prepare(
      `
    SELECT e.id, e.action, e.note, e.condition_before, e.condition_after, e.created_at,
      l.id AS loan_id, l.borrower_name, l.purpose, l.quantity, i.name AS item_name, i.code AS item_code,
      actor.full_name AS actor_name
    FROM loan_events e JOIN loans l ON l.id = e.loan_id JOIN items i ON i.id = l.item_id
      LEFT JOIN users actor ON actor.id = e.actor_id
    ${where} ORDER BY e.created_at DESC, e.id DESC LIMIT 500
  `,
    )
    .all(...parameters);
  res.json({ events });
});

app.post(
  "/api/loans/:id/approve",
  requireRole("admin", "petugas"),
  (req, res) => {
    const id = Number(req.params.id);
    const result = db.transaction(() => {
      const loan = db.prepare("SELECT * FROM loans WHERE id = ?").get(id);
      if (!loan) throw new ApiError(404, "Pengajuan tidak ditemukan.");
      if (loan.status !== "pending")
        throw new ApiError(
          409,
          "Hanya pengajuan yang menunggu persetujuan dapat disetujui.",
        );
      const firstPending = db
        .prepare(
          `
      SELECT id FROM loans WHERE item_id = ? AND status = 'pending' ORDER BY requested_at, id LIMIT 1
    `,
        )
        .get(loan.item_id);
      if (firstPending && firstPending.id !== loan.id) {
        throw new ApiError(
          409,
          "Setujui pengajuan barang yang lebih dahulu terlebih dahulu.",
        );
      }
      const item = db
        .prepare("SELECT * FROM items WHERE id = ? AND active = 1")
        .get(loan.item_id);
      if (!item || item.available < loan.quantity) {
        db.prepare("UPDATE loans SET status = 'queued' WHERE id = ?").run(id);
        logEvent(
          id,
          req.user.id,
          "queued",
          "Stok berubah sebelum persetujuan; dipindahkan ke antrean.",
        );
        return { queued: true };
      }
      db.prepare("UPDATE items SET available = available - ? WHERE id = ?").run(
        loan.quantity,
        item.id,
      );
      db.prepare(
        `
      UPDATE loans SET status = 'borrowed', condition_before = ?, approved_by = ?, approved_at = datetime('now')
      WHERE id = ?
    `,
      ).run(item.condition, req.user.id, id);
      logEvent(
        id,
        req.user.id,
        "approved",
        "Pengajuan disetujui dan barang dipinjam.",
        item.condition,
      );
      return { queued: false };
    })();
    if (result.queued)
      return res.json({
        status: "queued",
        message: "Stok berubah; pengajuan dipindahkan ke antrean.",
      });
    return res.json({ status: "borrowed", message: "Pengajuan disetujui." });
  },
);

app.post(
  "/api/loans/:id/reject",
  requireRole("admin", "petugas"),
  (req, res) => {
    const id = Number(req.params.id);
    const result = db.transaction(() => {
      const loan = db.prepare("SELECT * FROM loans WHERE id = ?").get(id);
      if (!loan) throw new ApiError(404, "Pengajuan tidak ditemukan.");
      if (!["pending", "queued"].includes(loan.status))
        throw new ApiError(
          409,
          "Transaksi ini tidak dapat ditolak pada status sekarang.",
        );
      const wasPending = loan.status === "pending";
      db.prepare("UPDATE loans SET status = 'rejected' WHERE id = ?").run(id);
      logEvent(id, req.user.id, "rejected", "Pengajuan ditolak oleh petugas.");
      const promoted = wasPending ? promoteQueue(loan.item_id, req.user.id) : 0;
      return { promoted };
    })();
    res.json({ message: "Pengajuan ditolak.", promoted: result.promoted });
  },
);

app.post(
  "/api/loans/:id/return",
  requireRole("admin", "petugas"),
  (req, res) => {
    const id = Number(req.params.id);
    const conditionAfter = req.body.conditionAfter;
    if (!CONDITIONS.includes(conditionAfter))
      throw new ApiError(400, "Pilih kondisi barang setelah digunakan.");
    const result = db.transaction(() => {
      const loan = db.prepare("SELECT * FROM loans WHERE id = ?").get(id);
      if (!loan) throw new ApiError(404, "Transaksi tidak ditemukan.");
      if (loan.status !== "borrowed")
        throw new ApiError(
          409,
          "Hanya barang yang sedang dipinjam yang dapat dikembalikan.",
        );
      const item = db
        .prepare("SELECT * FROM items WHERE id = ?")
        .get(loan.item_id);
      db.prepare(
        "UPDATE items SET available = available + ?, condition = ? WHERE id = ?",
      ).run(loan.quantity, conditionAfter, item.id);
      db.prepare(
        `
      UPDATE loans SET status = 'returned', condition_after = ?, returned_at = datetime('now')
      WHERE id = ?
    `,
      ).run(conditionAfter, id);
      logEvent(
        id,
        req.user.id,
        "returned",
        "Barang dikembalikan.",
        loan.condition_before || item.condition,
        conditionAfter,
      );
      const promoted = promoteQueue(item.id, req.user.id);
      return { promoted };
    })();
    res.json({ message: "Pengembalian dicatat.", promoted: result.promoted });
  },
);

app.get(
  "/api/reports/loans.csv",
  requireRole("admin", "petugas"),
  (req, res) => {
    const rows = db
      .prepare(
        `
    SELECT l.id, i.code, i.name, l.borrower_name, u.username, l.purpose, l.quantity,
      l.requested_at, l.due_date, l.status, l.condition_before, l.condition_after, l.approved_at, l.returned_at
    FROM loans l JOIN items i ON i.id = l.item_id JOIN users u ON u.id = l.user_id
    ORDER BY l.requested_at DESC, l.id DESC
  `,
      )
      .all();
    const headers = [
      "ID",
      "Kode Barang",
      "Nama Barang",
      "Peminjam",
      "Username",
      "Tujuan",
      "Jumlah",
      "Tanggal Pengajuan",
      "Rencana Kembali",
      "Status",
      "Kondisi Sebelum",
      "Kondisi Sesudah",
      "Disetujui Pada",
      "Dikembalikan Pada",
    ];
    const csvCell = (value) => {
      let text = String(value ?? "");
      if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const csv = [
      headers,
      ...rows.map((row) => [
        row.id,
        row.code,
        row.name,
        row.borrower_name,
        row.username,
        row.purpose,
        row.quantity,
        row.requested_at,
        row.due_date,
        row.status,
        row.condition_before,
        row.condition_after,
        row.approved_at,
        row.returned_at,
      ]),
    ]
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="laporan-peminjaman.csv"',
    );
    res.send(`\uFEFF${csv}`);
  },
);

app.get("/api/users", requireRole("admin"), (req, res) => {
  const users = db
    .prepare(
      "SELECT id, username, full_name AS fullName, role, active, created_at AS createdAt FROM users ORDER BY id",
    )
    .all();
  res.json({ users });
});

app.post("/api/users", requireRole("admin"), async (req, res) => {
  const { fullName, username, password, role } = req.body;
  if (
    !validText(fullName, 80) ||
    !validUsername(username) ||
    typeof password !== "string" ||
    password.length < 10 ||
    password.length > 128 ||
    !["petugas", "peminjam"].includes(role)
  ) {
    throw new ApiError(
      400,
      "Periksa nama, nama pengguna, kata sandi (10–128 karakter), dan peran akun.",
    );
  }
  const passwordHash = await bcrypt.hash(password, 12);
  try {
    const result = db
      .prepare(
        "INSERT INTO users (username, full_name, password_hash, role) VALUES (?, ?, ?, ?)",
      )
      .run(username.toLowerCase(), fullName.trim(), passwordHash, role);
    const user = db
      .prepare("SELECT id, username, full_name, role FROM users WHERE id = ?")
      .get(result.lastInsertRowid);
    res.status(201).json({ user: publicUser(user) });
  } catch (error) {
    if (error.code === "SQLITE_CONSTRAINT_UNIQUE")
      throw new ApiError(409, "Nama pengguna sudah digunakan.");
    throw error;
  }
});

app.use("/api", (req, res, next) =>
  next(new ApiError(404, "Endpoint tidak ditemukan.")),
);
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof ApiError)
    return res.status(error.status).json({ error: error.message });
  if (error.type === "entity.parse.failed")
    return res.status(400).json({ error: "Format JSON tidak valid." });
  if (error.type === "entity.too.large")
    return res.status(413).json({ error: "Ukuran permintaan terlalu besar." });
  console.error(error);
  return res.status(500).json({ error: "Terjadi kesalahan pada server." });
});

async function ensureInitialUsers() {
  const adminCount = db
    .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'")
    .get().count;
  if (adminCount === 0) {
    const username = (process.env.ADMIN_USERNAME || "admin").toLowerCase();
    const password =
      process.env.ADMIN_PASSWORD || crypto.randomBytes(18).toString("hex");
    if (!validUsername(username) || password.length < 10) {
      throw new Error(
        "ADMIN_USERNAME harus valid dan ADMIN_PASSWORD minimal 10 karakter.",
      );
    }
    const passwordHash = await bcrypt.hash(password, 12);
    db.prepare(
      "INSERT INTO users (username, full_name, password_hash, role) VALUES (?, 'Administrator Organisasi', ?, 'admin')",
    ).run(username, passwordHash);
    if (!process.env.ADMIN_PASSWORD) {
      console.log(
        `Akun administrator awal: ${username}\nKata sandi sementara: ${password}\nSimpan kata sandi ini sebelum menutup terminal.`,
      );
    }
  }
}

async function seedInitialData() {
  const itemCount = db
    .prepare("SELECT COUNT(*) AS count FROM items")
    .get().count;
  if (itemCount > 0) return;
  let demoUser = db
    .prepare("SELECT id FROM users WHERE username = 'anggota-contoh'")
    .get();
  if (!demoUser) {
    const demoPassword = crypto.randomBytes(18).toString("hex");
    const passwordHash = await bcrypt.hash(demoPassword, 12);
    const result = db
      .prepare(
        "INSERT INTO users (username, full_name, password_hash, role) VALUES (?, ?, ?, 'peminjam')",
      )
      .run("anggota-contoh", "Anggota Contoh", passwordHash);
    demoUser = { id: result.lastInsertRowid };
    console.log(
      `Akun contoh anggota: anggota-contoh\nKata sandi anggota contoh: ${demoPassword}`,
    );
  }
  const seed = db.transaction(() => {
    const items = [
      {
        code: "INV-0001",
        name: "Al-Qur'an & tafsir",
        category: "Dakwah",
        stock: 15,
        available: 12,
        condition: "Sangat baik",
      },
      {
        code: "INV-0002",
        name: "Proyektor Epson",
        category: "Pendidikan",
        stock: 4,
        available: 0,
        condition: "Baik",
      },
      {
        code: "INV-0003",
        name: "Sound system portable",
        category: "Dakwah",
        stock: 3,
        available: 1,
        condition: "Baik",
      },
      {
        code: "INV-0004",
        name: "Tenda kegiatan sosial",
        category: "Sosial",
        stock: 4,
        available: 2,
        condition: "Baik",
      },
      {
        code: "INV-0005",
        name: "Kursi lipat",
        category: "Organisasi",
        stock: 12,
        available: 10,
        condition: "Sangat baik",
      },
      {
        code: "INV-0006",
        name: "Peralatan Hizbul Wathan",
        category: "Pendidikan",
        stock: 7,
        available: 5,
        condition: "Baik",
      },
    ];
    const addItem = db.prepare(
      "INSERT INTO items (code, name, category, stock, available, condition) VALUES (@code, @name, @category, @stock, @available, @condition)",
    );
    const ids = {};
    for (const item of items)
      ids[item.code] = addItem.run(item).lastInsertRowid;
    const addLoan = db.prepare(`
      INSERT INTO loans (item_id, user_id, borrower_name, purpose, quantity, due_date, status, condition_before, approved_by, approved_at)
      VALUES (?, ?, ?, ?, ?, date('now', '+7 days'), 'borrowed', ?, ?, datetime('now'))
    `);
    const administrator = db
      .prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1")
      .get();
    const activeLoans = [
      ["INV-0001", "Ahmad Fauzi", PURPOSES[0], 3, "Sangat baik"],
      ["INV-0002", "Siti Rahma", PURPOSES[1], 4, "Baik"],
      ["INV-0003", "Fajar Hidayat", PURPOSES[0], 2, "Baik"],
      ["INV-0004", "Rahmawati", PURPOSES[2], 2, "Baik"],
      ["INV-0005", "Budi Santoso", PURPOSES[3], 2, "Sangat baik"],
      ["INV-0006", "Rizki Maulana", PURPOSES[1], 2, "Baik"],
    ];
    for (const [code, borrower, purpose, quantity, condition] of activeLoans) {
      const loanId = addLoan.run(
        ids[code],
        administrator.id,
        borrower,
        purpose,
        quantity,
        condition,
        administrator.id,
      ).lastInsertRowid;
      logEvent(
        loanId,
        administrator.id,
        "approved",
        "Data contoh peminjaman aktif.",
        condition,
      );
    }
    const addQueue = db.prepare(`
      INSERT INTO loans (item_id, user_id, borrower_name, purpose, quantity, due_date, status)
      VALUES (?, ?, ?, ?, 1, date('now', '+10 days'), 'queued')
    `);
    const waiting = [
      ["INV-0002", "Kelompok Kaderisasi · Ahmad Fauzi", PURPOSES[1]],
      ["INV-0004", "Lazismu Cabang · Siti Rahma", PURPOSES[2]],
      ["INV-0003", "Majelis Tabligh · Fajar Hidayat", PURPOSES[0]],
    ];
    for (const [code, borrower, purpose] of waiting) {
      const loanId = addQueue.run(
        ids[code],
        administrator.id,
        borrower,
        purpose,
      ).lastInsertRowid;
      logEvent(
        loanId,
        administrator.id,
        "queued",
        "Data contoh antrean peminjaman.",
      );
    }
  });
  seed();
}

async function start() {
  await ensureInitialUsers();
  await seedInitialData();
  db.prepare("DELETE FROM sessions WHERE expires <= ?").run(Date.now());
  const server = app.listen(PORT, () => {
    console.log(`Sarana berjalan di http://localhost:${PORT}`);
    console.log("Gunakan Ctrl+C untuk menghentikan server.");
  });
  const shutdown = () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((error) => {
  console.error("Server tidak dapat dimulai:", error.message);
  db.close();
  process.exitCode = 1;
});
