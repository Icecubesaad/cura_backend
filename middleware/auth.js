const jwt = require('jsonwebtoken');
const User = require('../models/User');
const mongoose = require('mongoose');

// Middleware to authenticate JWT tokens
const authenticateToken = async (req, res, next) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN
    
    if (!token) {
      return res.status(401).json({ 
        success: false, 
        error: 'Access token required' 
      });
    }
    // console.log('authHeader')
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
    
    // Method 1: Let Mongoose handle the ObjectId conversion automatically
    console.log(decoded.id)
    const user = await User.findById(decoded.id).select('-password');
    
    // Alternative Method 2: If you need explicit ObjectId conversion
    // const userId = mongoose.Types.ObjectId.isValid(decoded.id) 
    //   ? new mongoose.Types.ObjectId(decoded.id)
    //   : null;
    // 
    // if (!userId) {
    //   return res.status(401).json({ 
    //     success: false, 
    //     error: 'Invalid user ID format' 
    //   });
    // }
    // const user = await User.findOne({ _id: userId }).select('-password');
    
    // Alternative Method 3: Direct string comparison (if your IDs are stored as strings)
    // const user = await User.findOne({ _id: decoded.id }).select('-password');
    
    if (!user || !user.isActive) {
      return res.status(401).json({ 
        success: false, 
        error: 'Invalid or inactive user' 
      });
    }
    
    req.user = user;
    // console.log(user)
    next();
  } catch (error) {
    console.error('Auth middleware error:', error);
    
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ 
        success: false, 
        error: 'Token expired' 
      });
    }
    
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({ 
        success: false, 
        error: 'Invalid token' 
      });
    }
    
    if (error.name === 'CastError') {
      return res.status(401).json({ 
        success: false, 
        error: 'Invalid user ID format' 
      });
    }

    return res.status(500).json({ 
      success: false, 
      error: 'Authentication failed' 
    });
  }
};

// Middleware to authorize specific roles
const authorizeRoles = (allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ 
        success: false, 
        error: 'Authentication required' 
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ 
        success: false, 
        error: `Access denied. Required roles: ${allowedRoles.join(', ')}` 
      });
    }

    next();
  };
};

// Middleware for optional authentication (user may or may not be logged in)
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
      req.user = null;
      return next();
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
    const user = await User.findById(decoded.id).select('-password');
    
    if (user && user.isActive) {
      req.user = user;
    } else {
      req.user = null;
    }

    next();
  } catch (error) {
    // If token is invalid, just proceed without user
    req.user = null;
    next();
  }
};

// Middleware to check if user owns the resource or is admin
const checkOwnership = (resourceField = 'userId') => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ 
        success: false, 
        error: 'Authentication required' 
      });
    }

    // Admin can access everything
    if (req.user.role === 'admin') {
      return next();
    }

    // Check if user owns the resource
    const resourceUserId = req.params[resourceField] || req.body[resourceField];
    
    if (!resourceUserId || resourceUserId.toString() !== req.user.id.toString()) {
      return res.status(403).json({ 
        success: false, 
        error: 'Access denied. You can only access your own resources' 
      });
    }

    next();
  };
};

// Middleware to validate pharmacy/vendor permissions
const checkBusinessPermission = async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({ 
        success: false, 
        error: 'Authentication required' 
      });
    }

    // Admin has all permissions
    if (req.user.role === 'admin') {
      return next();
    }

    // Check if user is pharmacy or vendor
    if (!['pharmacy', 'vendor'].includes(req.user.role)) {
      return res.status(403).json({ 
        success: false, 
        error: 'Business account required' 
      });
    }

    // Check if account is verified
    if (!req.user.isVerified) {
      return res.status(403).json({ 
        success: false, 
        error: 'Account must be verified to perform this action' 
      });
    }

    next();
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: 'Permission check failed' 
    });
  }
};

const validateRequest = (schema) => {
  return (req, res, next) => {
    const { error } = schema.validate(req.body);
    
    if (error) {
      return res.status(400).json({
        success: false,
        error: 'Validation failed',
        details: error.details.map(detail => detail.message)
      });
    }

    next();
  };
};

// Middleware to log API requests
const logRequests = (req, res, next) => {
  const start = Date.now();
  
  res.on('finish', () => {
    const duration = Date.now() - start;
    const logData = {
      method: req.method,
      url: req.originalUrl,
      status: res.statusCode,
      duration: `${duration}ms`,
      userAgent: req.get('User-Agent'),
      ip: req.ip || req.connection.remoteAddress,
      userId: req.user?.id || 'anonymous',
      timestamp: new Date().toISOString()
    };
    
    console.log('API Request:', JSON.stringify(logData));
  });
  
  next();
};

module.exports = {
  authenticateToken,
  authorizeRoles,
  optionalAuth,
  checkOwnership,
  checkBusinessPermission,
  validateRequest,
  logRequests
};