const express = require('express');
const router = express.Router();
const PromoCode = require('../models/PromoCode');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

// GET /api/promo-codes - Get all promo codes (admin only)
router.get('/', authenticateToken, authorizeRoles(['admin']), async (req, res) => {
  try {
    const promoCodes = await PromoCode.find()
      .populate('createdBy', 'name email')
      .sort({ createdAt: -1 });
    
    res.json({
      success: true,
      data: promoCodes
    });
  } catch (error) {
    console.error('Error fetching promo codes:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch promo codes'
    });
  }
});

// POST /api/promo-codes - Create new promo code (admin only)
router.post('/', authenticateToken, authorizeRoles(['admin']), async (req, res) => {
  try {
    const {
      name,
      discount,
      minimumOrder,
      enabled,
      maxUsage,
      validFrom,
      validUntil
    } = req.body;

    // Validate required fields
    if (!name || discount === undefined || minimumOrder === undefined) {
      return res.status(400).json({
        success: false,
        error: 'Name, discount, and minimum order are required'
      });
    }

    // Check if promo code already exists
    const existingPromo = await PromoCode.findOne({ name: name.toUpperCase() });
    if (existingPromo) {
      return res.status(400).json({
        success: false,
        error: 'Promo code already exists'
      });
    }

    const promoCode = new PromoCode({
      name: name.toUpperCase(),
      discount,
      minimumOrder,
      enabled: enabled !== undefined ? enabled : true,
      maxUsage,
      validFrom: validFrom ? new Date(validFrom) : undefined,
      validUntil: validUntil ? new Date(validUntil) : undefined,
      createdBy: req.user.id
    });

    await promoCode.save();

    res.status(201).json({
      success: true,
      data: promoCode,
      message: 'Promo code created successfully'
    });
  } catch (error) {
    console.error('Error creating promo code:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to create promo code'
    });
  }
});

// PUT /api/promo-codes/:id - Update promo code (admin only)
router.put('/:id', authenticateToken, authorizeRoles(['admin']), async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    // Remove fields that shouldn't be updated directly
    delete updates.usageCount;
    delete updates.createdBy;

    const promoCode = await PromoCode.findByIdAndUpdate(
      id,
      updates,
      { new: true, runValidators: true }
    );

    if (!promoCode) {
      return res.status(404).json({
        success: false,
        error: 'Promo code not found'
      });
    }

    res.json({
      success: true,
      data: promoCode,
      message: 'Promo code updated successfully'
    });
  } catch (error) {
    console.error('Error updating promo code:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to update promo code'
    });
  }
});

// DELETE /api/promo-codes/:id - Delete promo code (admin only)
router.delete('/:id', authenticateToken, authorizeRoles(['admin']), async (req, res) => {
  try {
    const { id } = req.params;

    const promoCode = await PromoCode.findByIdAndDelete(id);

    if (!promoCode) {
      return res.status(404).json({
        success: false,
        error: 'Promo code not found'
      });
    }

    res.json({
      success: true,
      message: 'Promo code deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting promo code:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to delete promo code'
    });
  }
});

// POST /api/promo-codes/validate - Validate and apply promo code
router.post('/validate', authenticateToken, async (req, res) => {
  try {
    const { promoCode, orderTotal } = req.body;

    if (!promoCode || orderTotal === undefined) {
      return res.status(400).json({
        success: false,
        error: 'Promo code and order total are required'
      });
    }

    // Find the promo code
    const promo = await PromoCode.findOne({ 
      name: promoCode.toUpperCase(),
      enabled: true 
    });

    if (!promo) {
      return res.status(404).json({
        success: false,
        error: 'Invalid promo code'
      });
    }

    // Validate the promo code
    const validation = promo.isValid(orderTotal);
    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        error: validation.reason
      });
    }

    // Calculate discount
    const discountResult = promo.calculateDiscount(orderTotal);
    
    res.json({
      success: true,
      data: {
        promoCode: promo.name,
        discount: discountResult.discount,
        discountPercentage: promo.discount,
        minimumOrder: promo.minimumOrder,
        newTotal: orderTotal - discountResult.discount
      },
      message: `Promo code applied! ${promo.discount}% discount`
    });
  } catch (error) {
    console.error('Error validating promo code:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to validate promo code'
    });
  }
});

module.exports = router;
