const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Vendor = require('../models/Vendor')
const Pharmacy = require('../models/Pharmacy');
const { authenticateToken } = require('../middleware/auth');

// Helper function to generate unique referral code
const generateReferralCode = async () => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let attempts = 0;
  const maxAttempts = 10;
  
  while (attempts < maxAttempts) {
    let result = '';
    for (let i = 0; i < 8; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    
    // Check if this code already exists
    const existingUser = await User.findOne({ referralCode: result });
    if (!existingUser) {
      return result;
    }
    
    attempts++;
  }
  
  // If we can't generate a unique code after max attempts, throw error
  throw new Error('Unable to generate unique referral code');
};

// Apply stricter rate limiting for auth routes
router.get('/', async (req, res) => {
  try {
    // The .find({}) method without any arguments will return all documents in the collection.
    const users = await User.find({});
    
    // Respond with a status of 200 (OK) and the array of users in JSON format.
    res.status(200).json(users);
  } catch (err) {
    // If an error occurs, log it and send a 500 (Internal Server Error) response.
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

module.exports = router;
// POST register user
router.post('/register', async (req, res) => {
  try {
    const {
      name,
      firstName,
      lastName,
      nameAr,
      email,
      phone,
      whatsapp,
      password,
      role = 'customer',
      status,
      dateOfBirth,
      gender,
      addresses,
      businessName,
      businessNameAr,
      businessType,
      licenseNumber,
      taxNumber,
      cityId,
      governorateId,
      coordinates,
      businessAddress,
      workingHours,
      specialties,
      features
    } = req.body;

    // Validate required fields
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: 'Email and password are required'
      });
    }

    if (!firstName && !name) {
      return res.status(400).json({
        success: false,
        error: 'Name is required'
      });
    }

    // Create full name if firstName and lastName are provided
    const fullName = name || (firstName && lastName ? `${firstName} ${lastName}` : firstName || '');
    const whatsappNumber = whatsapp || phone;

    // Check if user already exists
    const existingUser = await User.findOne({ 
      $or: [{ email }, { phone }] 
    });

    if (existingUser) {
      return res.status(400).json({
        success: false,
        error: 'User with this email or phone already exists'
      });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Generate unique referral code
    const referralCode = await generateReferralCode();

    // Create user data
    const userData = {
      name: fullName,
      nameAr,
      email,
      phone,
      whatsappNumber,
      password: hashedPassword,
      role,
      currentStatus: status || 'pending', // Map frontend status to currentStatus field
      dateOfBirth,
      gender,
      addresses,
      businessName,
      businessNameAr,
      businessType,
      licenseNumber,
      taxNumber,
      cityId,
      governorateId,
      coordinates,
      businessAddress,
      workingHours,
      specialties,
      features,
      referralCode
    };

    const user = new User(userData);
    await user.save();
    console.log('user: ', userData)
    // Create role-specific profiles
    if (role === 'pharmacy') {
      const pharmacyData = {
        owner: user._id,
        name: businessName || fullName,
        nameAr: businessNameAr,
        licenseNumber: licenseNumber || 'TEMP-' + Date.now(), // Temporary license if not provided
        cityId: cityId || 'default-city',
        cityName: businessAddress?.city || addresses?.[0]?.city || 'Cairo',
        governorateId: governorateId || 'default-gov',
        phone,
        email,
        address: {
          street: businessAddress?.street || addresses?.[0]?.street || 'Default Street',
          area: businessAddress?.area || '',
          city: businessAddress?.city || addresses?.[0]?.city || 'Cairo',
          state: businessAddress?.governorate || addresses?.[0]?.governorate || 'Cairo',
          zipCode: businessAddress?.zipCode || '12345',
          country: 'Egypt',
          landmark: businessAddress?.landmark || ''
        },
        coordinates: coordinates || { lat: 30.0444, lng: 31.2357 }, // Default Cairo coordinates
        workingHours: workingHours || { 
          open: '09:00', 
          close: '22:00', 
          is24Hours: false 
        },
        specialties: specialties || [],
        features: features || [],
        deliveryService: false,
        isActive: true,
        isVerified: false,
        createdBy: user._id
      };

      const pharmacy = new Pharmacy(pharmacyData);
      await pharmacy.save();
    } else if (role === 'vendor') {
      const vendorData = {
        vendorName: businessName || fullName,
        vendorNameAr: businessNameAr,
        vendorType: req.body.supplierType || 'distributor',
        businessLicense: licenseNumber,
        taxNumber,
        registrationNumber: req.body.registrationNumber,
        contactPerson: fullName,
        email,
        phone,
        alternatePhone: req.body.alternatePhone,
        website: req.body.website,
        address: {
          street: businessAddress?.street || addresses?.[0]?.street || '',
          area: businessAddress?.area || '',
          cityId: cityId || '',
          cityName: businessAddress?.city || addresses?.[0]?.city || '',
          governorateId: governorateId || '',
          governorateName: businessAddress?.governorate || addresses?.[0]?.governorate || '',
          postalCode: req.body.postalCode,
          country: 'Egypt'
        },
        coordinates,
        establishedYear: req.body.establishedYear,
        specializations: req.body.productCategories || [],
        certifications: req.body.certifications || [],
        serviceAreas: [businessAddress?.city || addresses?.[0]?.city].filter(Boolean),
        paymentTerms: req.body.paymentTerms || 'Net 30',
        minimumOrderValue: req.body.minimumOrderValue || 0,
        creditLimit: req.body.creditLimit,
        discountPolicy: req.body.discountPolicy,
        returnPolicy: req.body.returnPolicy,
        warrantyTerms: req.body.warrantyTerms,
        commission: req.body.commission || 0,
        workingHours: {
          monday: { open: '09:00', close: '17:00', isClosed: false },
          tuesday: { open: '09:00', close: '17:00', isClosed: false },
          wednesday: { open: '09:00', close: '17:00', isClosed: false },
          thursday: { open: '09:00', close: '17:00', isClosed: false },
          friday: { open: '09:00', close: '17:00', isClosed: false },
          saturday: { open: '09:00', close: '14:00', isClosed: false },
          sunday: { open: '09:00', close: '14:00', isClosed: true }
        },
        hasOwnDelivery: req.body.hasOwnDelivery || false,
        deliveryPartners: req.body.deliveryPartners || [],
        deliveryZones: [businessAddress?.city || addresses?.[0]?.city].filter(Boolean),
        expressDeliveryAvailable: req.body.expressDeliveryAvailable || false,
        apiIntegrationEnabled: false,
        lowStockThreshold: req.body.lowStockThreshold || 10,
        notificationPreferences: {
          orderUpdates: true,
          stockAlerts: true,
          paymentReminders: true,
          promotional: false
        },
        notes: req.body.notes || '',
        isActive: true,
        isVerified: false
      };

      const vendor = new Vendor(vendorData);
      await vendor.save();
    }

    // Generate JWT token
    const token = jwt.sign(
      { id: user._id, role: user.role },
      process.env.JWT_SECRET || 'your-secret-key',
      { expiresIn: '7d' }
    );

    // Remove password from response
    const userResponse = user.toObject();
    delete userResponse.password;
    console.log('registered')
    
    // Create role-specific success message
    let successMessage = 'User registered successfully';
    if (role === 'pharmacy') {
      successMessage = 'Pharmacy account created successfully. Pharmacy profile has been set up.';
    } else if (role === 'vendor') {
      successMessage = 'Vendor account created successfully. Vendor profile has been set up.';
    } else if (role === 'doctor') {
      successMessage = 'Doctor account created successfully.';
    } else if (role === 'customer') {
      successMessage = 'Customer account created successfully.';
    } else {
      successMessage = `${role.charAt(0).toUpperCase() + role.slice(1)} account created successfully.`;
    }
    
    res.status(201).json({
      success: true,
      message: successMessage,
      data: {
        user: userResponse,
        token,
        expiresIn: '7d'
      }
    });

  } catch (error) {
    console.error('Registration error:', error);
    
    // Handle validation errors specifically
    if (error.name === 'ValidationError') {
      const validationErrors = Object.values(error.errors).map(err => err.message);
      return res.status(400).json({
        success: false,
        error: 'Validation failed',
        details: validationErrors.join(', '),
        validationErrors: validationErrors
      });
    }
    
    // Handle duplicate key errors
    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern)[0];
      return res.status(400).json({
        success: false,
        error: `${field} already exists`,
        details: `A user with this ${field} already exists`
      });
    }
    
    res.status(500).json({
      success: false,
      error: 'Registration failed',
      details: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// POST login user
router.post('/login', async (req, res) => {
  try {
    const { email, password, rememberMe = false } = req.body;
    // Find user by email
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Invalid email or password'
      });
    }

    // Check if user is active
    // if (!user.isActive) {
    //   return res.status(401).json({
    //     success: false,
    //     error: 'Account is deactivated. Please contact support'
    //   });
    // }

    // Verify password
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        error: 'Invalid email or password'
      });
    }

    // Update last login
    user.lastLoginAt = new Date();
    await user.save();

    // Generate JWT token
    const expiresIn = rememberMe ? '30d' : '7d';
    const token = jwt.sign(
      { id: user._id, role: user.role },
      process.env.JWT_SECRET || 'your-secret-key',
      { expiresIn }
    );

    // Remove password from response
    const userResponse = user.toObject();
    delete userResponse.password;

    // Get additional profile data based on role
    let additionalData = {};
    if (user.role === 'pharmacy') {
      additionalData.pharmacy = await Pharmacy.findOne({ owner: user._id });
    }
    if (user.role === 'vendor') {
      console.log('finding vendor for contact perosn', userResponse.name)
      additionalData.vendor = await Vendor.findOne({ contactPerson: userResponse.name });
    }
    console.log('login complete')
    res.json({
      success: true,
      message: 'Login successful',
      data: {
        user: userResponse,
        ...additionalData,
        token,
        expiresIn 
      }
    });

  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      success: false,
      error: 'Login failed'
    });
  }
});

// POST refresh token
router.post('/refresh', authenticateToken, async (req, res) => {
  try {
    // Generate new token
    const token = jwt.sign(
      { id: req.user._id, role: req.user.role },
      process.env.JWT_SECRET || 'your-secret-key',
      { expiresIn: '7d' }
    );

    res.json({
      success: true,
      data: {
        token,
        expiresIn: '7d'
      }
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Token refresh failed'
    });
  }
});

// GET current user profile
router.get('/me', authenticateToken, async (req, res) => {
  try {
    // console.log('getting user',req.user.id)
const user = await User.findById(req.user.id).select('-password');
    // console.log(user)
    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'User not found'
      });
    }
    // console.log('user verifying', user)
    // Get additional profile data based on role
    let additionalData = {};
    if (user.role === 'pharmacy') {
      additionalData.pharmacy = await Pharmacy.findOne({ owner: user._id });
    }
    if (user.role === 'vendor') {
      // console.log('finding vendor for contact perosn', user.name)
      additionalData.vendor = await Vendor.findOne({ contactPerson: user.name });
    }

    res.json({
      success: true,
      data: {
        user,
        ...additionalData
      }
    });

  } catch (error) {
    console.log(error)
    res.status(500).json({
      success: false,
      error: 'Failed to get user profile'
    });
  }
});

// PUT update user profile
router.put('/edit', authenticateToken, async (req, res) => {
  try {
    const updateData = { ...req.body };
    
    // Remove sensitive fields that shouldn't be updated via this route
    delete updateData._id; 
    delete updateData.password;
    delete updateData.role;
    delete updateData.isActive;
    delete updateData.isVerified;
    delete updateData.email

    console.log(req.body)
    const user = await User.findByIdAndUpdate(
      req.user.id,
      updateData,
    ).select('-password');

    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'User not found'
      });
    }

    res.json({
      success: true,
      message: 'Profile updated successfully',
      data: { user }
    });

  } catch (error) {
    console.log(error)
    res.status(500).json({
      success: false,
      error: 'Failed to update profile'
    });
  }
});

// PUT change password
router.put('/change-password', authenticateToken, async (req, res) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body;

    if (!currentPassword || !newPassword || !confirmPassword) {
      return res.status(400).json({
        success: false,
        error: 'All password fields are required'
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        error: 'New password and confirmation do not match'
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        error: 'New password must be at least 6 characters long'
      });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'User not found'
      });
    }

    // Verify current password
    const isCurrentPasswordValid = await bcrypt.compare(currentPassword, user.password);
    if (!isCurrentPasswordValid) {
      return res.status(401).json({
        success: false,
        error: 'Current password is incorrect'
      });
    }

    // Hash new password
    const hashedNewPassword = await bcrypt.hash(newPassword, 12);
    user.password = hashedNewPassword;
    await user.save();

    res.json({
      success: true,
      message: 'Password changed successfully'
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to change password'
    });
  }
});

// POST logout (client-side mainly, but we can blacklist tokens if needed)
router.post('/logout', authenticateToken, async (req, res) => {
  try {
    // In a production app, you might want to blacklist the token
    // For now, we'll just send a success response
    
    res.json({
      success: true,
      message: 'Logged out successfully'
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Logout failed'
    });
  }
});

// POST forgot password
router.post('/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        error: 'Email is required'
      });
    }

    const user = await User.findOne({ email });
    if (!user) {
      // Don't reveal if email exists or not
      return res.json({
        success: true,
        message: 'If the email exists, a reset link has been sent'
      });
    }

    // In a real app, you would:
    // 1. Generate a reset token
    // 2. Save it to the database with expiration
    // 3. Send email with reset link
    
    // For now, just return success
    res.json({
      success: true,
      message: 'If the email exists, a reset link has been sent'
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to process password reset request'
    });
  }
});

// POST reset password
router.post('/reset-password', async (req, res) => {
  try {
    const { token, newPassword, confirmPassword } = req.body;

    if (!token || !newPassword || !confirmPassword) {
      return res.status(400).json({
        success: false,
        error: 'All fields are required'
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        error: 'Passwords do not match'
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        error: 'Password must be at least 6 characters long'
      });
    }

    // In a real app, you would:
    // 1. Verify the reset token
    // 2. Check if it's not expired
    // 3. Find the user and update password
    
    res.json({
      success: true,
      message: 'Password reset successfully'
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to reset password'
    });
  }
});

// POST verify email
router.post('/verify-email', authenticateToken, async (req, res) => {
  try {
    const { verificationCode } = req.body;

    if (!verificationCode) {
      return res.status(400).json({
        success: false,
        error: 'Verification code is required'
      });
    }

    // In a real app, you would verify the code
    // For now, just mark as verified
    
    const user = await User.findByIdAndUpdate(
      req.user.id,
      { 
        isVerified: true,
        emailVerifiedAt: new Date()
      },
      { new: true }
    ).select('-password');

    res.json({
      success: true,
      message: 'Email verified successfully',
      data: { user }
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Email verification failed'
    });
  }
});

// POST resend verification email
router.post('/resend-verification', authenticateToken, async (req, res) => {
  try {
    // In a real app, you would send a new verification email
    
    res.json({
      success: true,
      message: 'Verification email sent'
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to send verification email'
    });
  }
});

// GET check email availability
router.get('/check-email/:email', async (req, res) => {
  try {
    const user = await User.findOne({ email: req.params.email });
    
    res.json({
      success: true,
      data: {
        available: !user,
        email: req.params.email
      }
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to check email availability'
    });
  }
});

// GET check phone availability
router.get('/check-phone/:phone', async (req, res) => {
  try {
    const user = await User.findOne({ phone: req.params.phone });
    
    res.json({
      success: true,
      data: {
        available: !user,
        phone: req.params.phone
      }
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to check phone availability'
    });
  }
});

// GET user orders with populated details
router.get('/orders', authenticateToken, async (req, res) => {
  try {
    const { page = 1, limit = 10, status, sort = '-createdAt' } = req.query;

    console.log('📋 Getting orders for user:', req.user.id);

    // Get user with populated orders
    const user = await User.findById(req.user.id)
      .populate({
        path: 'order',
        populate: [
          { path: 'customerId', select: 'name phone email' },
          { path: 'pharmacyId', select: 'businessName phone address' },
          { path: 'vendorId', select: 'vendorName phone address' },
          { path: 'items.productId', select: 'name nameAr images category manufacturer' },
          { path: 'items.prescription.prescription' }
        ],
        options: {
          sort: sort,
          skip: (parseInt(page) - 1) * parseInt(limit),
          limit: parseInt(limit)
        }
      });

    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'User not found'
      });
    }

    // Apply additional filters if provided
    let filteredOrders = user.order || [];

    if (status) {
      filteredOrders = filteredOrders.filter(order => order.status === status);
    }

    console.log(`✅ Found ${filteredOrders.length} orders for user`);

    // Get total count for pagination (without filters)
    const totalOrders = user.order ? user.order.length : 0;

    res.json({
      success: true,
      data: filteredOrders,
      pagination: {
        current: parseInt(page),
        total: Math.ceil(totalOrders / limit),
        count: filteredOrders.length,
        totalRecords: totalOrders
      },
      message: `Found ${filteredOrders.length} orders`
    });

  } catch (error) {
    console.error('❌ Error fetching user orders:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch orders',
      details: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

module.exports = router;