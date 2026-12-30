const mongoose = require('mongoose');

const taskSchema = new mongoose.Schema(
    {
        title: {
            type: String,
            required: true
        },
        description: {
            type: String,
            required: true
        },
        status: {
            type: String,
            enum: ['Done', 'Pending', 'InPogress'],
            required: true
        },
        dueDate: {
            type: Date,
            default: null
        },
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true
        },
        isDeleted: {
            type: Boolean,
            default: false
        },
        deletedAt: {
            type: Date,
            default: null
        }
    },
    { 
        timestamps: true // ✅ Correctly placed inside the options object
    }
);

// ✅ Correctly compile and export the model
module.exports = mongoose.model('Task', taskSchema);