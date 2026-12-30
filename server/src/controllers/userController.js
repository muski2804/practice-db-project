const User = require('../models/userModel.js');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

// REGISTER USER (Handles regular users and admin creation via username pattern)
const registerUser = async (req, res) => {
  try {
    const { name, username, email, password } = req.body;

    if (!name || !username || !email || !password) {
      return res.status(400).json({ 
        success: false,
        message: 'Name, username, email, and password are required' 
      });
    }

    if (password.length < 8) {
      return res.status(400).json({ 
        success: false,
        message: 'Password must be at least 8 characters' 
      });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const normalizedUsername = username.trim();

    // Check if email or username already exists
    const existingUser = await User.findOne({ 
      $or: [{ email: normalizedEmail }, { username: normalizedUsername }] 
    });

    if (existingUser) {
      return res.status(409).json({ 
        success: false,
        message: 'Email or username already exists' 
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user (Mongoose pre-save hook will automatically assign 'admin' if username matches 'adm_sec_')
    const user = await User.create({
      name,
      username: normalizedUsername,
      email: normalizedEmail,
      password: hashedPassword
    });

    // Generate JWT Token
    const token = jwt.sign(
      { userId: user._id, role: user.role },
      process.env.JWT_SECRET || '098765',
      { expiresIn: '30d' }
    );

    return res.status(201).json({
      success: true,
      message: 'User registered successfully',
      token,
      user: {
        id: user._id,
        name: user.name,
        username: user.username,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// LOGIN USER (Supports login via either Username or Email)
const loginUser = async (req, res) => {
  try {
    const { email, username, password } = req.body;
    
    // Accept whichever field the frontend submitted
    const identifier = username || email;

    if (!identifier || !password) {
      return res.status(400).json({ 
        success: false,
        message: 'Username/Email and password are required' 
      });
    }

    const trimmedIdentifier = identifier.trim();

    // Find the user by checking both email and username fields in MongoDB
    const user = await User.findOne({ 
      $or: [
        { email: trimmedIdentifier.toLowerCase() }, 
        { username: trimmedIdentifier }
      ] 
    });

    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid username or password' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid username or password' });
    }

    // Generate JWT Token
    const token = jwt.sign(
      { userId: user._id, role: user.role },
      process.env.JWT_SECRET || '098765',
      { expiresIn: '30d' }
    );

    return res.status(200).json({
      success: true,
      message: 'Logged in successfully',
      token,
      user: {
        id: user._id,
        name: user.name,
        username: user.username,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// CREATE USER (Alternative/Admin create)
const createUser = async (req, res) => {
  return registerUser(req, res);
};

// READ all users (Updated to return standard success wrapper for the admin portal)
const getUser = async (req, res) => {
  try {
    const users = await User.find().select('-password');
    return res.status(200).json({
      success: true,
      users
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// READ single user by ID
const getUserById = async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('-password');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    return res.status(200).json({ success: true, user });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// UPDATE user (Updated with returnDocument: 'after')
const updateUser = async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(req.params.id, req.body, { 
      returnDocument: 'after', 
      runValidators: true 
    }).select('-password');
    
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    return res.status(200).json({ success: true, message: 'User updated successfully', user });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// SOFT DELETE user (Updated with returnDocument: 'after')
const softDeleteUser = async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(
      req.params.id, 
      { isActive: false }, 
      { returnDocument: 'after' }
    );
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    return res.status(200).json({ success: true, message: 'User soft deleted successfully' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// HARD DELETE user
const hardDeleteUser = async (req, res) => {
  try {
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    return res.status(200).json({ success: true, message: 'User permanently deleted successfully' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  createUser,
  getUser,
  getUserById,
  updateUser,
  registerUser,
  loginUser,
  softDeleteUser,
  hardDeleteUser
};