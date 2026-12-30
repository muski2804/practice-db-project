const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },

    username: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },

    phone: {
      type: String,
      trim: true,
      default: ''
    },

    address: {
      type: String,
      trim: true,
      default: ''
    },

    password: {
      type: String,
      required: true
    },

    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user'
    }
  },
  {
    timestamps: true
  }
);

// Validate administrator username.
userSchema.pre('validate', function () {
  const adminPattern = /^adm_sec_[a-z0-9]{6,}$/;

  if (!this.username) {
    throw new Error('Username is required.');
  }

  const isAdminUsername = adminPattern.test(
    this.username.toLowerCase()
  );

  if (isAdminUsername) {
    this.role = 'admin';
  } else if (this.role === 'admin') {
    throw new Error(
      'Invalid administrator username format.'
    );
  }

  if (
    !isAdminUsername &&
    (
      this.username.toLowerCase().includes('admin') ||
      this.username.toLowerCase().includes('root')
    )
  ) {
    throw new Error('This username is restricted.');
  }
});

module.exports = mongoose.model('User', userSchema);