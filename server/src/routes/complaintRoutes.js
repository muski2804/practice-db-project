const express = require('express');
const router = express.Router();
const Complaint = require('../models/complaintModel');

router.post('/', async (req, res) => {
  try {
    const { name, email, subject, message, userId } = req.body;
    if (!name || !email || !message) {
      return res.status(400).json({ message: 'Name, email, and message are required.' });
    }
    const complaint = await Complaint.create({
      userId: userId || null,
      name,
      email,
      subject: subject || 'Support Ticket',
      message,
    });
    res.status(201).json({ message: 'Complaint submitted.', complaint });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/', async (req, res) => {
  try {
    const complaints = await Complaint.find().sort({ createdAt: -1 }).lean();
    const unreadCount = complaints.filter((c) => !c.isReadByAdmin).length;
    res.json({ complaints, unreadCount });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.patch('/mark-read', async (req, res) => {
  try {
    await Complaint.updateMany({ isReadByAdmin: false }, { isReadByAdmin: true });
    res.json({ message: 'All complaints marked as read.' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.patch('/:id/resolve', async (req, res) => {
  try {
    const updated = await Complaint.findByIdAndUpdate(
      req.params.id,
      { status: 'Resolved', isReadByAdmin: true },
      { new: true }
    );
    if (!updated) return res.status(404).json({ message: 'Complaint not found.' });
    res.json({ complaint: updated });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.patch('/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    const updated = await Complaint.findByIdAndUpdate(
      req.params.id,
      { status, isReadByAdmin: true },
      { new: true }
    );
    if (!updated) return res.status(404).json({ message: 'Complaint not found.' });
    res.json({ complaint: updated });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;