const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const session = require('express-session');
const bodyParser = require('body-parser');
const flash = require('connect-flash');
const path = require('path');

// Models
const User = require('./models/User');
const Hotel = require('./models/Hotel');
const Booking = require('./models/Booking');

const app = express();
const PORT = 4000;

// Middleware
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(bodyParser.urlencoded({ extended: true }));
app.use(session({
  secret: 'hotelEaseSecret',
  resave: false,
  saveUninitialized: false
}));
app.use(flash());

// Make flash messages available in all views
app.use((req, res, next) => {
  res.locals.message = req.flash('message') || '';
  next();
});

// MongoDB connection
mongoose.connect('mongodb://127.0.0.1:27017/hotelEase', {
  useNewUrlParser: true,
  useUnifiedTopology: true
}).then(async () => {
  console.log('✅ MongoDB Connected');

  // Create default admin if not exists
  const adminEmail = 'admin@hotelease.com';
  const existingAdmin = await User.findOne({ email: adminEmail });
  if (!existingAdmin) {
    const hashed = await bcrypt.hash('admin123', 10);
    await User.create({
      name: 'Admin',
      email: adminEmail,
      password: hashed,
      role: 'admin'
    });
    console.log('👑 Default admin created (Email: admin@hotelease.com | Password: admin123)');
  }
}).catch(err => console.error('MongoDB connection error:', err));

// ---------- ROUTES ----------

// Home
app.get('/', (req, res) => res.redirect('/login'));

// ---------- AUTH ----------

// Signup page
app.get('/signup', (req, res) => {
  res.render('signup', { message: res.locals.message });
});

// Signup POST
app.post('/signup', async (req, res) => {
  try {
    const { name, email, password } = req.body;
    const exist = await User.findOne({ email });
    if (exist) {
      req.flash('message', 'Email already registered');
      return res.redirect('/signup');
    }
    const hashed = await bcrypt.hash(password, 10);
    await User.create({ name, email, password: hashed, role: 'user' });
    req.flash('message', 'Signup successful! Please login.');
    res.redirect('/login');
  } catch (err) {
    console.error(err);
    res.send('Server error during signup');
  }
});

// Login page
app.get('/login', (req, res) => {
  res.render('login', { message: res.locals.message });
});

// Login POST
app.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (!user) {
      req.flash('message', 'User not found');
      return res.redirect('/login');
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      req.flash('message', 'Incorrect password');
      return res.redirect('/login');
    }

    req.session.user = {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role
    };

    if (user.role === 'admin') return res.redirect('/admin/dashboard');
    else return res.redirect('/dashboard');
  } catch (err) {
    console.error(err);
    res.send('Server error during login');
  }
});

// Logout
app.get('/logout', (req, res) => {
  req.session.destroy(err => {
    return res.redirect('/login');
  });
});

// ---------- ADMIN ROUTES ----------

// Admin dashboard
app.get('/admin/dashboard', async (req, res) => {
  if (!req.session.user || req.session.user.role !== 'admin') {
    req.flash('message', 'Please login as admin');
    return res.redirect('/login');
  }
  const hotels = await Hotel.find();
  res.render('adminDashboard', { user: req.session.user, hotels, message: res.locals.message });
});

// Add hotel form
app.get('/admin/add-hotel', (req, res) => {
  if (!req.session.user || req.session.user.role !== 'admin') {
    req.flash('message', 'Please login as admin');
    return res.redirect('/login');
  }
  res.render('addHotel', { message: res.locals.message });
});

// Add hotel POST
app.post('/admin/add-hotel', async (req, res) => {
  if (!req.session.user || req.session.user.role !== 'admin') return res.redirect('/login');
  const { name, location, price, image } = req.body;
  await Hotel.create({ name, location, price, image });
  req.flash('message', 'Hotel added successfully');
  res.redirect('/admin/dashboard');
});

// Delete hotel
app.get('/admin/delete-hotel/:id', async (req, res) => {
  if (!req.session.user || req.session.user.role !== 'admin') return res.redirect('/login');
  await Hotel.findByIdAndDelete(req.params.id);
  req.flash('message', 'Hotel deleted successfully');
  res.redirect('/admin/dashboard');
});

// View all users and bookings
app.get('/admin/users', async (req, res) => {
  if (!req.session.user || req.session.user.role !== 'admin') return res.redirect('/login');

  // Fixed: Ensure all users are shown (excluding admin)
  const users = await User.find({ role: 'user' });
  const bookings = await Booking.find().populate('user').populate('hotel');

  res.render('adminUsers', { users, bookings, message: res.locals.message });
});

// Delete user booking (Admin)
app.get('/admin/delete-booking/:id', async (req, res) => {
  if (!req.session.user || req.session.user.role !== 'admin') return res.redirect('/login');
  await Booking.findByIdAndDelete(req.params.id);
  req.flash('message', 'Booking deleted successfully by admin');
  res.redirect('/admin/users');
});

// ---------- USER ROUTES ----------

// Dashboard (show hotels)
app.get('/dashboard', async (req, res) => {
  if (!req.session.user || req.session.user.role !== 'user') {
    req.flash('message', 'Please login to continue');
    return res.redirect('/login');
  }
  const hotels = await Hotel.find();
  res.render('dashboard', { user: req.session.user, hotels, message: res.locals.message });
});

// Book hotel
app.post('/book/:id', async (req, res) => {
  if (!req.session.user) return res.redirect('/login');
  const { date } = req.body;
  await Booking.create({
    user: req.session.user._id,
    hotel: req.params.id,
    date
  });
  req.flash('message', 'Booking successful');
  res.redirect('/mybookings');
});

// View user bookings
app.get('/mybookings', async (req, res) => {
  if (!req.session.user) return res.redirect('/login');
  const bookings = await Booking.find({ user: req.session.user._id }).populate('hotel');
  res.render('mybookings', { user: req.session.user, bookings, message: res.locals.message });
});

// Edit booking date
app.get('/edit-booking/:id', async (req, res) => {
  if (!req.session.user) return res.redirect('/login');
  const booking = await Booking.findById(req.params.id).populate('hotel');
  if (!booking) return res.redirect('/mybookings');
  res.render('editBooking', { booking });
});

// Save edited booking date
app.post('/edit-booking/:id', async (req, res) => {
  const { date } = req.body;
  await Booking.findByIdAndUpdate(req.params.id, { date });
  req.flash('message', 'Booking date updated successfully');
  res.redirect('/mybookings');
});

// Cancel booking
app.get('/cancel-booking/:id', async (req, res) => {
  if (!req.session.user) return res.redirect('/login');
  await Booking.findByIdAndDelete(req.params.id);
  req.flash('message', 'Booking cancelled');
  res.redirect('/mybookings');
});

// ---------- START SERVER ----------
app.listen(PORT, () => {
  console.log(`🚀 Server running at http://localhost:${PORT}`);
});
