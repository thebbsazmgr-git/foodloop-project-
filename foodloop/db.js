
const Database = require('better-sqlite3');

const db = new Database('foodloop.db');

// Create Users Table
// Create Users Table
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    phone TEXT,
    password TEXT NOT NULL,
    role TEXT NOT NULL
  );
`);
// Add phone column if it doesn't exist
const columns = db.prepare('PRAGMA table_info(users)').all();

if (!columns.some(column => column.name === 'phone')) {
  db.exec('ALTER TABLE users ADD COLUMN phone TEXT');
}

// Create Donations Table

// Create Donations Table
db.exec(`
  CREATE TABLE IF NOT EXISTS donations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    donor_id INTEGER NOT NULL,
    food_name TEXT NOT NULL,
    type TEXT,
    quantity INTEGER NOT NULL,
    location TEXT,
    description TEXT,
    collection_date TEXT NOT NULL,
    price REAL DEFAULT 0,
    status TEXT DEFAULT 'available',
    FOREIGN KEY (donor_id) REFERENCES users(id)
  );
`);

// Add new columns if they don't exist
const donationColumns = db.prepare(
  'PRAGMA table_info(donations)'
).all();

if (!donationColumns.some(column => column.name === 'type')) {
  db.exec('ALTER TABLE donations ADD COLUMN type TEXT');
}

if (!donationColumns.some(column => column.name === 'location')) {
  db.exec('ALTER TABLE donations ADD COLUMN location TEXT');
}


// Create Reservations Table
db.exec(`
  CREATE TABLE IF NOT EXISTS reservations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    donation_id INTEGER NOT NULL,
    quantity INTEGER NOT NULL,
    reservation_date TEXT DEFAULT CURRENT_TIMESTAMP,
    status TEXT DEFAULT 'reserved',
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (donation_id) REFERENCES donations(id)
  );
`);

// Add QR image column to donations table
const donationColumnsForQR = db.prepare(
  'PRAGMA table_info(donations)'
).all();

if (!donationColumnsForQR.some(column => column.name === 'qr_image')) {
  db.exec('ALTER TABLE donations ADD COLUMN qr_image TEXT');
}

// Add payment status column to reservations table
const reservationColumns = db.prepare(
  'PRAGMA table_info(reservations)'
).all();

if (!reservationColumns.some(column => column.name === 'payment_status')) {
  db.exec(
    "ALTER TABLE reservations ADD COLUMN payment_status TEXT DEFAULT 'free'"
  );
}

module.exports = db;
