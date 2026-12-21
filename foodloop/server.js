const express = require('express');
const session = require('express-session');
const bcrypt = require('bcrypt');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const db = require('./db');

const app = express();

// ===============================
// FILE UPLOAD SETUP (payment QR images)
// ===============================

const uploadDir = path.join(__dirname, 'public', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });   // creates the folder if missing

const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (req, file, cb) => {
    cb(null, Date.now() + path.extname(file.originalname).toLowerCase());
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 },   // 2 MB
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'));
    }
  }
});

// Removes an uploaded file if the donation is rejected afterwards
function removeUploadedFile(file) {
  if (file) fs.unlink(file.path, () => {});
}

// ===============================
// MIDDLEWARE
// ===============================

app.use(express.json());
app.use(express.static('public'));

app.use(session({
  secret: 'change-this-to-any-long-random-text',
  resave: false,
  saveUninitialized: false
}));

// ===============================
// ROLE GUARDS
// ===============================

function requireDonor(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Please log in first' });
  }
  if (req.session.user.role !== 'donor') {
    return res.status(403).json({ error: 'Only donors can do this' });
  }
  next();
}

function requireReceiver(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Please log in first' });
  }
  if (req.session.user.role !== 'receiver') {
    return res.status(403).json({ error: 'Only receivers can claim food' });
  }
  next();
}

// ===============================
// SIGNUP
// ===============================

app.post('/signup', async (req, res) => {
  try {
    const { name, email, phone, password, role } = req.body;

    if (!name || !email || !phone || !password || !role) {
      return res.status(400).json({ error: 'Please fill in all fields' });
    }

    if (!['donor', 'receiver'].includes(role)) {
      return res.status(400).json({ error: 'Invalid account role' });
    }

    const existingUser = db.prepare(
      'SELECT * FROM users WHERE email = ?'
    ).get(email);

    if (existingUser) {
      return res.status(400).json({ error: 'Email already exists' });
    }

    const hash = await bcrypt.hash(password, 10);

    db.prepare(`
      INSERT INTO users (name, email, phone, password, role)
      VALUES (?, ?, ?, ?, ?)
    `).run(name, email, phone, hash, role);

    res.json({ message: 'Account created successfully' });

  } catch (error) {
    console.error('Signup error:', error);
    res.status(500).json({ error: 'Could not create account' });
  }
});

// ===============================
// LOGIN / ME / LOGOUT
// ===============================

app.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Please enter email and password' });
    }

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const match = await bcrypt.compare(password, user.password);

    if (!match) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    req.session.user = { id: user.id, name: user.name, role: user.role };

    res.json({ message: 'Logged in successfully', user: req.session.user });

  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Could not log in' });
  }
});

app.get('/me', (req, res) => {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Not logged in' });
  }
  res.json(req.session.user);
});

app.post('/logout', (req, res) => {
  req.session.destroy((error) => {
    if (error) {
      return res.status(500).json({ error: 'Could not log out' });
    }
    res.clearCookie('connect.sid');
    res.json({ message: 'Logged out successfully' });
  });
});

// ===============================
// POST FOOD DONATION (with payment QR for priced food)
// ===============================

app.post('/donations', requireDonor, upload.single('qr'), (req, res) => {
  try {
    const { food, type, quantity, location, expiry, notes, price } = req.body;

    if (!food || !type || !quantity || !location || !expiry) {
      removeUploadedFile(req.file);
      return res.status(400).json({ error: 'Please fill in all required fields' });
    }

    if (!Number.isInteger(Number(quantity)) || Number(quantity) < 1) {
      removeUploadedFile(req.file);
      return res.status(400).json({ error: 'Quantity must be a positive whole number' });
    }

    const donationPrice = Number(price || 0);

    if (!Number.isFinite(donationPrice) || donationPrice < 0) {
      removeUploadedFile(req.file);
      return res.status(400).json({ error: 'Price must be a valid non-negative number' });
    }

    if (donationPrice > 0 && !req.file) {
      return res.status(400).json({
        error: 'Please upload your payment QR for priced items.'
      });
    }

    db.prepare(`
      INSERT INTO donations
      (donor_id, food_name, type, quantity, location, description,
       collection_date, price, status, qr_image)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      req.session.user.id,
      food,
      type,
      Number(quantity),
      location,
      notes || '',
      expiry,
      donationPrice,
      'available',
      req.file ? '/uploads/' + req.file.filename : null
    );

    res.json({ message: 'Donation posted successfully' });

  } catch (error) {
    removeUploadedFile(req.file);
    console.error('Donation error:', error);
    res.status(500).json({ error: 'Could not post donation' });
  }
});

// ===============================
// GET AVAILABLE FOOD
// ===============================
// Note: qr_image is NOT listed here on purpose. The payment QR is
// only revealed to a receiver after they claim the food.

app.get('/donations', (req, res) => {
  try {
    const donations = db.prepare(`
      SELECT
        d.id, d.donor_id, d.food_name, d.type, d.quantity, d.location,
        d.description, d.collection_date, d.price, d.status,
        d.quantity - COALESCE(
          (
            SELECT SUM(r.quantity)
            FROM reservations r
            WHERE r.donation_id = d.id
            AND r.status = 'reserved'
          ),
          0
        ) AS remaining_quantity
      FROM donations d
      WHERE d.status = 'available'
      ORDER BY d.id DESC
    `).all();

    res.json(donations);

  } catch (error) {
    console.error('Loading donations error:', error);
    res.status(500).json({ error: 'Could not load donations' });
  }
});

// ===============================
// CLAIM FOOD
// ===============================

app.post('/donations/:id/claim', requireReceiver, (req, res) => {
  const donationId = Number(req.params.id);
  const quantity = Number(req.body.quantity);

  if (!Number.isInteger(donationId) || donationId < 1) {
    return res.status(400).json({ error: 'Invalid donation ID' });
  }

  if (!Number.isInteger(quantity) || quantity < 1) {
    return res.status(400).json({ error: 'Please enter a valid quantity' });
  }

  try {
    const claimFood = db.transaction(() => {

      const donation = db.prepare(
        'SELECT * FROM donations WHERE id = ?'
      ).get(donationId);

      if (!donation || donation.status !== 'available') {
        return { error: 'This food is no longer available' };
      }

      const reserved = db.prepare(`
        SELECT COALESCE(SUM(quantity), 0) AS total
        FROM reservations
        WHERE donation_id = ? AND status = 'reserved'
      `).get(donationId);

      const remaining = donation.quantity - reserved.total;

      if (quantity > remaining) {
        return { error: `Only ${remaining} servings are available` };
      }

      const paymentStatus = donation.price > 0 ? 'pending' : 'free';

      db.prepare(`
        INSERT INTO reservations
        (user_id, donation_id, quantity, payment_status)
        VALUES (?, ?, ?, ?)
      `).run(req.session.user.id, donationId, quantity, paymentStatus);

      if (quantity === remaining) {
        db.prepare(
          "UPDATE donations SET status = 'claimed' WHERE id = ?"
        ).run(donationId);
      }

      return {
        message: `${quantity} servings claimed successfully`,
        price: donation.price,
        total: donation.price * quantity,
        qr_image: donation.qr_image
      };
    });

    const result = claimFood();

    if (result.error) {
      return res.status(400).json(result);
    }

    res.json(result);

  } catch (error) {
    console.error('Claim error:', error);
    res.status(500).json({ error: 'Could not claim food' });
  }
});

// ===============================
// DELETE FOOD DONATION (own posts, only if nobody reserved it)
// ===============================

app.delete('/donations/:id', requireDonor, (req, res) => {
  const donationId = Number(req.params.id);

  if (!Number.isInteger(donationId) || donationId < 1) {
    return res.status(400).json({ error: 'Invalid donation ID' });
  }

  try {
    const deleteDonation = db.transaction(() => {

      const donation = db.prepare(
        'SELECT * FROM donations WHERE id = ?'
      ).get(donationId);

      if (!donation) {
        return { error: 'Donation not found' };
      }

      if (donation.donor_id !== req.session.user.id) {
        return { error: 'You can only delete your own food postings' };
      }

      const reservation = db.prepare(`
        SELECT COUNT(*) AS total
        FROM reservations
        WHERE donation_id = ?
      `).get(donationId);

      if (reservation.total > 0) {
        return { error: 'This food has already been reserved and cannot be deleted' };
      }

      db.prepare('DELETE FROM donations WHERE id = ?').run(donationId);

      return { message: 'Food posting deleted successfully', qr_image: donation.qr_image };
    });

    const result = deleteDonation();

    if (result.error) {
      return res.status(400).json({ error: result.error });
    }

    // Remove the donor's QR image file too
    if (result.qr_image) {
      fs.unlink(path.join(__dirname, 'public', result.qr_image), () => {});
    }

    res.json({ message: result.message });

  } catch (error) {
    console.error('Delete donation error:', error);
    res.status(500).json({ error: 'Could not delete donation' });
  }
});

// ===============================
// UPLOAD ERROR HANDLER (must come after all routes)
// ===============================

app.use((err, req, res, next) => {
  if (err) {
    return res.status(400).json({
      error: err.code === 'LIMIT_FILE_SIZE'
        ? 'QR image must be smaller than 2 MB'
        : err.message || 'Upload failed'
    });
  }
  next();
});

// ===============================
// START SERVER (keep this last)
// ===============================

app.listen(3000, () => {
  console.log('FoodLoop server is running on http://localhost:3000');
});