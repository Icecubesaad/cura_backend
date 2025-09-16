const express = require('express');
const router = express.Router();
const Pharmacy = require('../models/Pharmacy');
const Product = require('../models/Product');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

// GET all pharmacies with filters
router.get('/', async (req, res) => {
  try {
    const { 
      cityId, 
      governorateId,
      specialty,
      isActive = 'true',
      isVerified,
      deliveryAvailable,
      page = 1, 
      limit = 20,
      search,
      language = 'en',
      sortBy = 'rating'
    } = req.query;
    console.log('getting products')
    let query = {};
    
    if (isActive !== undefined) query.isActive = isActive === 'true';
    if (isVerified !== undefined) query.isVerified = isVerified === 'true';
    if (cityId) query.cityId = cityId;
    if (governorateId) query.governorateId = governorateId;
    if (specialty) query.specialties = { $in: [specialty] };
    if (deliveryAvailable === 'true') query.deliveryService = true;
    
    if (search) {
      const searchRegex = new RegExp(search, 'i');
      if (language === 'ar') {
        query.$or = [
          { nameAr: searchRegex },
          { addressAr: searchRegex }
        ];
      } else {
        query.$or = [
          { name: searchRegex },
          { 'address.street': searchRegex },
          { 'address.area': searchRegex },
          { 'address.city': searchRegex }
        ];
      }
    }

    // Sorting
    let sortOption = {};
    switch (sortBy) {
      case 'rating':
        sortOption.rating = -1;
        break;
      case 'name':
        sortOption.name = 1;
        break;
      case 'deliveryFee':
        sortOption.deliveryFee = 1;
        break;
      case 'distance':
        // Would need coordinates for this
        sortOption.name = 1;
        break;
      default:
        sortOption.rating = -1;
    }

    const pharmacies = await Pharmacy.find(query)
      .populate('owner', 'name email phone')
      .populate('productStatistics.Inventory.productId', 'name nameAr manufacturer category')
      .sort(sortOption)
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
    console.log('wtf')
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/searchPharmacyById/:id', async (req, res) => {
  try {
    const pharmacy = await Pharmacy.findById(req.params.id)
      .populate('owner', 'name email phone')
      .populate('productStatistics.Inventory.productId', 'name nameAr manufacturer category');

    if (!pharmacy) {
      return res.status(404).json({ success: false, error: 'Pharmacy not found' });
    }

    res.json({
      success: true,
      data: {
        id: pharmacy._id,
        name: pharmacy.name,
        owner: pharmacy.owner,
        inventory: pharmacy.productStatistics.Inventory, // FULLY POPULATED
        inventoryCount: pharmacy.productStatistics.Inventory.length
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});


// GET pharmacies by city
router.get('/city', async (req, res) => {
  console.log('getting pharmacies from city, ', req.query)
  try {
    const pharmacies = await Pharmacy.findByCity(req.query.cityId);
    res.json({ success: true, data: pharmacies });
  } catch (error) {
    console.log(error.message)
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET pharmacies by governorate
router.get('/governorate/:governorateId', async (req, res) => {
  try {
    const pharmacies = await Pharmacy.find({
      governorateId: req.params.governorateId,
      isActive: true,
      isVerified: true
    }).sort({ rating: -1 });

    res.json({ success: true, data: pharmacies });
  } catch (error) {
    console.log(error)
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET pharmacies by specialty
router.get('/specialty/:specialty', async (req, res) => {
  try {
    const pharmacies = await Pharmacy.find({
      specialties: { $in: [req.params.specialty] },
      isActive: true,
      isVerified: true
    }).sort({ rating: -1 });

    res.json({ success: true, data: pharmacies });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET nearby pharmacies
router.get('/nearby/location', async (req, res) => {
  try {
    const { lat, lng, maxDistance = 10000 } = req.query;
    
    if (!lat || !lng) {
      return res.status(400).json({ 
        success: false, 
        error: 'Latitude and longitude are required' 
      });
    }

    const pharmacies = await Pharmacy.findNearby(
      parseFloat(lat), 
      parseFloat(lng), 
      parseInt(maxDistance)
    );

    res.json({ success: true, data: pharmacies });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET pharmacies for customer location
router.get('/customer-location/available', async (req, res) => {
  try {
    const { cityId, governorateId } = req.query;
    
    if (!cityId && !governorateId) {
      return res.json({ success: true, data: [] });
    }

    let query = { isActive: true, isVerified: true };
    
    if (cityId) {
      query.cityId = cityId;
    } else if (governorateId) {
      query.governorateId = governorateId;
    }

    const pharmacies = await Pharmacy.find(query)
      .populate('owner', 'name phone')
      .sort({ rating: -1, name: 1 });

    res.json({ success: true, data: pharmacies });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET search pharmacies
router.get('/search', async (req, res) => {
  try {
    console.log('getting pharmacies', req.query)
    const pharmacies = await Pharmacy.aggregate([
      {
        $match: {
          isActive: true,
          $text: { $search: req.query }
        }
      },
      {
        $addFields: {
          score: { $meta: 'textScore' }
        }
      },
      {
        $sort: { score: -1, rating: -1 }
      }
    ]);
    if(pharmacies){
      res.json({ success: true, data: pharmacies });
    }
    else{
      console.log('couldnt find any pharmacies in', query.cityId)
      res.status(200).json({success:true, data:[]})
    }
  } catch (error) {
    // Fallback to regex search if text search fails
    console.log(error)
    res.status(500).json({success:false, error})
  }
});

// GET pharmacy statistics
router.get('/stats/summary', async (req, res) => {
  try {
    const stats = await Pharmacy.getStatistics();
    res.json({ success: true, data: stats[0] });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Pharmacy management routes (require authentication)

// POST create pharmacy (pharmacy owner or admin)
router.post('/', authenticateToken, authorizeRoles(['pharmacy', 'admin']), async (req, res) => {
  try {
    const pharmacyData = {
      ...req.body,
      owner: req.user.role === 'admin' ? req.body.owner : req.user.id,
      createdBy: req.user.id
    };

    // Check if pharmacy already exists for this owner
    if (req.user.role === 'pharmacy') {
      const existingPharmacy = await Pharmacy.findOne({ owner: req.user.id });
      if (existingPharmacy) {
        return res.status(400).json({ 
          success: false, 
          error: 'Pharmacy already exists for this user' 
        });
      }
    }

    const pharmacy = new Pharmacy(pharmacyData);
    await pharmacy.save();

    await pharmacy.populate('owner', 'name email phone');

    res.status(201).json({ success: true, data: pharmacy });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT update pharmacy (owner or admin)
router.put('/update/:id', authenticateToken, authorizeRoles(['pharmacy', 'admin']), async (req, res) => {
  try {
    const pharmacy = await Pharmacy.findById(req.params.id);
    
    if (!pharmacy) {
      return res.status(404).json({ success: false, error: 'Pharmacy not found' });
    }

    // Check ownership
    if (req.user.role === 'pharmacy' && pharmacy.owner.toString() !== req.user.id) {
      return res.status(403).json({ 
        success: false, 
        error: 'Not authorized to update this pharmacy' 
      });
    }

    const updatedPharmacy = await Pharmacy.findByIdAndUpdate(
      req.params.id,
      { ...req.body, updatedBy: req.user.id },
      { new: true, runValidators: true }
    ).populate('owner', 'name email phone');

    res.json({ success: true, data: updatedPharmacy });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST add review to pharmacy
router.post('/:id/reviews', authenticateToken, authorizeRoles(['customer']), async (req, res) => {
  try {
    const { rating, comment, aspects } = req.body;
    const pharmacy = await Pharmacy.findById(req.params.id);
    
    if (!pharmacy) {
      return res.status(404).json({ success: false, error: 'Pharmacy not found' });
    }

    // Check if user already reviewed this pharmacy
    const existingReview = pharmacy.reviews.find(
      review => review.user.toString() === req.user.id
    );

    if (existingReview) {
      return res.status(400).json({ 
        success: false, 
        error: 'You have already reviewed this pharmacy' 
      });
    }

    await pharmacy.addReview(req.user.id, rating, comment, aspects);

    res.status(201).json({ 
      success: true, 
      message: 'Review added successfully',
      data: { rating: pharmacy.rating, reviewCount: pharmacy.reviewCount }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});
// Add this route to your pharmacy routes file (routes/pharmacies.js)

// POST add product to pharmacy inventory
// Updated Add Product Function
router.post('/add-product/:id', authenticateToken, authorizeRoles(['pharmacy', 'admin']), async (req, res) => {
  try {
    const pharmacyId = req.params.id;
    const {
      productId,
      productName,
      sku,
      price,
      pricePerBlister,
      pricePerBox,
      originalPrice,
      stockQuantity,
      minimumOrderQuantity = 1,
      maximumOrderQuantity,
      deliveryTime = '30-60 minutes',
      deliveryFee = 0,
      specialOffers = [],
      bulkPricing = [],
      reorderLevel,
      maxStock,
      supplier,
      batchNumber,
      expiryDate
    } = req.body;

    console.log('adding product, ', req.body);

    // Find the pharmacy
    const pharmacy = await Pharmacy.findById(pharmacyId);
    if (!pharmacy) {
      return res.status(404).json({
        success: false,
        error: 'Pharmacy not found'
      });
    }

    // Check ownership
    if (req.user.role === 'pharmacy' && pharmacy.owner.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        error: 'Not authorized to add products to this pharmacy'
      });
    }

    // Validate required fields
    if (!productId || !productName || !price || stockQuantity === undefined) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: productId, productName, price, and stockQuantity are required'
      });
    }

    // Find the product in Product model
    const product = await Product.findById(productId);
    if (!product) {
      return res.status(404).json({
        success: false,
        error: 'Product not found in database'
      });
    }

    // Helper function to determine stock level
    const getStockLevel = (quantity, reorderLevel, maxStock) => {
      if (quantity === 0) return 'out';
      if (reorderLevel && quantity <= reorderLevel) return 'critical';
      if (maxStock) {
        const ratio = quantity / maxStock;
        if (ratio >= 0.7) return 'high';
        if (ratio >= 0.3) return 'medium';
        return 'low';
      }
      // Default logic when maxStock is not provided
      if (quantity >= 100) return 'high';
      if (quantity >= 50) return 'medium';
      if (quantity >= 10) return 'low';
      return 'critical';
    };

    // Check if product already exists in pharmacy inventory
    const existingProductIndex = pharmacy.productStatistics.Inventory.findIndex(
      item => item.productId.toString() === productId.toString()
    );

    const productData = {
      productId,
      productName,
      sku,
      price: parseFloat(price),
      pricePerBlister: pricePerBlister ? parseFloat(pricePerBlister) : undefined,
      pricePerBox: pricePerBox ? parseFloat(pricePerBox) : undefined,
      originalPrice: originalPrice ? parseFloat(originalPrice) : undefined,
      inStock: stockQuantity > 0,
      stockQuantity: parseInt(stockQuantity),
      minimumOrderQuantity: parseInt(minimumOrderQuantity),
      maximumOrderQuantity: maximumOrderQuantity ? parseInt(maximumOrderQuantity) : undefined,
      bulkPricing,
      deliveryTime,
      deliveryFee: parseFloat(deliveryFee),
      specialOffers,
      expiryDate: expiryDate ? new Date(expiryDate) : undefined,
      batchNumber,
      lastUpdated: new Date(),
      isActive: true
    };

    if (existingProductIndex !== -1) {
      // Update existing product
      pharmacy.productStatistics.Inventory[existingProductIndex] = {
        ...pharmacy.productStatistics.Inventory[existingProductIndex].toObject(),
        ...productData
      };
    } else {
      // Add new product to inventory
      pharmacy.productStatistics.Inventory.push(productData);
    }

    // Save pharmacy
    await pharmacy.save();

    // Update Product model's pharmacyStocks
    const pharmacyStockData = {
      providerId: pharmacy._id,
      providerName: pharmacy.name,
      providerType: 'pharmacy',
      pharmacyNameAr: pharmacy.nameAr || pharmacy.name,
      id: pharmacy._id.toString(),
      inStock: stockQuantity > 0,
      stockLevel: getStockLevel(parseInt(stockQuantity), reorderLevel, maxStock),
      stockQuantity: parseInt(stockQuantity),
      price: parseFloat(price),
      pricePerBlister: pricePerBlister ? parseFloat(pricePerBlister) : undefined,
      pricePerBox: pricePerBox ? parseFloat(pricePerBox) : undefined,
      originalPrice: originalPrice ? parseFloat(originalPrice) : undefined,
      discount: originalPrice ? Math.round(((originalPrice - price) / originalPrice) * 100) : undefined,
      lastUpdated: new Date(),
      reorderLevel: reorderLevel ? parseInt(reorderLevel) : undefined,
      maxStock: maxStock ? parseInt(maxStock) : undefined,
      supplier,
      batchNumber,
      expiryDate: expiryDate ? new Date(expiryDate) : undefined,
      bulkPricing,
      deliveryAvailable: true,
      deliveryTime,
      deliveryFee: parseFloat(deliveryFee)
    };

    // Check if pharmacy already exists in product's pharmacyStocks
    const existingStockIndex = product.pharmacyStocks.findIndex(
      stock => stock.id === pharmacy._id.toString()
    );

    if (existingStockIndex !== -1) {
      // Update existing pharmacy stock
      product.pharmacyStocks[existingStockIndex] = pharmacyStockData;
    } else {
      // Add new pharmacy stock
      product.pharmacyStocks.push(pharmacyStockData);
    }

    // Save product
    await product.save();

    // Populate productId for entire inventory
    await pharmacy.populate('productStatistics.Inventory.productId', 'name nameAr manufacturer category');

    res.status(201).json({
      success: true,
      message: existingProductIndex !== -1 ? 'Product updated in inventory' : 'Product added to inventory',
      data: {
        pharmacy: {
          id: pharmacy._id,
          name: pharmacy.name
        },
        inventory: pharmacy.productStatistics.Inventory,
        inventoryCount: pharmacy.productStatistics.Inventory.length
      }
    });

  } catch (error) {
    console.error('Error adding product to pharmacy inventory:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to add product to inventory'
    });
  }
});


// Alternative bulk delete function (optional)
router.delete('/delete-products/:id', authenticateToken, authorizeRoles(['pharmacy', 'admin']), async (req, res) => {
  try {
    const pharmacyId = req.params.id;
    const { productIds } = req.body; // Array of product IDs to delete
    console.log(req.body)
    if (!Array.isArray(productIds) || productIds.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'ProductIds array is required and must not be empty'
      });
    }

    console.log('bulk deleting products, pharmacyId:', pharmacyId, 'productIds:', productIds);

    // Find the pharmacy
    const pharmacy = await Pharmacy.findById(pharmacyId);
    if (!pharmacy) {
      return res.status(404).json({
        success: false,
        error: 'Pharmacy not found'
      });
    }

    const deletedProducts = [];
    const notFoundProducts = [];

    // Process each product ID
    for (const productId of productIds) {
      const productIndex = pharmacy.productStatistics.Inventory.findIndex(
        item => item._id.toString() === productId.toString()
      );

      if (productIndex !== -1) {
        const deletedProduct = pharmacy.productStatistics.Inventory[productIndex];
        pharmacy.productStatistics.Inventory.splice(productIndex, 1);
        deletedProducts.push({
          productId: deletedProduct.productId,
          productName: deletedProduct.productName
        });

        // Update Product model's pharmacyStocks
        const product = await Product.findById(productId);
        if (product) {
          const stockIndex = product.pharmacyStocks.findIndex(
            stock => stock.id === pharmacy._id.toString()
          );

          if (stockIndex !== -1) {
            product.pharmacyStocks.splice(stockIndex, 1);
            await product.save();
          }
        }
      } else {
        notFoundProducts.push(productId);
      }
    }

    // Save pharmacy
    await pharmacy.save();

    // Populate productId for remaining inventory
    await pharmacy.populate('productStatistics.Inventory.productId', 'name nameAr manufacturer category');

    res.status(200).json({
      success: true,
      message: `Successfully deleted ${deletedProducts.length} products from inventory`,
      data: {
        pharmacy: {
          id: pharmacy._id,
          name: pharmacy.name
        },
        deletedProducts,
        notFoundProducts,
        inventory: pharmacy.productStatistics.Inventory,
        inventoryCount: pharmacy.productStatistics.Inventory.length
      }
    });

  } catch (error) {
    console.error('Error bulk deleting products from pharmacy inventory:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to delete products from inventory'
    });
  }
});


// Alternative bulk update route (optional)
router.put('/update-products/:id', authenticateToken, authorizeRoles(['pharmacy', 'admin']), async (req, res) => {
  try {
    const pharmacyId = req.params.id;
    const { updates } = req.body; // Array of { productId, updateData } objects
    console.log(updates)
    if (!Array.isArray(updates) || updates.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Updates array is required and must not be empty'
      });
    }

    // console.log('bulk updating products, pharmacyId:', pharmacyId, 'updates:', updates);

    // Find the pharmacy
    const pharmacy = await Pharmacy.findById(pharmacyId);
    if (!pharmacy) {
      return res.status(404).json({
        success: false,
        error: 'Pharmacy not found'
      });
    }

    // Check ownership
    // if (req.user.role === 'pharmacy' && pharmacy.owner.toString() !== req.user.id) {
    //   return res.status(403).json({
    //     success: false,
    //     error: 'Not authorized to update products in this pharmacy'
    //   });
    // }

    const updatedProducts = [];
    const notFoundProducts = [];

    // Helper function to determine stock level
    const getStockLevel = (quantity, reorderLevel, maxStock) => {
      if (quantity === 0) return 'out';
      if (reorderLevel && quantity <= reorderLevel) return 'critical';
      if (maxStock) {
        const ratio = quantity / maxStock;
        if (ratio >= 0.7) return 'high';
        if (ratio >= 0.3) return 'medium';
        return 'low';
      }
      if (quantity >= 100) return 'high';
      if (quantity >= 50) return 'medium';
      if (quantity >= 10) return 'low';
      return 'critical';
    };

    // Process each update
    for (const update of updates) {
      console.log(update.productId, 'updated shi')
      const productId2 = update._id
      let updateData = update
      const productIndex = pharmacy.productStatistics.Inventory.findIndex(
        item => item._id.toString() === productId2.toString()
      );

      if (productIndex !== -1) {
        const currentProduct = pharmacy.productStatistics.Inventory[productIndex];
        
        // Prepare updated product data
        const updatedProductData = {
          ...currentProduct.toObject(),
          lastUpdated: new Date()
        };

        // Apply updates
        Object.keys(updateData).forEach(key => {
          if (updateData[key] !== undefined) {
            if (['price', 'pricePerBlister', 'pricePerBox', 'originalPrice', 'deliveryFee'].includes(key)) {
              updatedProductData[key] = parseFloat(updateData[key]);
            } else if (['stockQuantity', 'minimumOrderQuantity', 'maximumOrderQuantity', 'reorderLevel', 'maxStock'].includes(key)) {
              updatedProductData[key] = parseInt(updateData[key]);
            } else if (key === 'expiryDate') {
              updatedProductData[key] = updateData[key] ? new Date(updateData[key]) : undefined;
            } else {
              updatedProductData[key] = updateData[key];
            }
          }
        });

        // Update inStock status
        if (updateData.stockQuantity !== undefined) {
          updatedProductData.inStock = updatedProductData.stockQuantity > 0;
        }

        // Update the product in pharmacy inventory
        pharmacy.productStatistics.Inventory[productIndex] = updatedProductData;

        updatedProducts.push({
          productId: productId2,
          productName: updatedProductData.productName
        });

        // The productId2 from frontend is the pharmacy product _id, we need the actual Product _id
        const actualProductId = updatedProductData.productId || updatedProductData._id;
        console.log('Looking for Product with ID:', actualProductId, 'not pharmacy product ID:', productId2);
        const product = await Product.findById(actualProductId);
        if (product) {
          const stockIndex = product.pharmacyStocks.findIndex(
            stock => stock.id === pharmacy._id.toString()
          );

          if (stockIndex !== -1) {
            console.log('Updating pharmacyStocks for product:', productId2, 'with data:', updateData);
            
            // Update the existing stock entry with new data
            Object.keys(updateData).forEach(key => {
              if (updateData[key] !== undefined && key !== '_id' && key !== 'productId') {
                console.log(`Updating ${key} from ${product.pharmacyStocks[stockIndex][key]} to ${updateData[key]}`);
                
                if (key === 'stockQuantity' || key === 'stock') {
                  const newQuantity = parseInt(updateData[key]);
                  product.pharmacyStocks[stockIndex].stockQuantity = newQuantity;
                  product.pharmacyStocks[stockIndex].inStock = newQuantity > 0;
                  product.pharmacyStocks[stockIndex].stockLevel = getStockLevel(
                    newQuantity,
                    product.pharmacyStocks[stockIndex].reorderLevel,
                    product.pharmacyStocks[stockIndex].maxStock
                  );
                } else if (['price', 'pricePerBlister', 'pricePerBox', 'originalPrice', 'deliveryFee'].includes(key)) {
                  product.pharmacyStocks[stockIndex][key] = parseFloat(updateData[key]);
                } else if (['reorderLevel', 'maxStock', 'minimumOrderQuantity', 'maximumOrderQuantity'].includes(key)) {
                  product.pharmacyStocks[stockIndex][key] = parseInt(updateData[key]);
                } else if (key === 'expiryDate') {
                  product.pharmacyStocks[stockIndex][key] = updateData[key] ? new Date(updateData[key]) : undefined;
                } else {
                  product.pharmacyStocks[stockIndex][key] = updateData[key];
                }
              }
            });
            
            // Update discount calculation if originalPrice or price changed
            if (updateData.originalPrice !== undefined || updateData.price !== undefined) {
              const originalPrice = product.pharmacyStocks[stockIndex].originalPrice;
              const price = product.pharmacyStocks[stockIndex].price;
              product.pharmacyStocks[stockIndex].discount = originalPrice && price ?
                Math.round(((originalPrice - price) / originalPrice) * 100) : undefined;
            }
            
            product.pharmacyStocks[stockIndex].lastUpdated = new Date();
            console.log('Saving product with updated pharmacyStocks');
            await product.save();
          } else {
            console.log('Stock index not found for pharmacy:', pharmacy._id.toString());
          }
        } else {
          console.log('Product not found:', productId2);
        }
      } else {
        notFoundProducts.push(productId2);
      }
    }

    // Save pharmacy
    await pharmacy.save();

    // Populate productId for inventory
    await pharmacy.populate('productStatistics.Inventory.productId', 'name nameAr manufacturer category');

    res.status(200).json({
      success: true,
      message: `Successfully updated ${updatedProducts.length} products`,
      data: {
        pharmacy: {
          id: pharmacy._id,
          name: pharmacy.name
        },
        updatedProducts,
        notFoundProducts,
        inventory: pharmacy.productStatistics.Inventory,
        inventoryCount: pharmacy.productStatistics.Inventory.length
      }
    });

  } catch (error) {
    console.error('Error bulk updating products:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to update products'
    });
  }
});

// PUT update pharmacy metrics (internal use)
router.put('/:id/metrics', authenticateToken, authorizeRoles(['admin']), async (req, res) => {
  try {
    const pharmacy = await Pharmacy.findById(req.params.id);
    
    if (!pharmacy) {
      return res.status(404).json({ success: false, error: 'Pharmacy not found' });
    }

    await pharmacy.updateMetrics(req.body);

    res.json({ success: true, data: pharmacy });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT update product statistics
router.put('/:id/product-stats', authenticateToken, authorizeRoles(['pharmacy', 'admin']), async (req, res) => {
  try {
    const pharmacy = await Pharmacy.findById(req.params.id);
    
    if (!pharmacy) {
      return res.status(404).json({ success: false, error: 'Pharmacy not found' });
    }

    // Check ownership
    if (req.user.role === 'pharmacy' && pharmacy.owner.toString() !== req.user.id) {
      return res.status(403).json({ 
        success: false, 
        error: 'Not authorized to update this pharmacy' 
      });
    }

    await pharmacy.updateProductStatistics(req.body);

    res.json({ success: true, data: pharmacy });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE pharmacy (owner or admin)
router.delete('/:id', authenticateToken, authorizeRoles(['pharmacy', 'admin']), async (req, res) => {
  try {
    const pharmacy = await Pharmacy.findById(req.params.id);
    
    if (!pharmacy) {
      return res.status(404).json({ success: false, error: 'Pharmacy not found' });
    }

    // Check ownership
    if (req.user.role === 'pharmacy' && pharmacy.owner.toString() !== req.user.id) {
      return res.status(403).json({ 
        success: false, 
        error: 'Not authorized to delete this pharmacy' 
      });
    }

    if (req.user.role === 'admin') {
      // Admin can permanently delete
      await Pharmacy.findByIdAndDelete(req.params.id);
    } else {
      // Pharmacy owner can only deactivate
      pharmacy.isActive = false;
      await pharmacy.save();
    }

    res.json({ success: true, message: 'Pharmacy deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET pharmacy returned orders
router.get('/:id/returned-orders', authenticateToken, async (req, res) => {
  try {
    console.log('getting returned orders for pharmacy ID:', req.params.id);

    // Validate ObjectId format
    if (!req.params.id || !require('mongoose').Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid pharmacy ID format'
      });
    }

    const pharmacyId = req.params.id;
    const { page = 1, limit = 10, status } = req.query;

    console.log('Querying pharmacy with ID:', pharmacyId);

    // Find the pharmacy and populate returned orders
    const pharmacy = await Pharmacy.findById(pharmacyId)
      .populate('returnedOrder.orderId');

    if (!pharmacy) {
      console.log('Pharmacy not found with ID:', pharmacyId);
      return res.status(404).json({
        success: false,
        error: 'Pharmacy not found'
      });
    }

    console.log('Pharmacy found:', pharmacy.name, 'returnedOrder length:', pharmacy.returnedOrder?.length || 0);

    // Check ownership for pharmacy role
    if (req.user.role === 'pharmacy' && pharmacy.owner.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        error: 'Not authorized to view returned orders for this pharmacy'
      });
    }

    // Get returned orders
    let returnedOrders = pharmacy.returnedOrder || [];

    console.log('Total returned orders before filtering:', returnedOrders.length);

    // Filter by status if provided
    if (status) {
      returnedOrders = returnedOrders.filter(order => order.status === status);
      console.log('After status filter:', returnedOrders.length, 'orders with status:', status);
    }

    // Sort by requestedAt (most recent first)
    returnedOrders.sort((a, b) => new Date(b.requestedAt) - new Date(a.requestedAt));

    // Pagination
    const startIndex = (parseInt(page) - 1) * parseInt(limit);
    const endIndex = startIndex + parseInt(limit);
    const paginatedOrders = returnedOrders.slice(startIndex, endIndex);

    console.log('Pagination: page', page, 'limit', limit, 'showing', paginatedOrders.length, 'of', returnedOrders.length);

    // Calculate summary statistics
    const totalReturnedOrders = returnedOrders.length;
    const pendingOrders = returnedOrders.filter(order => order.status === 'requested').length;
    const approvedOrders = returnedOrders.filter(order => order.status === 'approved').length;
    const rejectedOrders = returnedOrders.filter(order => order.status === 'rejected').length;
    const totalRefundAmount = returnedOrders
      .filter(order => order.status === 'approved')
      .reduce((sum, order) => sum + (order.refundAmount || 0), 0);

    console.log('Summary stats - Total:', totalReturnedOrders, 'Pending:', pendingOrders, 'Approved:', approvedOrders, 'Rejected:', rejectedOrders);

    res.json({
      success: true,
      data: {
        pharmacy: {
          id: pharmacy._id,
          name: pharmacy.name,
          returnedOrderCount: totalReturnedOrders
        },
        returnedOrders: paginatedOrders,
        summary: {
          total: totalReturnedOrders,
          pending: pendingOrders,
          approved: approvedOrders,
          rejected: rejectedOrders,
          totalRefundAmount: Math.round(totalRefundAmount * 100) / 100
        },
        pagination: {
          current: parseInt(page),
          total: Math.ceil(totalReturnedOrders / parseInt(limit)),
          count: paginatedOrders.length,
          totalRecords: totalReturnedOrders
        }
      }
    });
  } catch (error) {
    console.error('Error fetching pharmacy returned orders:', error);
    console.error('Error details:', error.message);
    console.error('Stack trace:', error.stack);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch returned orders'
    });
  }
});

module.exports = router;