const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const User = require('../models/User');
const Pharmacy = require('../models/Pharmacy');
const Vendor = require('../models/Vendor');
const AdminSettings = require('../models/Admin');
const { Subscription } = require('../models/Subscription');
const Product = require('../models/Product');
const { Governorate, City } = require('../models/Location');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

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

// Admin authentication middleware
const adminOnly = [authenticateToken, authorizeRoles(['admin'])];

// =================== USER MANAGEMENT ===================

// GET all users with filters
router.get('/users', ...adminOnly, async (req, res) => {
  try {
    const { role, isActive, isVerified, currentStatus, page = 1, limit = 20, search } = req.query;
    
    let query = {};
    if (role) query.role = role;
    if (isActive !== undefined) query.isActive = isActive === 'true';
    if (isVerified !== undefined) query.isVerified = isVerified === 'true';
    if (currentStatus) query.currentStatus = currentStatus;
    
    if (search) {
      const searchRegex = new RegExp(search, 'i');
      query.$or = [
        { name: searchRegex },
        { email: searchRegex },
        { phone: searchRegex },
        { whatsappNumber: searchRegex },
        { businessName: searchRegex },
        { referralCode: searchRegex }
      ];
    }

    const users = await User.find(query)
      .select('-password')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await User.countDocuments(query);

    res.json({
      success: true,
      data: users,
      pagination: {
        current: parseInt(page),
        total: Math.ceil(total / limit),
        count: users.length,
        totalRecords: total
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET user by ID
router.get('/users/:id', ...adminOnly, async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('-password');
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    // Get additional details based on user role
    let additionalData = {};
    if (user.role === 'pharmacy') {
      additionalData.pharmacy = await Pharmacy.findOne({ owner: user._id });
    } else if (user.role === 'vendor') {
      additionalData.vendor = await Vendor.findOne({ owner: user._id });
    }

    res.json({ success: true, data: { ...user.toObject(), ...additionalData } });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST create user
router.post('/users', ...adminOnly, async (req, res) => {
  try {
    const {
      name,
      nameAr,
      email,
      phone,
      whatsappNumber,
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
      features,
      ...otherFields
    } = req.body;

    // Validate required fields
    if (!email || !password || !name) {
      return res.status(400).json({
        success: false,
        error: 'Name, email and password are required'
      });
    }
    
    // Check if email already exists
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
      name,
      nameAr,
      email,
      phone,
      whatsappNumber: whatsappNumber || phone, // Use phone as fallback if whatsappNumber not provided
      password: hashedPassword,
      role,
      currentStatus: status || 'active', // Map frontend status to currentStatus field (default to 'active' for admin-created users)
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
      referralCode,
      isVerified: true, // Admin-created users are automatically verified
      ...otherFields
    };

    const user = new User(userData);
    await user.save();

    let additionalData = {};

    // Create role-specific entities
    if (role === 'pharmacy') {
      // Create Pharmacy entity
      const pharmacyData = {
        owner: user._id,
        name: businessName,
        nameAr: businessNameAr,
        licenseNumber,
        cityId: cityId || 'ismailia-city',
        cityName: addresses?.[0]?.city || 'Ismailia City',
        governorateId: governorateId || 'ismailia',
        phone,
        email,
        address: {
          street: businessAddress?.street || addresses?.[0]?.street || '',
          area: businessAddress?.area || '',
          city: businessAddress?.city || addresses?.[0]?.city || 'Ismailia City',
          state: businessAddress?.governorate || addresses?.[0]?.governorate || 'Ismailia',
          zipCode: businessAddress?.zipCode || '',
          country: 'Egypt'
        },
        website: otherFields.website || '',
        addressAr: otherFields.addressAr || '',
        coordinates: coordinates || { lat: 30.5965, lng: 32.2715 },
        workingHours: workingHours || { open: '09:00', close: '22:00', is24Hours: false },
        specialties: specialties || [],
        specializations: specialties || [],
        features: features || [],
        services: ['prescription_filling', 'otc_medicines', 'home_delivery'],
        isActive: true,
        isVerified: true,
        verificationStatus: 'verified',
        verifiedAt: new Date(),
        verifiedBy: req.user.id,
        returnedOrder: [],
        productStatistics: {
          Inventory: []
        },
        createdBy: req.user.id
      };

      const pharmacy = new Pharmacy(pharmacyData);
      await pharmacy.save();

      additionalData.pharmacy = pharmacy;
    } else if (role === 'vendor') {
      // Create Vendor entity
      const vendorData = {
        vendorName: businessName,
        vendorNameAr: businessNameAr,
        vendorType: businessType || 'distributor',
        businessLicense: licenseNumber,
        taxNumber,
        contactPerson: name,
        email,
        phone,
        website: otherFields.website || '',
        address: {
          street: businessAddress?.street || addresses?.[0]?.street || '',
          area: businessAddress?.area || '',
          cityId: cityId || 'ismailia-city',
          cityName: addresses?.[0]?.city || 'Ismailia City',
          governorateId: governorateId || 'ismailia',
          governorateName: addresses?.[0]?.governorate || 'Ismailia',
          postalCode: businessAddress?.zipCode || '',
          country: 'Egypt'
        },
        coordinates: coordinates || { lat: 30.5945, lng: 32.2695 },
        workingHours: workingHours || {
          monday: { open: '08:00', close: '17:00', isClosed: false },
          tuesday: { open: '08:00', close: '17:00', isClosed: false },
          wednesday: { open: '08:00', close: '17:00', isClosed: false },
          thursday: { open: '08:00', close: '17:00', isClosed: false },
          friday: { open: '08:00', close: '17:00', isClosed: false },
          saturday: { open: '08:00', close: '14:00', isClosed: false },
          sunday: { open: '10:00', close: '16:00', isClosed: true }
        },
        specializations: specialties || [],
        serviceAreas: [cityId || 'ismailia-city'],
        products: [],
        paymentTerms: 'Net 30',
        minimumOrderValue: 500,
        hasOwnDelivery: true,
        deliveryZones: [cityId || 'ismailia-city'],
        isActive: true,
        isVerified: true,
        verifiedAt: new Date(),
        verifiedBy: req.user.id
      };

      const vendor = new Vendor(vendorData);
      await vendor.save();

      additionalData.vendor = vendor;
    }

    // Remove password from response
    const userResponse = user.toObject();
    delete userResponse.password;

    res.status(201).json({ 
      success: true, 
      data: { 
        user: userResponse,
        ...additionalData
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT update user
router.put('/users/:id', ...adminOnly, async (req, res) => {
  try {
    const {
      name,
      nameAr,
      email,
      phone,
      whatsappNumber,
      role,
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
      isActive,
      isVerified,
      ...otherFields
    } = req.body;

    // Don't allow password updates through this route (use dedicated password change route)
    const updateData = {
      name,
      nameAr,
      email,
      phone,
      whatsappNumber,
      role,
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
      isActive,
      isVerified,
      ...otherFields
    };

    // Remove undefined values
    Object.keys(updateData).forEach(key => updateData[key] === undefined && delete updateData[key]);

    const user = await User.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true, runValidators: true }
    ).select('-password');

    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    res.json({ success: true, data: user });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT activate/deactivate user (update status)
router.put('/users/:id/status', ...adminOnly, async (req, res) => {
  try {
    const { isActive, currentStatus } = req.body;
    
    // Prepare update object
    const updateData = {};
    if (isActive !== undefined) updateData.isActive = isActive;
    if (currentStatus !== undefined) updateData.currentStatus = currentStatus;
    
    const user = await User.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true }
    ).select('-password');

    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    res.json({ success: true, data: user });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT verify user
router.put('/users/:id/verify', ...adminOnly, async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { 
        isVerified: true,
        emailVerifiedAt: new Date()
      },
      { new: true }
    ).select('-password');

    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    res.json({ success: true, data: user });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE user
router.delete('/users/:id', ...adminOnly, async (req, res) => {
  try {
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    // Also delete related pharmacy/vendor data
    if (user.role === 'pharmacy') {
      await Pharmacy.findOneAndDelete({ owner: user._id });
    } else if (user.role === 'vendor') {
      await Vendor.findOneAndDelete({ owner: user._id });
    }

    res.json({ success: true, message: 'User deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// =================== PHARMACY MANAGEMENT ===================

// GET all pharmacies
router.get('/pharmacies', ...adminOnly, async (req, res) => {
  try {
    const { isActive, isVerified, cityId, page = 1, limit = 20, search } = req.query;
    
    let query = {};
    if (isActive !== undefined) query.isActive = isActive === 'true';
    if (isVerified !== undefined) query.isVerified = isVerified === 'true';
    if (cityId) query.cityId = cityId;
    
    if (search) {
      const searchRegex = new RegExp(search, 'i');
      query.$or = [
        { name: searchRegex },
        { nameAr: searchRegex },
        { phone: searchRegex },
        { email: searchRegex },
        { licenseNumber: searchRegex }
      ];
    }

    const pharmacies = await Pharmacy.find(query)
      .populate('owner', 'name email phone')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Pharmacy.countDocuments(query);

    res.json({
      success: true,
      data: pharmacies,
      pagination: {
        current: parseInt(page),
        total: Math.ceil(total / limit),
        count: pharmacies.length,
        totalRecords: total
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT update pharmacy
router.put('/pharmacies/:id', ...adminOnly, async (req, res) => {
  try {
    const pharmacy = await Pharmacy.findByIdAndUpdate(
      req.params.id,
      { ...req.body, updatedBy: req.user.id },
      { new: true, runValidators: true }
    ).populate('owner', 'name email');

    if (!pharmacy) {
      return res.status(404).json({ success: false, error: 'Pharmacy not found' });
    }

    res.json({ success: true, data: pharmacy });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT verify pharmacy
router.put('/pharmacies/:id/verify', ...adminOnly, async (req, res) => {
  try {
    const pharmacy = await Pharmacy.findByIdAndUpdate(
      req.params.id,
      { 
        isVerified: true,
        verifiedAt: new Date(),
        verifiedBy: req.user.id,
        verificationStatus: 'verified'
      },
      { new: true }
    );

    if (!pharmacy) {
      return res.status(404).json({ success: false, error: 'Pharmacy not found' });
    }

    res.json({ success: true, data: pharmacy });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE pharmacy
router.delete('/pharmacies/:id', ...adminOnly, async (req, res) => {
  try {
    const pharmacy = await Pharmacy.findByIdAndDelete(req.params.id);
    if (!pharmacy) {
      return res.status(404).json({ success: false, error: 'Pharmacy not found' });
    }

    res.json({ success: true, message: 'Pharmacy deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// =================== VENDOR MANAGEMENT ===================

// GET all vendors
router.get('/vendors', ...adminOnly, async (req, res) => {
  try {
    const { vendorType, isActive, isVerified, page = 1, limit = 20, search } = req.query;
    
    let query = {};
    if (vendorType) query.vendorType = vendorType;
    if (isActive !== undefined) query.isActive = isActive === 'true';
    if (isVerified !== undefined) query.isVerified = isVerified === 'true';
    
    if (search) {
      const searchRegex = new RegExp(search, 'i');
      query.$or = [
        { vendorName: searchRegex },
        { vendorNameAr: searchRegex },
        { phone: searchRegex },
        { email: searchRegex },
        { vendorCode: searchRegex }
      ];
    }

    const vendors = await Vendor.find(query)
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Vendor.countDocuments(query);

    res.json({
      success: true,
      data: vendors,
      pagination: {
        current: parseInt(page),
        total: Math.ceil(total / limit),
        count: vendors.length,
        totalRecords: total
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST create vendor
router.post('/vendors', ...adminOnly, async (req, res) => {
  try {
    const vendor = new Vendor(req.body);
    await vendor.save();

    res.status(201).json({ success: true, data: vendor });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT update vendor
router.put('/vendors/:id', ...adminOnly, async (req, res) => {
  try {
    const vendor = await Vendor.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true, runValidators: true }
    );

    if (!vendor) {
      return res.status(404).json({ success: false, error: 'Vendor not found' });
    }

    res.json({ success: true, data: vendor });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT verify vendor
router.put('/vendors/:id/verify', ...adminOnly, async (req, res) => {
  try {
    const vendor = await Vendor.findByIdAndUpdate(
      req.params.id,
      { 
        isVerified: true,
        verifiedAt: new Date(),
        verifiedBy: req.user.id
      },
      { new: true }
    );

    if (!vendor) {
      return res.status(404).json({ success: false, error: 'Vendor not found' });
    }

    res.json({ success: true, data: vendor });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE vendor
router.delete('/vendors/:id', ...adminOnly, async (req, res) => {
  try {
    const vendor = await Vendor.findByIdAndDelete(req.params.id);
    if (!vendor) {
      return res.status(404).json({ success: false, error: 'Vendor not found' });
    }

    res.json({ success: true, message: 'Vendor deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// =================== LOCATION MANAGEMENT ===================

// GET all governorates
router.get('/governorates', ...adminOnly, async (req, res) => {
  try {
    const governorates = await Governorate.find().sort({ nameEn: 1 });
    res.json({ success: true, data: governorates });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST create governorate
router.post('/governorates', ...adminOnly, async (req, res) => {
  try {
    const governorate = new Governorate(req.body);
    await governorate.save();

    res.status(201).json({ success: true, data: governorate });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT enable/disable governorate
router.put('/governorates/:id/toggle', ...adminOnly, async (req, res) => {
  try {
    const governorate = await Governorate.findById(req.params.id);
    if (!governorate) {
      return res.status(404).json({ success: false, error: 'Governorate not found' });
    }

    if (governorate.isEnabled) {
      governorate.disable();
    } else {
      governorate.enable(req.user.id);
    }

    await governorate.save();
    res.json({ success: true, data: governorate });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET all cities
router.get('/cities', ...adminOnly, async (req, res) => {
  try {
    const { governorateId } = req.query;
    let query = {};
    if (governorateId) query.governorateId = governorateId;

    const cities = await City.find(query)
      .populate('governorateId', 'nameEn nameAr')
      .sort({ nameEn: 1 });

    res.json({ success: true, data: cities });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST create city
router.post('/cities', ...adminOnly, async (req, res) => {
  try {
    const city = new City({ 
      ...req.body,
      enabledBy: req.user.id 
    });
    await city.save();

    res.status(201).json({ success: true, data: city });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT enable/disable city
router.put('/cities/:id/toggle', ...adminOnly, async (req, res) => {
  try {
    const city = await City.findById(req.params.id);
    if (!city) {
      return res.status(404).json({ success: false, error: 'City not found' });
    }

    if (city.isEnabled) {
      city.disable();
    } else {
      city.enable(req.user.id);
    }

    await city.save();
    res.json({ success: true, data: city });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// =================== ADMIN SETTINGS ===================

// GET admin settings
router.get('/settings', ...adminOnly, async (req, res) => {
  try {
    let settings = await AdminSettings.findOne();
    
    if (!settings) {
      // Create default settings if none exist
      settings = new AdminSettings({
        enabledGovernorateIds: ['ismailia'],
        enabledCityIds: ['ismailia-city'],
        defaultCity: 'ismailia-city',
        updatedBy: req.user.id
      });
      await settings.save();
    }

    res.json({ success: true, data: settings });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT update admin settings
router.put('/settings', ...adminOnly, async (req, res) => {
  try {
    let settings = await AdminSettings.findOne();
    
    if (!settings) {
      settings = new AdminSettings({
        ...req.body,
        updatedBy: req.user.id
      });
    } else {
      Object.assign(settings, {
        ...req.body,
        lastUpdated: new Date(),
        updatedBy: req.user.id
      });
    }

    await settings.save();

    res.json({ success: true, data: settings });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// =================== SUBSCRIPTION MANAGEMENT ===================

// GET all subscriptions
router.get('/subscriptions', ...adminOnly, async (req, res) => {
  try {
    console.log('getting subscriptions')
    const { status, customerId, page = 1, limit = 50, search } = req.query;
    
    let query = {};
    if (status) query.status = status;
    if (customerId) query.customerId = customerId;
    
    if (search) {
      const searchRegex = new RegExp(search, 'i');
      query.$or = [
        { customerId: searchRegex },
        { deliveryAddress: searchRegex }
      ];
    }

    const subscriptions = await Subscription.find(query)
      .populate({
        path: 'products.productId',
        select: 'name nameAr pricePerBox overallLowestPrice images manufacturer category'
      })
      .populate({
        path: 'customerId',
        select: 'name email phone address cityId governorateId'
      })
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);
      console.log(subscriptions)
    const total = await Subscription.countDocuments(query);

    res.json({
      success: true,
      data: subscriptions,
      pagination: {
        current: parseInt(page),
        total: Math.ceil(total / limit),
        count: subscriptions.length,
        totalRecords: total
      }
    });
  } catch (error) {
    console.error('Error fetching admin subscriptions:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET subscription by ID
router.get('/subscriptions/:id', ...adminOnly, async (req, res) => {
  try {
    const subscription = await Subscription.findById(req.params.id)
      .populate({
        path: 'products.productId',
        select: 'name nameAr pricePerBox overallLowestPrice images manufacturer category'
      })
      .populate({
        path: 'customerId',
        select: 'name email phone address cityId governorateId'
      })
      .populate('planId', 'name discount monthlyFee');

    if (!subscription) {
      return res.status(404).json({ success: false, error: 'Subscription not found' });
    }

    res.json({ success: true, data: subscription });
  } catch (error) {
    console.error('Error fetching subscription:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// PATCH update subscription status
router.patch('/subscriptions/:id/status', ...adminOnly, async (req, res) => {
  try {
    const { status } = req.body;
    
    if (!['active', 'paused', 'cancelled'].includes(status)) {
      return res.status(400).json({ 
        success: false, 
        error: 'Invalid status. Must be active, paused, or cancelled' 
      });
    }

    const subscription = await Subscription.findByIdAndUpdate(
      req.params.id,
      { 
        status,
        isActive: status === 'active',
        updatedAt: new Date()
      },
      { new: true }
    ).populate({
      path: 'products.productId',
      select: 'name nameAr pricePerBox overallLowestPrice images manufacturer category'
    });

    if (!subscription) {
      return res.status(404).json({ success: false, error: 'Subscription not found' });
    }

    res.json({ success: true, data: subscription });
  } catch (error) {
    console.error('Error updating subscription status:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST place order for subscription
router.post('/placeOrder/:id', authenticateToken, async (req, res) => {
  try {
    console.log('=== PLACE ORDER ENDPOINT HIT ===');
    console.log('Route params:', req.params);
    console.log('Subscription ID:', req.params.id);
    
    const subscriptionId = req.params.id;
    const { pharmacySelections, deliveryAddress, notes } = req.body;
    
    console.log('=== PLACE ORDER REQUEST ===');
    console.log('Request body:', JSON.stringify(req.body, null, 2));
    console.log('Pharmacy selections:', pharmacySelections);
    console.log('Pharmacy selections type:', typeof pharmacySelections);

    // Get subscription details with populated customer and product data
    const subscription = await Subscription.findById(subscriptionId)
      .populate({
        path: 'products.productId',
        select: 'name nameAr pricePerBox overallLowestPrice images manufacturer category'
      })
      .populate('customerId');

    // if (!subscription) {
    //   return res.status(404).json({ success: false, error: 'Subscription not found' });
    // }

    console.log('Pharmacy selections received:', pharmacySelections);
    console.log('Pharmacy selections keys:', Object.keys(pharmacySelections));

    // Process each product and calculate totals
    let subtotal = 0;
    let totalAmount = 0;
    const orderItems = [];
    let primaryPharmacyId = null;
    let primaryPharmacyName = null;

    for (const [productKey, pharmacyData] of Object.entries(pharmacySelections)) {
      console.log(`Processing product key: ${productKey}`);
      console.log(`Pharmacy data:`, pharmacyData);
      
      const { pharmacyId, pharmacyName, unitPrice, totalPrice } = pharmacyData;
      
      // Set primary pharmacy ID from the first pharmacy selection
      if (!primaryPharmacyId) {
        primaryPharmacyId = pharmacyId;
        primaryPharmacyName = pharmacyName;
      }
      
      // Find the corresponding product from subscription
      const productIndex = parseInt(productKey.split('-')[1]);
      const subscriptionProduct = subscription.products[productIndex];
      
      if (!subscriptionProduct) {
        console.log(`No subscription product found for index ${productIndex}`);
        continue;
      }
      
      console.log(`Found subscription product:`, subscriptionProduct);
      console.log(`Unit price: ${unitPrice}, Total price: ${totalPrice}`);
      
      // Use the calculated totalPrice from frontend (includes delivery fee)
      const finalTotalPrice = totalPrice || (unitPrice * subscriptionProduct.quantity);
      
      const orderItem = {
        productId: subscriptionProduct.productId,
        productName: subscriptionProduct.productId.name,
        productNameAr: subscriptionProduct.productId.nameAr,
        quantity: subscriptionProduct.quantity,
        unitPrice: unitPrice || 0,
        totalPrice: finalTotalPrice,
        pharmacyId: pharmacyId,
        pharmacyName: pharmacyName
      };
      
      orderItems.push(orderItem);
      subtotal += finalTotalPrice;
      
      console.log(`Added order item:`, orderItem);
      console.log(`Running subtotal: ${subtotal}`);
    }

    // Calculate totals
    console.log('Subtotal before discount:', subtotal);
    console.log('Subscription discount:', subscription.discount);
    
    const discountAmount = subscription.discount || 0;
    const discountedSubtotal = Math.max(0, subtotal - discountAmount); // Ensure non-negative
    const deliveryFee = 0; // Free delivery for subscriptions
    const taxAmount = 0;
    totalAmount = discountedSubtotal + deliveryFee + taxAmount;

    console.log('Final calculations:');
    console.log('Subtotal:', subtotal);
    console.log('Discount amount:', discountAmount);
    console.log('Discounted subtotal:', discountedSubtotal);
    console.log('Delivery fee:', deliveryFee);
    console.log('Tax amount:', taxAmount);
    console.log('Total amount:', totalAmount);

    // Generate order number
    const orderNumber = `SUB-${Date.now()}-${Math.random().toString(36).substr(2, 9).toUpperCase()}`;

    // Create order data
    const orderData = {
      orderNumber: orderNumber,
      customerId: subscription.customerId._id,
      customerName: subscription.customerId.name,
      customerPhone: subscription.customerId.phone,
      items: orderItems,
      subtotal: discountedSubtotal,
      deliveryFee: deliveryFee,
      discount: discountAmount,
      taxAmount: taxAmount,
      totalAmount: totalAmount,
      deliveryAddress: {
        street: (deliveryAddress || subscription.deliveryAddress)?.street || 'N/A',
        city: subscription.customerId.cityId || 'N/A',
        governorate: subscription.customerId.governorateId || 'N/A'
      },
      paymentMethod: 'subscription',
      pharmacyId: primaryPharmacyId,
      pharmacyName: primaryPharmacyName,
      vendorId: primaryPharmacyId,
      priority: 'normal',
      deliveryInstructions: notes || subscription.deliveryInstructions,
      orderType: 'subscription',
      cityId: subscription.customerId.cityId,
      governorateId: subscription.customerId.governorateId,
      prescriptionRequired: false,
      prescriptionVerified: true,
      isAssigned: true,
      assignedTo: primaryPharmacyId,
      assignedAt: new Date(),
      status: 'pending',
      paymentStatus: 'paid',
      subscriptionId: subscriptionId
    };
    
    console.log('Final order data before saving:', JSON.stringify(orderData, null, 2));

    // Create the order
    const Order = require('../models/Order');
    const order = new Order(orderData);
    console.log('Order object before save:', order);
    console.log('Order pharmacyId before save:', order.pharmacyId);
    console.log('Order items before save:', order.items.map(item => ({ productName: item.productName, pharmacyId: item.pharmacyId })));
    
    const savedOrder = await order.save();
    console.log('Order saved successfully with ID:', savedOrder._id);
    console.log('Saved order pharmacyId:', savedOrder.pharmacyId);
    console.log('Saved order items pharmacyIds:', savedOrder.items.map(item => ({ productName: item.productName, pharmacyId: item.pharmacyId })));

    // Update subscription's next delivery date
    const nextDelivery = subscription.calculateNextDelivery();
    subscription.nextDelivery = nextDelivery;
    await subscription.save();

    res.json({
      success: true,
      data: {
        order: savedOrder,
        message: 'Order placed successfully for subscription',
        nextDelivery
      }
    });
  } catch (error) {
    console.error('Error placing subscription order:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// =================== ANALYTICS AND REPORTS ===================

// GET dashboard analytics
router.get('/analytics/dashboard', ...adminOnly, async (req, res) => {
  try {
    const [
      totalUsers,
      totalPharmacies,
      totalVendors,
      activeUsers,
      verifiedPharmacies,
      verifiedVendors
    ] = await Promise.all([
      User.countDocuments(),
      Pharmacy.countDocuments(),
      Vendor.countDocuments(),
      User.countDocuments({ isActive: true }),
      Pharmacy.countDocuments({ isVerified: true }),
      Vendor.countDocuments({ isVerified: true })
    ]);

    // User distribution by role
    const usersByRole = await User.aggregate([
      { $group: { _id: '$role', count: { $sum: 1 } } }
    ]);

    // Recent registrations (last 30 days)
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const recentRegistrations = await User.countDocuments({
      createdAt: { $gte: thirtyDaysAgo }
    });

    const analytics = {
      overview: {
        totalUsers,
        totalPharmacies,
        totalVendors,
        activeUsers,
        verifiedPharmacies,
        verifiedVendors,
        recentRegistrations
      },
      usersByRole: usersByRole.reduce((acc, item) => {
        acc[item._id] = item.count;
        return acc;
      }, {}),
      verificationRates: {
        pharmacies: totalPharmacies > 0 ? (verifiedPharmacies / totalPharmacies) * 100 : 0,
        vendors: totalVendors > 0 ? (verifiedVendors / totalVendors) * 100 : 0
      }
    };

    res.json({ success: true, data: analytics });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;