const express = require('express');
const router = express.Router();

const {
  createUser,
  getUser,
  getUserById,
  updateUser,
  registerUser,
  loginUser,
  softDeleteUser,
  hardDeleteUser
} = require('../controllers/userController');

// Authentication & Registration routes
router.post('/register', registerUser);
router.post('/login', loginUser);

router.post('/', createUser);           // Create a user
router.get('/', getUser);               // Get all users
router.get('/:id', getUserById);        // Get single user by ID
router.put('/:id', updateUser);         // Update user
router.delete('/:id', softDeleteUser);  // Soft delete user
router.delete('/:id/hard', hardDeleteUser); // Hard delete user (path adjusted to avoid conflict)

module.exports = router;