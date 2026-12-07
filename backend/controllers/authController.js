const User = require("../models/User");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const registerUser = async (req, res) => {
    try {
        const { name, email, password } = req.body;

        // 1. Check required fields
        if (!name || !email || !password) {
            return res.status(400).json({
                message: "Name, email and password are required.",
            });
        }

        // 2. Normalize input
        const normalizedName = name.trim();
        const normalizedEmail = email.trim().toLowerCase();

        // 3. Validate name
        if (!normalizedName) {
            return res.status(400).json({
                message: "Name cannot be empty.",
            });
        }

        // 4. Validate email format
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!emailRegex.test(normalizedEmail)) {
            return res.status(400).json({
                message: "Please enter a valid email address.",
            });
        }

        // 5. Validate password
        if (typeof password !== "string" || password.length < 6) {
            return res.status(400).json({
                message: "Password must contain at least 6 characters.",
            });
        }

        // 6. Check whether user already exists
        const userExists = await User.findOne({
            email: normalizedEmail,
        });

        if (userExists) {
            return res.status(409).json({
                message: "User already exists.",
            });
        }

        // 7. Hash password
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        // 8. Create user
        const user = await User.create({
            name: normalizedName,
            email: normalizedEmail,
            password: hashedPassword,
        });

        // 9. Exclude password before sending response
        const safeUser = user.toObject();
        delete safeUser.password;

        return res.status(201).json({
            message: "User Registered",
            user: safeUser,
        });
    } catch (error) {
        // Handle duplicate email race condition
        if (error.code === 11000) {
            return res.status(409).json({
                message: "User already exists.",
            });
        }

        console.error("Registration error:", error);

        return res.status(500).json({
            message: "Registration failed. Please try again.",
        });
    }
};

const loginUser = async (req, res) => {
    try {
        const { email, password } = req.body;

        const user = await User.findOne({ email });

        if (!user) {
            return res.status(400).json({
                message: "Invalid Email or Password",
            });
        }

        const isMatch = await bcrypt.compare(password, user.password);

        if (!isMatch) {
            return res.status(400).json({
                message: "Invalid Email or Password",
            });
        }

        const token = jwt.sign(
            {
                id: user._id,
            },
            process.env.JWT_SECRET,
            {
                expiresIn: "7d",
            }
        );

        res.status(200).json({
            message: "Login Successful",
            token,
        });
    } catch (error) {
        res.status(500).json({
            message: error.message,
        });
    }
};

const getMe = async (req, res) => {
    res.status(200).json(req.user);
};

const updateMe = async (req, res) => {
    try {
        const { name, email, college, github, linkedin, skills } = req.body;

        if (name !== undefined) {
            if (typeof name !== "string" || !name.trim())
                return res.status(400).json({ message: "Name is required" });
            req.user.name = name.trim();
        }
        if (email !== undefined) {
            if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
                return res.status(400).json({ message: "Please enter a valid email address" });
            }
            const normalizedEmail = email.trim().toLowerCase();
            const existing = await User.findOne({
                email: normalizedEmail,
                _id: { $ne: req.user._id },
            }).select("_id");
            if (existing) return res.status(409).json({ message: "That email is already in use" });
            req.user.email = normalizedEmail;
        }
        for (const field of ["college", "github", "linkedin"]) {
            if (req.body[field] !== undefined) {
                if (typeof req.body[field] !== "string")
                    return res.status(400).json({ message: `${field} must be text` });
                req.user[field] = req.body[field].trim().slice(0, 300);
            }
        }
        if (skills !== undefined) {
            if (!Array.isArray(skills) || skills.some((skill) => typeof skill !== "string")) {
                return res.status(400).json({ message: "Skills must be a list of text values" });
            }
            req.user.skills = [
                ...new Set(skills.map((skill) => skill.trim()).filter(Boolean)),
            ].slice(0, 30);
        }

        await req.user.save();
        const safeUser = req.user.toObject();
        delete safeUser.password;
        return res.status(200).json(safeUser);
    } catch (error) {
        if (error.code === 11000)
            return res.status(409).json({ message: "That email is already in use" });
        return res.status(500).json({ message: "Could not update your profile" });
    }
};

module.exports = {
    registerUser,
    loginUser,
    getMe,
    updateMe,
};
