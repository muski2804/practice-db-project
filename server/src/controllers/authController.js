const User = require('../models/userModel');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { OAuth2Client } = require('google-auth-library');

// 1. Signup Controller
exports.signup = async (req, res) => {
  try {
    const { name, username, email, phone, address, password, role } = req.body;

    // Check if user already exists
    const existingUser = await User.findOne({ $or: [{ email }, { username }] });
    if (existingUser) {
      return res.status(400).json({ message: 'Username or email already in use.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    // Create new user
    const newUser = new User({
      name,
      username,
      email,
      phone: phone || '',
      address: address || '',
      password: hashedPassword,
      role: role || 'user',
    });

    await newUser.save();

    const userPayload = {
      _id: newUser._id,
      name: newUser.name,
      username: newUser.username,
      email: newUser.email,
      phone: newUser.phone || '',
      address: newUser.address || '',
      role: newUser.role,
    };

    return res.status(201).json({
      message: 'User registered successfully!',
      username: newUser.username,
      email: newUser.email,
      phone: newUser.phone || '',
      address: newUser.address || '',
      role: newUser.role,
      user: userPayload,
    });
  } catch (error) {
    console.error('Signup error:', error);
    return res.status(400).json({ error: error.message });
  }
};

// 2. Login Route Controller
exports.login = async (req, res) => {
  try {
    const { username, password } = req.body;

    // Find the user by username (or email if the user enters email)
    const user = await User.findOne({
      $or: [{ username }, { email: String(username || '').toLowerCase() }],
    });
    if (!user) {
      return res.status(401).json({ message: 'Invalid username or password.' });
    }

    // Compare the provided password with the hashed password in the database
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({ message: 'Invalid username or password.' });
    }

    // Extra Server-Side Admin Verification
    if (user.role === 'admin') {
      const adminPattern = /^adm_sec_[a-z0-9]{6,}$/;
      if (!adminPattern.test(user.username)) {
        return res
          .status(403)
          .json({ message: 'Access Denied: Invalid administrator credentials.' });
      }
    }

    // Generate a JWT token containing the user ID and their role
    const token = jwt.sign(
      { userId: user._id, role: user.role },
      process.env.JWT_SECRET || 'your_super_secret_key',
      { expiresIn: '30d' }
    );

    const userPayload = {
      _id: user._id,
      name: user.name,
      username: user.username,
      email: user.email,
      phone: user.phone || '',
      address: user.address || '',
      role: user.role,
    };

    // Send success response back to the client
    return res.status(200).json({
      message: 'Login successful',
      token,
      role: user.role,
      username: user.username,
      email: user.email,
      phone: user.phone || '',
      address: user.address || '',
      user: userPayload,
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ message: 'Server error during login.' });
  }
};

// 3. Google Login Controller
exports.googleLogin = async (req, res) => {
  try {
    const { credential } = req.body;
    if (!credential) {
      return res
        .status(400)
        .json({ message: 'Google credential token is required.' });
    }

    const expectedAudience = String(
      process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || ''
    ).trim();

    if (
      !expectedAudience ||
      !expectedAudience.endsWith('.apps.googleusercontent.com') ||
      expectedAudience.toLowerCase().startsWith('your_google_client_id')
    ) {
      console.error(
        'Google login misconfigured: GOOGLE_CLIENT_ID is missing or placeholder.'
      );
      return res
        .status(500)
        .json({ message: 'Google OAuth is not configured on the server.' });
    }

    // Instantiate per-request so env updates after module load are always picked up
    const client = new OAuth2Client(expectedAudience);

    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: expectedAudience,
    });

    const payload = ticket.getPayload();
    const email = String(payload?.email || '').toLowerCase().trim();
    const name = payload?.name || email.split('@')[0];

    if (!email || payload?.email_verified === false) {
      return res
        .status(400)
        .json({ message: 'Verified Google account email is required.' });
    }

    // Find existing user by email, or create a new customer account
    let user = await User.findOne({ email });

    if (!user) {
      const baseUsername =
        email
          .split('@')[0]
          .replace(/[^a-z0-9_]/gi, '')
          .toLowerCase() || 'user';
      const uniqueUsername = `${baseUsername}_${crypto.randomBytes(3).toString('hex')}`;
      const randomPassword = await bcrypt.hash(
        crypto.randomBytes(16).toString('hex'),
        10
      );

      user = new User({
        name,
        username: uniqueUsername,
        email,
        phone: '',
        address: '',
        password: randomPassword,
        role: 'user',
      });

      await user.save();
    }

    // Prevent Google OAuth from bypassing admin prefix checks
    if (user.role === 'admin') {
      const adminPattern = /^adm_sec_[a-z0-9]{6,}$/;
      if (!adminPattern.test(user.username)) {
        return res
          .status(403)
          .json({ message: 'Access Denied: Invalid administrator credentials.' });
      }
    }

    const token = jwt.sign(
      { userId: user._id, role: user.role },
      process.env.JWT_SECRET || 'your_super_secret_key',
      { expiresIn: '30d' }
    );

    const userPayload = {
      _id: user._id,
      name: user.name,
      username: user.username,
      email: user.email,
      phone: user.phone || '',
      address: user.address || '',
      role: user.role,
    };

    return res.status(200).json({
      message: 'Google login successful',
      token,
      role: user.role,
      username: user.username,
      email: user.email,
      phone: user.phone || '',
      address: user.address || '',
      user: userPayload,
    });
  } catch (error) {
    console.error('Google login error:', error?.message || error);
    return res.status(401).json({
      message: 'Google authentication failed.',
      ...(process.env.NODE_ENV !== 'production'
        ? { detail: error?.message }
        : {}),
    });
  }
};