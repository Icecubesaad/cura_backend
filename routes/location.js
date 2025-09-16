const express = require('express');
const router = express.Router();
const { Governorate, City } = require('../models/Location');
const AdminSettings = require('../models/Admin');

// ===========================================
// MISSING ENDPOINTS FROM FRONTEND INTEGRATION
// ===========================================

// POST - Create new city
router.post('/cities', async (req, res) => {
  try {
    const { nameEn, nameAr, governorateId, coordinates, estimatedPharmacyCount, estimatedDoctorCount } = req.body;
    console.log(req.body)
    // Validate required fields
    if (!nameEn || !nameAr || !governorateId || !coordinates) {
      return res.status(400).json({ 
        success: false, 
        error: 'Missing required fields: nameEn, nameAr, governorateId, coordinates' 
      });
    }

    // Check if governorate exists
    const governorate = await Governorate.findById(governorateId);
    if (!governorate) {
      return res.status(404).json({ success: false, error: 'Governorate not found' });
    }
    console.log(governorate)
    // Generate unique code
    const code = `${governorate.code}-${nameEn.toLowerCase().replace(/\s+/g, '-')}`;

    // Create new city
    const newCity = new City({
      code,
      nameEn,
      nameAr,
      coordinates,
      governorateId,
      governorateCode: governorate.code,
      governorateName: governorate.nameEn,
      governorateNameAr: governorate.nameAr,
      pharmacyCount: estimatedPharmacyCount || 0,
      doctorCount: estimatedDoctorCount || 0,
      isEnabled: false // New cities start disabled
    });

    await newCity.save();

    // Update governorate city count
    await governorate.updateStatistics();
    await governorate.save();

    res.json({ success: true, data: newCity });
  } catch (error) {
    if (error.code === 11000) {
      res.status(400).json({ success: false, error: 'City code already exists' });
    } else {
      console.log(error)
      res.status(500).json({ success: false, error: error.message });
    }
  }
});
router.get('/cities/governorate/:governorateId', async (req, res) => {
  try {
    const { enabled } = req.query;
    let query = { governorateId: req.params.governorateId };
    
    if (enabled === 'true') {
      query.isEnabled = true;
    }

    const cities = await City.find(query).sort({ nameEn: 1 });
    res.json({ success: true, data: cities });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});
router.get('/cities', async (req, res) => {
  try {
    const { enabled, governorateId, search, language = 'en' } = req.query;
    let query = {};
    
    if (enabled === 'true') {
      query.isEnabled = true;
    }
    
    if (governorateId) {
      query.governorateId = governorateId;
    }

    if (search) {
      const searchRegex = new RegExp(search, 'i');
      if (language === 'ar') {
        query.$or = [
          { nameAr: searchRegex },
          { governorateNameAr: searchRegex }
        ];
      } else {
        query.$or = [
          { nameEn: searchRegex },
          { governorateName: searchRegex }
        ];
      }
    }

    const cities = await City.find(query)
      .populate('governorateId', 'nameEn nameAr code')
      .sort({ nameEn: 1 });

    res.json({ success: true, data: cities });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});
// PUT - Update existing city
router.put('/cities/:id', async (req, res) => {
  try {
    const { nameEn, nameAr, governorateId, pharmacyCount, doctorCount } = req.body;

    const city = await City.findOne({
      $or: [{ _id: req.params.id }, { code: req.params.id }]
    });

    if (!city) {
      return res.status(404).json({ success: false, error: 'City not found' });
    }

    // If governorate is changing, validate new governorate
    if (governorateId && governorateId !== city.governorateId.toString()) {
      const newGovernorate = await Governorate.findById(governorateId);
      if (!newGovernorate) {
        return res.status(404).json({ success: false, error: 'New governorate not found' });
      }
      
      city.governorateId = governorateId;
      city.governorateCode = newGovernorate.code;
      city.governorateName = newGovernorate.nameEn;
      city.governorateNameAr = newGovernorate.nameAr;
    }

    // Update other fields
    if (nameEn) city.nameEn = nameEn;
    if (nameAr) city.nameAr = nameAr;
    if (pharmacyCount !== undefined) city.pharmacyCount = pharmacyCount;
    if (doctorCount !== undefined) city.doctorCount = doctorCount;

    city.lastDataUpdate = new Date();

    await city.save();

    res.json({ success: true, data: city });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE - Delete city
router.delete('/cities/:id', async (req, res) => {
  try {
    const city = await City.findOne({
      $or: [{ _id: req.params.id }, { code: req.params.id }]
    });

    if (!city) {
      return res.status(404).json({ success: false, error: 'City not found' });
    }

    // Check if city is default city in admin settings
    const adminSettings = await AdminSettings.findOne();
    if (adminSettings && adminSettings.defaultCity === city.code) {
      return res.status(400).json({ 
        success: false, 
        error: 'Cannot delete the default city. Please set another city as default first.' 
      });
    }

    await City.findByIdAndDelete(city._id);

    // Update governorate statistics
    const governorate = await Governorate.findById(city.governorateId);
    if (governorate) {
      await governorate.updateStatistics();
      await governorate.save();
    }

    res.json({ success: true, data: { message: 'City deleted successfully', deletedCity: city.code } });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST - Create new governorate
router.post('/governorates', async (req, res) => {
  try {
    const { nameEn, nameAr, coordinates } = req.body;

    // Validate required fields
    if (!nameEn || !nameAr || !coordinates) {
      return res.status(400).json({ 
        success: false, 
        error: 'Missing required fields: nameEn, nameAr, coordinates' 
      });
    }

    // Generate unique code
    const code = nameEn.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');

    const newGovernorate = new Governorate({
      code,
      nameEn,
      nameAr,
      coordinates,
      isEnabled: false // New governorates start disabled
    });

    await newGovernorate.save();

    res.json({ success: true, data: newGovernorate });
  } catch (error) {
    if (error.code === 11000) {
      res.status(400).json({ success: false, error: 'Governorate code already exists' });
    } else {
      res.status(500).json({ success: false, error: error.message });
    }
  }
});
// GET - Get all governorates
router.get('/governorates', async(req,res)=>{
  try{
    const data = await Governorate.find();
    if(data){
      res.status(200).json({success:true, data})
    }
  }catch(error){
    res.status(500).json({success:false, error})
  }
})
// POST - Toggle city status
router.post('/cities/toggle-status', async (req, res) => {
  try {
    const { cityId } = req.body;
    console.log(cityId)
    const city = await City.findOne({
      $or: [{ _id: cityId }, { code: cityId }]
    });

    if (!city) {
      return res.status(404).json({ success: false, error: 'City not found' });
    }

    // Check if city is default city and being disabled
    // const adminSettings = await AdminSettings.findOne();
    // if (adminSettings && adminSettings.defaultCity === city.code && city.isEnabled) {
    //   return res.status(400).json({ 
    //     success: false, 
    //     error: 'Cannot disable the default city. Please set another city as default first.' 
    //   });
    // }

    // Toggle status
    if (city.isEnabled) {
      city.disable();
    } else {
      city.enable(req.user ? req.user._id : null);
    }

    await city.save();

    // Update admin settings enabled cities list
    // if (adminSettings) {
    //   if (city.isEnabled && !adminSettings.enabledCityIds.includes(city.code)) {
    //     adminSettings.enabledCityIds.push(city.code);
    //   } else if (!city.isEnabled) {
    //     adminSettings.enabledCityIds = adminSettings.enabledCityIds.filter(id => id !== city.code);
    //   }
    //   await adminSettings.save();
    // }

    res.json({ 
      success: true, 
      data: { 
        cityId: city.code, 
        isEnabled: city.isEnabled,
        message: `City ${city.isEnabled ? 'enabled' : 'disabled'} successfully`
      } 
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST - Toggle governorate status
router.post('/governorates/toggle-status', async (req, res) => {
  try {
    const { governorateId } = req.body;

    const governorate = await Governorate.findOne({
      $or: [{ _id: governorateId }, { code: governorateId }]
    });

    if (!governorate) {
      return res.status(404).json({ success: false, error: 'Governorate not found' });
    }

    // Toggle status
    if (governorate.isEnabled) {
      governorate.disable();
    } else {
      governorate.enable(req.user ? req.user._id : null);
    }

    await governorate.save();

    // Update admin settings enabled governorates list
    const adminSettings = await AdminSettings.findOne();
    if (adminSettings) {
      if (governorate.isEnabled && !adminSettings.enabledGovernorateIds.includes(governorate.code)) {
        adminSettings.enabledGovernorateIds.push(governorate.code);
      } else if (!governorate.isEnabled) {
        adminSettings.enabledGovernorateIds = adminSettings.enabledGovernorateIds.filter(id => id !== governorate.code);
      }
      await adminSettings.save();
    }

    res.json({ 
      success: true, 
      data: { 
        governorateId: governorate.code, 
        isEnabled: governorate.isEnabled,
        message: `Governorate ${governorate.isEnabled ? 'enabled' : 'disabled'} successfully`
      } 
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST - Bulk enable cities
router.post('/cities/bulk-enable', async (req, res) => {
  try {
    const { cityIds } = req.body;

    if (!Array.isArray(cityIds) || cityIds.length === 0) {
      return res.status(400).json({ success: false, error: 'cityIds must be a non-empty array' });
    }

    const cities = await City.find({
      $or: [
        { _id: { $in: cityIds } },
        { code: { $in: cityIds } }
      ]
    });

    if (cities.length === 0) {
      return res.status(404).json({ success: false, error: 'No cities found' });
    }

    const updatedCities = [];
    for (const city of cities) {
      if (!city.isEnabled) {
        city.enable(req.user ? req.user._id : null);
        await city.save();
        updatedCities.push(city.code);
      }
    }

    // Update admin settings
    const adminSettings = await AdminSettings.findOne();
    if (adminSettings) {
      const newEnabledIds = [...new Set([...adminSettings.enabledCityIds, ...updatedCities])];
      adminSettings.enabledCityIds = newEnabledIds;
      await adminSettings.save();
    }

    res.json({ 
      success: true, 
      data: { 
        enabledCities: updatedCities,
        message: `${updatedCities.length} cities enabled successfully`
      } 
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST - Bulk disable cities
router.post('/cities/bulk-disable', async (req, res) => {
  try {
    const { cityIds } = req.body;

    if (!Array.isArray(cityIds) || cityIds.length === 0) {
      return res.status(400).json({ success: false, error: 'cityIds must be a non-empty array' });
    }

    // Check if default city is in the list
    const adminSettings = await AdminSettings.findOne();
    if (adminSettings && cityIds.includes(adminSettings.defaultCity)) {
      return res.status(400).json({ 
        success: false, 
        error: 'Cannot disable the default city. Please set another city as default first.' 
      });
    }

    const cities = await City.find({
      $or: [
        { _id: { $in: cityIds } },
        { code: { $in: cityIds } }
      ]
    });

    if (cities.length === 0) {
      return res.status(404).json({ success: false, error: 'No cities found' });
    }

    const updatedCities = [];
    for (const city of cities) {
      if (city.isEnabled && city.code !== adminSettings?.defaultCity) {
        city.disable();
        await city.save();
        updatedCities.push(city.code);
      }
    }

    // Update admin settings
    if (adminSettings) {
      adminSettings.enabledCityIds = adminSettings.enabledCityIds.filter(id => !updatedCities.includes(id));
      await adminSettings.save();
    }

    res.json({ 
      success: true, 
      data: { 
        disabledCities: updatedCities,
        message: `${updatedCities.length} cities disabled successfully`
      } 
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/settings/admin', async(req,res)=>{
  try{
    const data = AdminSettings.find();
    if(data){
      res.status(200).json({success:true, data})
    }
  }catch(error){
    res.status(500).json({success:false, error})
  }
})

// PUT - Update admin settings
router.put('/settings/admin', async (req, res) => {
  try {
    const updateData = req.body;
    
    let adminSettings = await AdminSettings.findOne();
    
    if (!adminSettings) {
      adminSettings = new AdminSettings(updateData);
    } else {
      Object.assign(adminSettings, updateData);
    }
    
    adminSettings.lastUpdated = new Date();
    await adminSettings.save();

    res.json({ success: true, data: adminSettings });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT - Set default city
router.put('/settings/default-city', async (req, res) => {
  try {
    const { defaultCity } = req.body;

    if (!defaultCity) {
      return res.status(400).json({ success: false, error: 'defaultCity is required' });
    }

    // Verify city exists
    const city = await City.findOne({
      $or: [{ _id: defaultCity }, { code: defaultCity }]
    });

    if (!city) {
      return res.status(404).json({ success: false, error: 'City not found' });
    }

    let adminSettings = await AdminSettings.findOne();
    
    if (!adminSettings) {
      adminSettings = new AdminSettings({
        defaultCity: city.code,
        enabledCityIds: [city.code],
        enabledGovernorateIds: [city.governorateCode]
      });
    } else {
      adminSettings.defaultCity = city.code;
      
      // Ensure the city is in enabled cities
      if (!adminSettings.enabledCityIds.includes(city.code)) {
        adminSettings.enabledCityIds.push(city.code);
      }
      
      // Ensure the governorate is in enabled governorates
      if (!adminSettings.enabledGovernorateIds.includes(city.governorateCode)) {
        adminSettings.enabledGovernorateIds.push(city.governorateCode);
      }
    }

    // Enable the city if not already enabled
    if (!city.isEnabled) {
      city.enable(req.user ? req.user._id : null);
      await city.save();
    }

    adminSettings.lastUpdated = new Date();
    await adminSettings.save();

    res.json({ 
      success: true, 
      data: { 
        defaultCity: city.code,
        message: 'Default city updated successfully'
      } 
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE - Remove default city
router.delete('/settings/default-city', async (req, res) => {
  try {
    const { cityId } = req.body;

    const adminSettings = await AdminSettings.findOne();
    
    if (!adminSettings) {
      return res.status(404).json({ success: false, error: 'Admin settings not found' });
    }

    if (adminSettings.defaultCity === cityId) {
      adminSettings.defaultCity = '';
      adminSettings.lastUpdated = new Date();
      await adminSettings.save();

      res.json({ 
        success: true, 
        data: { 
          message: 'Default city removed successfully' 
        } 
      });
    } else {
      res.status(400).json({ 
        success: false, 
        error: 'Specified city is not the current default city' 
      });
    }
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT - Toggle cross-city orders
router.put('/settings/cross-city-orders', async (req, res) => {
  try {
    const { allowCrossCityOrders } = req.body;

    if (typeof allowCrossCityOrders !== 'boolean') {
      return res.status(400).json({ success: false, error: 'allowCrossCityOrders must be a boolean' });
    }

    let adminSettings = await AdminSettings.findOne();
    
    if (!adminSettings) {
      adminSettings = new AdminSettings({
        allowCrossCityOrders
      });
    } else {
      adminSettings.allowCrossCityOrders = allowCrossCityOrders;
    }

    adminSettings.lastUpdated = new Date();
    await adminSettings.save();

    res.json({ 
      success: true, 
      data: { 
        allowCrossCityOrders,
        message: `Cross-city orders ${allowCrossCityOrders ? 'enabled' : 'disabled'} successfully`
      } 
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET - Export settings
router.get('/settings/export', async (req, res) => {
  try {
    const adminSettings = await AdminSettings.findOne();
    
    if (!adminSettings) {
      return res.status(404).json({ success: false, error: 'Admin settings not found' });
    }

    // Include additional data for backup
    const exportData = {
      adminSettings: adminSettings.toObject(),
      exportedAt: new Date().toISOString(),
      version: '1.0'
    };

    res.json({ success: true, data: exportData });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST - Import settings
router.post('/settings/import', async (req, res) => {
  try {
    const { settings } = req.body;

    if (!settings) {
      return res.status(400).json({ success: false, error: 'Settings data is required' });
    }

    // Validate settings structure
    const requiredFields = ['enabledCityIds', 'enabledGovernorateIds'];
    for (const field of requiredFields) {
      if (!Array.isArray(settings[field])) {
        return res.status(400).json({ 
          success: false, 
          error: `${field} must be an array` 
        });
      }
    }

    let adminSettings = await AdminSettings.findOne();
    
    if (!adminSettings) {
      adminSettings = new AdminSettings(settings);
    } else {
      Object.assign(adminSettings, settings);
    }

    adminSettings.lastUpdated = new Date();
    await adminSettings.save();

    res.json({ 
      success: true, 
      data: { 
        message: 'Settings imported successfully',
        importedAt: adminSettings.lastUpdated
      } 
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET - Recent activities (mock implementation)
router.get('/activities/recent', async (req, res) => {
  try {
    // In a real implementation, you would have an Activity/Log model
    // For now, we'll return recent activities based on recent changes
    
    const recentCities = await City.find({
      $or: [
        { enabledAt: { $exists: true, $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
        { disabledAt: { $exists: true, $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } }
      ]
    }).sort({ updatedAt: -1 }).limit(10);

    const recentGovernorates = await Governorate.find({
      $or: [
        { enabledAt: { $exists: true, $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
        { disabledAt: { $exists: true, $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } }
      ]
    }).sort({ updatedAt: -1 }).limit(5);

    const activities = [];

    // Add city activities
    recentCities.forEach(city => {
      if (city.enabledAt && city.enabledAt > (city.disabledAt || new Date(0))) {
        activities.push({
          id: `city-enabled-${city._id}`,
          type: 'city_enabled',
          title: 'City Enabled',
          description: `${city.nameEn} was enabled for service`,
          timestamp: city.enabledAt.toISOString(),
          user: 'Admin User'
        });
      } else if (city.disabledAt) {
        activities.push({
          id: `city-disabled-${city._id}`,
          type: 'city_disabled',
          title: 'City Disabled',
          description: `${city.nameEn} was disabled`,
          timestamp: city.disabledAt.toISOString(),
          user: 'Admin User'
        });
      }
    });

    // Add governorate activities
    recentGovernorates.forEach(gov => {
      if (gov.enabledAt && gov.enabledAt > (gov.disabledAt || new Date(0))) {
        activities.push({
          id: `gov-enabled-${gov._id}`,
          type: 'governorate_enabled',
          title: 'Governorate Enabled',
          description: `${gov.nameEn} Governorate was enabled`,
          timestamp: gov.enabledAt.toISOString(),
          user: 'Admin User'
        });
      } else if (gov.disabledAt) {
        activities.push({
          id: `gov-disabled-${gov._id}`,
          type: 'governorate_disabled',
          title: 'Governorate Disabled',
          description: `${gov.nameEn} Governorate was disabled`,
          timestamp: gov.disabledAt.toISOString(),
          user: 'Admin User'
        });
      }
    });

    // Sort by timestamp (most recent first)
    activities.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    res.json({ success: true, data: activities.slice(0, 20) });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;