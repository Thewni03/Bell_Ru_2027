
import 'dotenv/config';

import express from 'express';
import mongoose from 'mongoose';
import crypto from 'node:crypto';

const app = express();
const E = process.env;

app.use(express.json({ limit: '2mb' }));

const PORT = E.PORT || 5000;

const NAMES = [
  'rooms',
  'bookings',
  'laundry',
  'expenses',
  'inventory',
  'customers'
];

const M = Object.fromEntries(
  NAMES.map(name => [
    name,
    mongoose.models[name] ||
      mongoose.model(
        name,
        new mongoose.Schema(
          {},
          { strict: false, timestamps: true }
        ),
        'br_' + name
      )
  ])
);

// Default Bell-Ru rooms
const SEED = [
  ['3042', 'Pastel', 'pink'],
  ['3024', 'Caramel', 'gold'],
  ['3033', 'Bubble', 'blue'],
  ['3015', 'Candy', 'blue'],
  ['4041', 'Cherry', 'pink'],
  ['4032', 'Sentinel', 'blue'],
  ['4050', 'BlueBell', 'blue'],
  ['4023', 'Toffi', 'gold'],
  ['4014', 'Lion Heart', 'blue']
];

let connectionPromise = null;

// ------------------------------
// DATABASE CONNECTION
// ------------------------------

async function connectDB() {
  if (mongoose.connection.readyState === 1) {
    return;
  }

  if (!E.MONGODB_URI) {
    throw new Error('MONGODB_URI is missing in .env');
  }

  if (!connectionPromise) {
    connectionPromise = mongoose.connect(E.MONGODB_URI)
      .then(async () => {
        console.log('MongoDB connected successfully');

        const count = await M.rooms.countDocuments();

        if (count === 0) {
          await M.rooms.bulkWrite(
            SEED.map(([number, name, colour], i) => ({
              updateOne: {
                filter: {
                  _id: new mongoose.Types.ObjectId(
                    String(i + 1).padStart(24, '0')
                  )
                },
                update: {
                  $setOnInsert: {
                    number,
                    name,
                    colour
                  }
                },
                upsert: true
              }
            }))
          );

          console.log('Default Bell-Ru rooms created');
        }
      })
      .catch(error => {
        connectionPromise = null;
        console.error('MongoDB connection failed:', error.message);
        throw error;
      });
  }

  return connectionPromise;
}

// ------------------------------
// AUTHENTICATION
// ------------------------------

function sign(value) {
  return crypto
    .createHmac('sha256', E.JWT_SECRET || '')
    .update(value)
    .digest('base64url');
}

function createToken(role) {
  const body = Buffer.from(
    JSON.stringify({
      role,
      exp: Date.now() + 12 * 60 * 60 * 1000
    })
  ).toString('base64url');

  return body + '.' + sign(body);
}

function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ')
    ? header.slice(7)
    : '';

  const [body, signature, extra] = token.split('.');

  if (!body || !signature || extra !== undefined || !E.JWT_SECRET) {
    return res.status(401).json({
      error: 'Please sign in again.'
    });
  }

  let user;

  try {
    const expected = Buffer.from(sign(body));
    const received = Buffer.from(signature);

    if (
      expected.length !== received.length ||
      !crypto.timingSafeEqual(expected, received)
    ) {
      return res.status(401).json({
        error: 'Invalid session.'
      });
    }

    user = JSON.parse(
      Buffer.from(body, 'base64url').toString()
    );
  } catch {
    return res.status(401).json({
      error: 'Invalid session.'
    });
  }

  if (
    !user ||
    !['admin', 'staff'].includes(user.role) ||
    !Number.isFinite(user.exp) ||
    user.exp < Date.now()
  ) {
    return res.status(401).json({
      error: 'Your session has expired. Please sign in again.'
    });
  }

  req.user = user;
  next();
}

// ------------------------------
// ERROR HANDLER
// ------------------------------

function wrap(fn) {
  return async (req, res, next) => {
    try {
      await fn(req, res, next);
    } catch (error) {
      console.error('API ERROR:', error);

      if (!res.headersSent) {
        res.status(500).json({
          error: 'Server error. Check the backend terminal.'
        });
      }
    }
  };
}

// ------------------------------
// HEALTH CHECK
// ------------------------------

app.get('/api/health', (req, res) => {
  res.json({
    status: 'API running',
    database: mongoose.connection.readyState === 1
      ? 'connected'
      : 'not connected'
  });
});

// ------------------------------
// LOGIN
// ------------------------------

app.post('/api/login', (req, res) => {
  if (
    !E.MONGODB_URI ||
    !E.JWT_SECRET ||
    !E.ADMIN_PASS
  ) {
    return res.status(500).json({
      error: 'Backend environment settings are incomplete.'
    });
  }

  const { user, pass } = req.body || {};

  const role =
    user === (E.ADMIN_USER || 'admin') &&
    pass === E.ADMIN_PASS
      ? 'admin'
      : E.STAFF_PASS &&
        user === (E.STAFF_USER || 'staff') &&
        pass === E.STAFF_PASS
        ? 'staff'
        : null;

  if (!role) {
    return res.status(401).json({
      error: 'Wrong username or password.'
    });
  }

  res.json({
    token: createToken(role),
    role
  });
});

// ------------------------------
// AUTHENTICATED API ROUTES
// ------------------------------

app.use('/api/:c', authenticate, (req, res, next) => {
  if (!NAMES.includes(req.params.c)) {
    return res.status(404).json({
      error: 'Collection not found.'
    });
  }

  if (
    req.params.c === 'rooms' &&
    req.method !== 'GET' &&
    req.user.role !== 'admin'
  ) {
    return res.status(403).json({
      error: 'Only the admin can manage rooms.'
    });
  }

  next();
});

// ------------------------------
// VALIDATION
// ------------------------------

async function check(c, d, id) {

  if (c === 'rooms') {
    if (
      !id &&
      await M.rooms.countDocuments() >= 9
    ) {
      return 'There are only 9 rooms. Edit or delete one first.';
    }

    if (!d.number || !d.name || !d.colour) {
      return 'Enter the room number, name and colour.';
    }

    const duplicate = await M.rooms.exists({
      number: d.number,
      ...(id ? { _id: { $ne: id } } : {})
    });

    if (duplicate) {
      return 'That room number already exists.';
    }
  }

  if (c === 'bookings') {
    if (
      !d.guest?.trim() ||
      !d.checkIn ||
      !d.checkOut ||
      d.checkOut < d.checkIn
    ) {
      return 'Enter the guest name and valid dates.';
    }

    if (
      !Array.isArray(d.rooms) ||
      !d.rooms.length ||
      d.rooms.length !== Number(d.count)
    ) {
      return 'Select the correct number of rooms.';
    }

    if (
      ['Cancelled', 'Checked out'].includes(d.status)
    ) {
      return null;
    }

    const end = x =>
      x.checkOut === x.checkIn
        ? x.checkOut + '~'
        : x.checkOut;

    const others = await M.bookings.find({
      _id: { $ne: id || null },
      status: {
        $nin: ['Cancelled', 'Checked out']
      },
      rooms: { $in: d.rooms }
    }).lean();

    const conflict = others.some(o =>
      d.checkIn < end(o) &&
      o.checkIn < end(d)
    );

    if (conflict) {
      return 'A selected room is already booked for those dates.';
    }
  }

  return null;
}

// ------------------------------
// GET RECORDS
// ------------------------------

app.get('/api/:c', wrap(async (req, res) => {
  const c = req.params.c;

  await connectDB();

  const records = await M[c]
    .find()
    .sort({ createdAt: -1 })
    .lean();

  res.json(records);
}));

// ------------------------------
// CREATE / UPDATE RECORDS
// ------------------------------

async function save(req, res) {
  const { c, id } = req.params;

  await connectDB();

  if (id && !mongoose.isValidObjectId(id)) {
    return res.status(404).json({
      error: 'Record not found.'
    });
  }

  const {
    _id,
    createdAt,
    updatedAt,
    ...d
  } = req.body || {};

  const error = await check(c, d, id);

  if (error) {
    return res.status(400).json({
      error
    });
  }

  const doc = id
    ? await M[c].findByIdAndUpdate(
        id,
        d,
        { new: true, runValidators: true }
      )
    : await M[c].create(d);

  if (!doc) {
    return res.status(404).json({
      error: 'Record not found.'
    });
  }

  if (c === 'bookings') {
    const name = d.guest.trim();

    await M.customers.updateOne(
      { name },
      {
        $set: {
          name,
          ...(d.phone && { phone: d.phone }),
          ...(d.nic && { nic: d.nic })
        }
      },
      { upsert: true }
    );
  }

  res.json(doc);
}

app.post('/api/:c', wrap(save));
app.put('/api/:c/:id', wrap(save));

// ------------------------------
// DELETE RECORDS
// ------------------------------

app.delete('/api/:c/:id', wrap(async (req, res) => {
  await connectDB();

  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({
      error: 'Record not found.'
    });
  }

  const deleted = await M[req.params.c].findByIdAndDelete(
    req.params.id
  );

  if (!deleted) {
    return res.status(404).json({
      error: 'Record not found.'
    });
  }

  res.json({
    success: true,
    message: 'Record deleted successfully.'
  });
}));

// ------------------------------
// START SERVER
// ------------------------------

if (
  !E.VERCEL &&
  !E.NETLIFY &&
  !E.AWS_LAMBDA_FUNCTION_NAME
) {
  app.listen(PORT, () => {
    console.log(`Bell-Ru API running on port ${PORT}`);
  });
}

export default app;
