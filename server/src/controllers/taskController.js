const Task = require('../models/taskModel'); 

// CREATE TASK (Linked to logged-in user and checks if title already exists for that user)
const createTask = async (req, res) => {
    try {
        const { title, description, status } = req.body;

        if (!title || !description || !status) {
            return res.status(400).json({
                message: "Title, description and status are required" 
            });
        }

        // Check if task with this title already exists for this specific user
        const existingTask = await Task.findOne({ title, user: req.user.id });
        if (existingTask) {
            return res.status(400).json({
                message: "Task already exists"
            });
        }

        const newTask = await Task.create({
            title,
            description,
            status,
            user: req.user.id // Links task to authenticated user
        });

        return res.status(201).json({
            message: "Task created successfully",
            task: newTask
        });

    } catch (error) {
        return res.status(400).json({
            message: `Error occurred: ${error.message}`
        });
    }
};

const getTask = async (req, res) => {
    try {
        const tasks = await Task.find({ user: req.user.id, isDeleted: false }); 
        return res.status(200).json(tasks); 
    } catch (error) {
        return res.status(500).json({
            message: `Error occurred: ${error.message}`
        });
    }
};

// UPDATE TASK (Ensures user can only update their own tasks)
const updateTask = async (req, res) => { 
    try {
        const task = await Task.findOneAndUpdate(
            { _id: req.params.id, user: req.user.id }, 
            req.body, 
            { new: true, runValidators: true }
        );

        if (!task) {
            return res.status(404).json({
                message: "Task not found or unauthorized"
            });
        }

        return res.status(200).json({
            message: "Task updated successfully",
            task
        });
    } catch (error) {
        return res.status(400).json({
            message: `Error occurred while updating: ${error.message}`
        });
    }
};

const softDeleteTask = async (req, res) => { 
    try {
        const task = await Task.findOneAndUpdate(
            { _id: req.params.id, user: req.user.id }, 
            { isDeleted: true, deletedAt: new Date() },
            { new: true }
        );
    
        if (!task) { // Fixed typo from !tasks to !task
            return res.status(404).json({
                message: "Task not found or unauthorized"
            });
        }

        return res.status(200).json({
            message: "Task soft deleted successfully",
            task
        });
    } catch (error) {
        return res.status(400).json({
            message: `Error occurred while updating: ${error.message}`
        });
    }
};

// HARD DELETE TASK (Ensures user can only hard delete their own tasks)
const hardDeleteTask = async (req, res) => {
    try {
        const task = await Task.findOneAndDelete({ 
            _id: req.params.id, 
            user: req.user.id // Ensures ownership
        });

        if (!task) {
            return res.status(404).json({
                message: "Task not found or unauthorized"
            });
        }

        return res.status(200).json({
            message: "Task hard deleted successfully"
        });
    } catch (error) {
        return res.status(400).json({
            message: error.message
        });
    }
};

module.exports = {
    createTask,
    getTask,
    updateTask,
    softDeleteTask,
    hardDeleteTask
};