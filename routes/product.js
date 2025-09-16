const express = require('express');
const router = express.Router();
const Product = require('../models/Product');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const multer = require('multer');
const { S3Client, PutObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

// Configure AWS SDK v3 for Cloudflare R2
const r2Client = new S3Client({
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  region: 'auto',
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY,
    secretAccessKey: process.env.R2_SECRET_KEY,
  },
  forcePathStyle: true,
});

const BUCKET_NAME = process.env.R2_BUCKET_NAME;

// Configure multer for memory storage
const upload = multer({
  storage: multer.memoryStorage(),
  fileFilter: (req, file, cb) => {
    console.log('Multer fileFilter - Processing product image:', {
      originalname: file.originalname,
      mimetype: file.mimetype,
      fieldname: file.fieldname
    });
    
    if (file.mimetype.startsWith('image/')) {
      console.log('Product image accepted by filter');
      cb(null, true);
    } else {
      console.log('File rejected by filter - only images allowed for products');
      cb(new Error('Only images are allowed for product uploads'), false);
    }
  },
  limits: { fileSize: 5 * 1024 * 1024 } // 5MB limit for product images
});

// Helper function to upload file to Cloudflare R2
const uploadToR2 = async (file, folder = 'products') => {
  if (!BUCKET_NAME) {
    throw new Error('R2_BUCKET_NAME environment variable is not set');
  }
  
  const fileExtension = path.extname(file.originalname);
  const fileName = `${folder}/${uuidv4()}${fileExtension}`;
  
  console.log('Uploading to Cloudflare R2:', {
    bucketName: BUCKET_NAME,
    fileName: fileName,
    originalName: file.originalname,
    size: file.size,
    mimetype: file.mimetype
  });
  
  const uploadCommand = new PutObjectCommand({
    Bucket: BUCKET_NAME,
    Key: fileName,
    Body: file.buffer,
    ContentType: file.mimetype,
    Metadata: {
      'original-name': file.originalname,
      'upload-date': new Date().toISOString(),
      'folder': folder
    }
  });

  try {
    const result = await r2Client.send(uploadCommand);
    
    // Construct the public URL for Cloudflare R2
    const url = process.env.R2_PUBLIC_URL ? 
      `${process.env.R2_PUBLIC_URL}/${fileName}` : 
      `https://${BUCKET_NAME}.${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${fileName}`;
    
    console.log('Upload successful:', {
      url: url,
      fileName: fileName,
      etag: result.ETag
    });
    
    return {
      url,
      key: fileName,
      filename: file.originalname,
      originalName: file.originalname,
      type: 'image',
      size: file.size,
      uploadedAt: new Date()
    };
  } catch (error) {
    console.error('Cloudflare R2 upload error:', error);
    throw new Error(`Failed to upload file to Cloudflare R2: ${error.message}`);
  }
};

// Helper function to delete file from Cloudflare R2
const deleteFromR2 = async (fileKey) => {
  const deleteCommand = new DeleteObjectCommand({
    Bucket: BUCKET_NAME,
    Key: fileKey
  });

  try {
    await r2Client.send(deleteCommand);
    console.log(`File deleted from Cloudflare R2: ${fileKey}`);
  } catch (error) {
    console.error('Cloudflare R2 delete error:', error);
    // Don't throw error here to avoid breaking the main operation
  }
};

// Category aliases and subcategory mappings
const categoryAliases = {
  'hair': ['shampoo', 'conditioner', 'hair-treatment', 'hair-oil', 'hair-mask'],
  'skin': ['moisturizer', 'cleanser', 'serum', 'sunscreen', 'face-wash'],
  'otc': ['pain-relief', 'cold-flu', 'digestive', 'vitamins', 'supplements'],
  'beauty': ['makeup', 'skincare', 'fragrance', 'nail-care'],
  'baby': ['baby-food', 'diapers', 'baby-care', 'formula'],
  'dental': ['toothpaste', 'mouthwash', 'dental-floss', 'teeth-whitening'],
  'wellness': ['vitamins', 'supplements', 'protein', 'fitness'],
  'personal-care': ['deodorant', 'body-wash', 'soap', 'intimate-care']
};

// Reverse mapping for quick lookup
const subcategoryToMainCategory = {};
Object.entries(categoryAliases).forEach(([main, subs]) => {
  subs.forEach(sub => {
    subcategoryToMainCategory[sub] = main;
  });
});

// Search term aliases
const searchAliases = {
  'painkiller': ['paracetamol', 'ibuprofen', 'aspirin', 'pain relief'],
  'headache': ['paracetamol', 'migraine', 'pain relief'],
  'fever': ['paracetamol', 'ibuprofen', 'antipyretic'],
  'cold': ['decongestant', 'cough syrup', 'throat lozenges'],
  'acne': ['salicylic acid', 'benzoyl peroxide', 'tretinoin'],
  'dandruff': ['ketoconazole', 'zinc pyrithione', 'selenium sulfide'],
  'diabetes': ['insulin', 'metformin', 'glucometer'],
  'hypertension': ['amlodipine', 'losartan', 'blood pressure'],
  'allergy': ['antihistamine', 'loratadine', 'cetirizine'],
  'stomach': ['antacid', 'omeprazole', 'digestive', 'gastric']
};

// Enhanced category resolution function
function resolveCategoriesWithAliases(categories) {
  if (!categories) return null;
  
  const categoryArray = Array.isArray(categories) ? categories : categories.split(',');
  const resolvedCategories = new Set();
  
  categoryArray.forEach(cat => {
    const normalizedCat = cat.toLowerCase().trim();
    
    // Add the original category
    resolvedCategories.add(cat);
    
    // Check if it's a main category with subcategories
    if (categoryAliases[normalizedCat]) {
      categoryAliases[normalizedCat].forEach(sub => resolvedCategories.add(sub));
    }
    
    // Check if it's a subcategory that should include its main category
    if (subcategoryToMainCategory[normalizedCat]) {
      resolvedCategories.add(subcategoryToMainCategory[normalizedCat]);
    }
  });
  
  return Array.from(resolvedCategories);
}

// Enhanced search query builder
function buildSearchQuery(searchTerm) {
  if (!searchTerm) return null;
  const searchTerms = [searchTerm.toLowerCase()];
  
  // Add aliases for the search term
  Object.entries(searchAliases).forEach(([key, aliases]) => {
    if (searchTerm.toLowerCase().includes(key)) {
      searchTerms.push(...aliases);
    }
  });
  
  // Also check if any alias matches the search term
  Object.entries(searchAliases).forEach(([key, aliases]) => {
    if (aliases.some(alias => searchTerm.toLowerCase().includes(alias.toLowerCase()))) {
      searchTerms.push(key);
    }
  });
  
  // Create regex patterns for all search terms
  const regexPatterns = searchTerms.map(term => new RegExp(term, 'i'));
  
  return {
    $or: [
      { name: { $in: regexPatterns } },
      { nameAr: { $in: regexPatterns } },
      { manufacturer: { $in: regexPatterns } },
      { activeIngredient: { $in: regexPatterns } },
      { description: { $in: regexPatterns } },
      { keywords: { $elemMatch: { $in: regexPatterns } } },
      { tags: { $elemMatch: { $in: regexPatterns } } },
      { category: { $in: regexPatterns } },
      { subcategory: { $in: regexPatterns } },
      { 'therapeuticClass': { $in: regexPatterns } },
      { 'indication': { $in: regexPatterns } }
    ]
  };
}


// Helper function to get city IDs from city names
async function getCityIdsByNames(cityNames) {
  try {
    // Assuming you have a City model or similar
    const cities = await City.find({
      $or: [
        { name: { $in: cityNames.map(name => new RegExp(name.replace('-', ' '), 'i')) } },
        { slug: { $in: cityNames } }, // If you store slugs like 'ismailia-city'
        { 'name.en': { $in: cityNames.map(name => new RegExp(name.replace('-', ' '), 'i')) } },
        { 'name.ar': { $in: cityNames.map(name => new RegExp(name.replace('-', ' '), 'i')) } }
      ]
    }, '_id');
    
    return cities.map(city => city._id.toString());
  } catch (error) {
    console.error('Error resolving city names to IDs:', error);
    return [];
  }
}

router.get('/', async (req, res) => {
  try {
    const {
      cityIds,
      cityName,
      cityNames, // Support multiple city names
      categories,
      priceMin,
      priceMax,
      minPrice, // Alternative parameter name
      maxPrice, // Alternative parameter name
      inStockOnly,
      prescriptionOnly,
      minRating,
      pharmacyIds,
      search,
      language = 'en',
      sortBy = 'name',
      page = 1,
      limit = 20
    } = req.query;

    let query = { isActive: true };

    // Enhanced search functionality
    if (search) {
      const searchQuery = buildSearchQuery(req.query);
      if (searchQuery) {
        query = { ...query, ...searchQuery };
      }
    }

    // Enhanced category filter with aliases and subcategories
    if (categories) {
      const resolvedCategories = resolveCategoriesWithAliases(categories);
      if (resolvedCategories && resolvedCategories.length > 0) {
        query.$and = query.$and || [];
        query.$and.push({
          $or: [
            { category: { $in: resolvedCategories } },
            { subcategory: { $in: resolvedCategories } },
            { tags: { $elemMatch: { $in: resolvedCategories.map(cat => new RegExp(cat, 'i')) } } }
          ]
        });
      }
    }

    // Price range filter - Support both parameter naming conventions
    const finalPriceMin = priceMin || minPrice;
    const finalPriceMax = priceMax || maxPrice;
    
    if (finalPriceMin || finalPriceMax) {
      const priceFilter = {};
      if (finalPriceMin) priceFilter.$gte = parseFloat(finalPriceMin);
      if (finalPriceMax) priceFilter.$lte = parseFloat(finalPriceMax);
      
      query.$and = query.$and || [];
      query.$and.push({
        $or: [
          { averagePrice: priceFilter }, // If you have an averagePrice field
          { 'pharmacyStocks.price': priceFilter }, // Price in pharmacy stocks
          { 'vendorStocks.price': priceFilter } // Price in vendor stocks (if exists)
        ]
      });
    }

    // Prescription filter
    if (prescriptionOnly === 'true') {
      query.requiresPrescription = true;
    } else if (prescriptionOnly === 'false') {
      query.requiresPrescription = { $ne: true };
    }

    // Rating filter
    if (minRating) {
      query.rating = { $gte: parseFloat(minRating) };
    }

    // City and Pharmacy filters - Support both cityIds and cityNames
    let providerConditions = [];

    // Handle city filtering with multiple approaches
    let resolvedCityIds = [];
    
    if (cityIds) {
      const cityArray = Array.isArray(cityIds) ? cityIds : cityIds.split(',');
      resolvedCityIds = [...resolvedCityIds, ...cityArray];
    }
    
    if (cityName || cityNames) {
      // Convert city names to city IDs
      let cityNamesArray = [];
      if (cityName) cityNamesArray.push(cityName);
      if (cityNames) {
        const namesArray = Array.isArray(cityNames) ? cityNames : cityNames.split(',');
        cityNamesArray = [...cityNamesArray, ...namesArray];
      }
      
      // You'll need to implement this function to get city IDs from names
      const cityIdsFromNames = await getCityIdsByNames(cityNamesArray);
      resolvedCityIds = [...resolvedCityIds, ...cityIdsFromNames];
    }
    
    if (resolvedCityIds.length > 0) {
      const cityProviders = await getUsersByCity(resolvedCityIds);
      if (cityProviders && cityProviders.length > 0) {
        providerConditions.push({
          'pharmacyStocks.providerId': { 
            $in: cityProviders.map(id => new mongoose.Types.ObjectId(id))
          }
        });
      }
    }

    if (pharmacyIds) {
      const pharmacyArray = Array.isArray(pharmacyIds) ? pharmacyIds : pharmacyIds.split(',');
      providerConditions.push({
        'pharmacyStocks.providerId': { 
          $in: pharmacyArray.map(id => new mongoose.Types.ObjectId(id))
        }
      });
    }

    // Apply provider conditions
    if (providerConditions.length > 0) {
      query.$and = query.$and || [];
      if (resolvedCityIds.length > 0 && pharmacyIds) {
        // Both filters - pharmacy must be in specified cities AND be one of specified pharmacies
        query.$and.push({ $and: providerConditions });
      } else {
        // Only one filter - use OR
        query.$and.push({ $or: providerConditions });
      }
    }

    // Fixed Stock filter - properly handle array structure
    if (inStockOnly === 'true') {
      query.$and = query.$and || [];
      query.$and.push({
        $or: [
          {
            pharmacyStocks: {
              $elemMatch: {
                inStock: true,
                stockQuantity: { $gt: 0 } // Note: using stockQuantity based on your data
              }
            }
          },
          {
            vendorStocks: {
              $elemMatch: {
                inStock: true,
                quantity: { $gt: 0 }
              }
            }
          }
        ]
      });
    }

    // Enhanced sorting with relevance scoring
    let sortOption = {};
    let aggregationPipeline = [];
    
    // Add relevance scoring for search
    if (search) {
      aggregationPipeline.push({
        $addFields: {
          relevanceScore: {
            $add: [
              { $cond: [{ $regexMatch: { input: '$name', regex: new RegExp(search, 'i') } }, 10, 0] },
              { $cond: [{ $regexMatch: { input: '$category', regex: new RegExp(search, 'i') } }, 8, 0] },
              { $cond: [{ $regexMatch: { input: '$activeIngredient', regex: new RegExp(search, 'i') } }, 6, 0] },
              { $cond: [{ $regexMatch: { input: '$manufacturer', regex: new RegExp(search, 'i') } }, 4, 0] },
              { $cond: [{ $in: [new RegExp(search, 'i'), '$tags'] }, 3, 0] },
              { $cond: [{ $in: [new RegExp(search, 'i'), '$keywords'] }, 2, 0] }
            ]
          }
        }
      });
    }

    // Sort options
    switch (sortBy) {
      case 'price-low':
        // Sort by minimum price in pharmacyStocks
        aggregationPipeline.push({
          $addFields: {
            minPrice: { $min: '$pharmacyStocks.price' }
          }
        });
        sortOption.minPrice = 1;
        break;
      case 'price-high':
        aggregationPipeline.push({
          $addFields: {
            maxPrice: { $max: '$pharmacyStocks.price' }
          }
        });
        sortOption.maxPrice = -1;
        break;
      case 'rating':
        sortOption.rating = -1;
        sortOption.reviewCount = -1;
        break;
      case 'reviews':
        sortOption.reviewCount = -1;
        break;
      case 'name-desc':
        sortOption.name = -1;
        break;
      case 'newest':
        sortOption.createdAt = -1;
        break;
      case 'popularity':
        sortOption.viewCount = -1;
        sortOption.orderCount = -1;
        break;
      case 'relevance':
        if (search) {
          sortOption.relevanceScore = -1;
        }
        sortOption.name = 1;
        break;
      default:
        if (search) {
          sortOption.relevanceScore = -1;
        }
        sortOption.name = 1;
    }

    // Pagination
    const skip = (parseInt(page) - 1) * parseInt(limit);

    let products;
    let totalCount;

    console.log('Final Query:', JSON.stringify(query, null, 2));

    // Always use aggregation pipeline for consistency
    if (!aggregationPipeline.length) {
      aggregationPipeline = [];
    }

    aggregationPipeline.unshift({ $match: query });
    aggregationPipeline.push({ $sort: sortOption });

    // Get total count before applying pagination
    const countPipeline = [...aggregationPipeline.filter(stage => !stage.$sort)];
    countPipeline.push({ $count: 'total' });

    aggregationPipeline.push({ $skip: skip });
    aggregationPipeline.push({ $limit: parseInt(limit) });

    // Add lookup for pharmacy details
    aggregationPipeline.push({
      $lookup: {
        from: 'users',
        localField: 'pharmacyStocks.providerId',
        foreignField: '_id',
        as: 'pharmacyDetails'
      }
    });

    const [productsResult, countResult] = await Promise.all([
      Product.aggregate(aggregationPipeline),
      Product.aggregate(countPipeline)
    ]);

    products = productsResult;
    totalCount = countResult[0]?.total || 0;

    // Calculate pagination info
    const totalPages = Math.ceil(totalCount / parseInt(limit));
    const hasNextPage = parseInt(page) < totalPages;
    const hasPrevPage = parseInt(page) > 1;

    res.json({
      success: true,
      data: products,
      pagination: {
        currentPage: parseInt(page),
        totalPages,
        totalItems: totalCount,
        itemsPerPage: parseInt(limit),
        hasNextPage,
        hasPrevPage
      },
      filters: {
        appliedCategories: categories ? resolveCategoriesWithAliases(categories) : null,
        searchTerm: search,
        priceRange: { min: finalPriceMin, max: finalPriceMax },
        inStockOnly: inStockOnly === 'true',
        prescriptionOnly,
        minRating: minRating ? parseFloat(minRating) : null,
        cityName: cityName,
        resolvedCityIds: resolvedCityIds
      },
      debug: {
        query: process.env.NODE_ENV === 'development' ? query : undefined
      }
    });

  } catch (error) {
    console.error('Product search error:', error);
    res.status(500).json({
      success: false,
      error: error.message,
      details: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
});

// GET product by ID
router.get('/:id', async (req, res) => {
  try {
    const product = await Product.findById(req.params.id)
      .populate('pharmacyStocks.providerId', 'businessName phone cityId coordinates');
    
    if (!product) {
      return res.status(404).json({ success: false, error: 'Product not found' });
    }

    res.json({ success: true, data: product });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET products by city
router.get('/city/:cityId', async (req, res) => {
  try {
    const { cityId } = req.params;
    const products = await Product.find({
      isActive: true,
      'pharmacyStocks.inStock': true
    }).populate({
      path: 'pharmacyStocks.pharmacyId',
      match: { cityId: cityId },
      select: 'businessName cityId'
    });

    const filteredProducts = products.filter(product => 
      product.pharmacyStocks.some(stock => stock.pharmacyId && stock.inStock)
    );

    res.json({ success: true, data: filteredProducts });
  } catch (error) {
    res.status(500).json({ success2: false, error: error.message });
  }
});

// GET products by pharmacy
router.get('/pharmacy/:pharmacyId', async (req, res) => {
  try {
    const { pharmacyId } = req.params;
    const { inStockOnly } = req.query;
    
    let query = {
      isActive: true,
      'pharmacyStocks.pharmacyId': pharmacyId
    };

    if (inStockOnly === 'true') {
      query['pharmacyStocks.inStock'] = true;
    }

    const products = await Product.find(query)
      .populate('pharmacyStocks.pharmacyId', 'businessName');

    res.json({ success: true, data: products });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET available products
router.get('/available/all', async (req, res) => {
  try {
    const products = await Product.find({
      isActive: true,
      'pharmacyStocks.inStock': true
    }).populate('pharmacyStocks.pharmacyId', 'businessName cityId');

    res.json({ success: true, data: products });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET popular products
router.get('/popular/all', async (req, res) => {
  try {
    const products = await Product.find({
      isActive: true,
      isPopular: true
    }).sort({ salesRank: 1 }).limit(20);

    res.json({ success: true, data: products });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/', authenticateToken, authorizeRoles(['admin', 'database-input']), upload.array('images', 10), async (req, res) => {
  let uploadedImages = [];
  
  try {
    console.log('=== PRODUCT CREATION DEBUG ===');
    console.log('req.files:', req.files);
    console.log('req.files length:', req.files ? req.files.length : 0);
    console.log('req.body keys:', Object.keys(req.body));
    console.log('Content-Type:', req.headers['content-type']);
    console.log('=================================');
    
    // Upload images to Cloudflare R2
    if (req.files && req.files.length > 0) {
      console.log(`Processing ${req.files.length} images for upload`);
      
      uploadedImages = await Promise.all(
        req.files.map(async (file, index) => {
          console.log(`Uploading image ${index + 1}:`, {
            originalname: file.originalname,
            mimetype: file.mimetype,
            size: file.size
          });
          
          try {
            const result = await uploadToR2(file, 'products');
            console.log(`Image ${index + 1} uploaded successfully:`, result);
            
            // Ensure the returned object matches schema exactly
            return {
              url: result.url,
              key: result.key,
              filename: result.filename,
              originalName: result.originalName,
              type: result.type || file.mimetype,
              size: result.size || file.size,
              uploadedAt: result.uploadedAt || new Date()
            };
          } catch (error) {
            console.error(`Failed to upload image ${index + 1}:`, error);
            throw error;
          }
        })
      );
    }

    console.log('Processed images:', uploadedImages);
    console.log('Images type:', typeof uploadedImages);
    console.log('Is Array:', Array.isArray(uploadedImages));

    // Create a clean copy of req.body
    const cleanBody = { ...req.body };
    
    // Remove any existing images field that might be corrupted
    delete cleanBody.images;
    console.log('Processed images:', uploadedImages);
console.log('Images type:', typeof uploadedImages);
console.log('Is Array:', Array.isArray(uploadedImages));
    const productData = {
      ...cleanBody,
      createdBy: req.user.id,
      images: uploadedImages, // Ensure this is the actual array, not stringified
    };
    console.log(productData, 'actual product')
    const product = new Product(productData);
    await product.save();

    console.log('Product saved successfully with', uploadedImages.length, 'images');

    res.status(201).json({ success: true, data: product });
  } catch (error) {
    console.error('Product creation error:', error);
    console.error('Error details:', {
      name: error.name,
      message: error.message,
      errors: error.errors
    });
    
    // Clean up uploaded images if product creation fails
    if (uploadedImages.length > 0) {
      console.log('Cleaning up uploaded images due to error...');
      try {
        await Promise.all(
          uploadedImages.map(image => deleteFromR2(image.key))
        );
        console.log('Cleanup completed successfully');
      } catch (cleanupError) {
        console.error('Error during cleanup:', cleanupError);
      }
    }
    
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT update product (pharmacy, vendor, admin) - WITH IMAGE UPDATE SUPPORT
router.put('/:id', authenticateToken, authorizeRoles(['admin', 'database-input']), upload.array('images', 10), async (req, res) => {
  let uploadedImages = [];
  
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, error: 'Product not found' });
    }

    // Handle new image uploads
    if (req.files && req.files.length > 0) {
      uploadedImages = await Promise.all(
        req.files.map(file => uploadToR2(file, 'products'))
      );
    }

    // Prepare update data
    const updateData = {
      ...req.body,
      updatedBy: req.user.id
    };

    // Handle image updates
    if (uploadedImages.length > 0) {
      const { replaceImages } = req.body;
      
      if (replaceImages === 'true') {
        // Replace all images
        const oldImages = product.images || [];
        updateData.images = uploadedImages;
        
        // Clean up old images from Cloudflare R2
        if (oldImages.length > 0) {
          await Promise.all(
            oldImages.map(image => deleteFromR2(image.key))
          );
        }
      } else {
        // Add new images to existing ones
        const existingImages = product.images || [];
        
        updateData.images = [...existingImages, ...uploadedImages];
      }
    }

    const updatedProduct = await Product.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true, runValidators: true }
    );

    res.json({ success: true, data: updatedProduct });
  } catch (error) {
    // Clean up uploaded images if update fails
    if (uploadedImages.length > 0) {
      await Promise.all(
        uploadedImages.map(image => deleteFromR2(image.key))
      );
    }
    console.log(error)
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT update product images only
router.put('/:id/images', authenticateToken, authorizeRoles(['pharmacy', 'vendor', 'admin']), upload.array('images', 10), async (req, res) => {
  let uploadedImages = [];
  
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, error: 'Product not found' });
    }

    // Check authorization for customers
    if (req.user.role !== 'admin') {
      const hasStock = product.pharmacyStocks.some(stock => 
        stock.pharmacyId.toString() === req.user.id
      );
      if (!hasStock) {
        return res.status(403).json({ success: false, error: 'Not authorized to update this product' });
      }
    }

    // Store old images for potential cleanup
    const oldImages = product.images || [];

    // Upload new images to Cloudflare R2
    if (req.files && req.files.length > 0) {
      uploadedImages = await Promise.all(
        req.files.map(file => uploadToR2(file, 'products'))
      );
    }

    // Update product with new images
    const { replaceAll } = req.body;
    if (replaceAll === 'true') {
      product.images = uploadedImages;
    } else {
      product.images = [...oldImages, ...uploadedImages];
    }

    await product.save();

    // Clean up old images if replacing all
    if (replaceAll === 'true' && oldImages.length > 0) {
      await Promise.all(
        oldImages.map(image => deleteFromR2(image.key))
      );
    }

    res.json({ success: true, data: product });
  } catch (error) {
    // Clean up uploaded images if update fails
    if (uploadedImages.length > 0) {
      await Promise.all(
        uploadedImages.map(image => deleteFromR2(image.key))
      );
    }
    
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE specific image from product
router.delete('/:id/images/:imageKey', authenticateToken, authorizeRoles(['pharmacy', 'vendor', 'admin']), async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, error: 'Product not found' });
    }

    // Check authorization
    if (req.user.role !== 'admin') {
      const hasStock = product.pharmacyStocks.some(stock => 
        stock.pharmacyId.toString() === req.user.id
      );
      if (!hasStock) {
        return res.status(403).json({ success: false, error: 'Not authorized to modify this product' });
      }
    }

    const imageKey = decodeURIComponent(req.params.imageKey);
    const imageIndex = product.images?.findIndex(image => image.key === imageKey);
    
    if (imageIndex === -1 || !product.images) {
      return res.status(404).json({ success: false, error: 'Image not found' });
    }

    const deletedImage = product.images[imageIndex];

    // Remove image from database arrays
    product.images.splice(imageIndex, 1);

    await product.save();

    // Delete image from Cloudflare R2
    await deleteFromR2(imageKey);

    res.json({ success: true, message: 'Image deleted successfully', data: product });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT update stock for specific pharmacy
router.put('/:id/stock', authenticateToken, authorizeRoles(['pharmacy', 'vendor', 'admin']), async (req, res) => {
  try {
    const { stockQuantity, price, inStock } = req.body;
    const pharmacyId = req.user.role === 'admin' ? req.body.pharmacyId : req.user.id;

    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, error: 'Product not found' });
    }

    const stockIndex = product.pharmacyStocks.findIndex(
      stock => stock.pharmacyId.toString() === pharmacyId
    );

    if (stockIndex === -1) {
      // Add new stock entry
      product.pharmacyStocks.push({
        pharmacyId,
        stockQuantity,
        price,
        inStock: inStock !== undefined ? inStock : stockQuantity > 0,
        lastUpdated: new Date()
      });
    } else {
      // Update existing stock
      const stock = product.pharmacyStocks[stockIndex];
      stock.stockQuantity = stockQuantity !== undefined ? stockQuantity : stock.stockQuantity;
      stock.price = price !== undefined ? price : stock.price;
      stock.inStock = inStock !== undefined ? inStock : stockQuantity > 0;
      stock.lastUpdated = new Date();
    }

    product.updatePricingSummary();
    await product.save();

    res.json({ success: true, data: product });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE product (pharmacy, vendor, admin) - UPDATED TO CLEAN UP WASABI IMAGES
router.delete('/:id', authenticateToken, authorizeRoles(['pharmacy', 'vendor', 'admin']), async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, error: 'Product not found' });
    }

    // Check ownership for non-admin users
    if (req.user.role !== 'admin') {
      const hasStock = product.pharmacyStocks.some(stock => 
        stock.pharmacyId.toString() === req.user.id
      );
      if (!hasStock) {
        return res.status(403).json({ success: false, error: 'Not authorized to delete this product' });
      }
    }

    if (req.user.role === 'admin') {
      // Admin can permanently delete - clean up images from Cloudflare R2
      if (product.images && product.images.length > 0) {
        await Promise.all(
          product.images.map(image => deleteFromR2(image.key))
        );
      }
      
      await Product.findByIdAndDelete(req.params.id);
    } else {
      // Pharmacy/vendor can only deactivate
      product.isActive = false;
      await product.save();
    }

    res.json({ success: true, message: 'Product deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Helper function to get user IDs by city
async function getUsersByCity(cityIds) {
  const User = require('../models/User');
  const users = await User.find({
    cityId: { $in: cityIds },
    role: { $in: ['pharmacy', 'vendor'] }
  }).select('_id');
  return users.map(user => user._id);
}

// GET related products by ID
router.get('/related/:id', async (req, res) => {
  try {
    const { limit = 10, excludeOutOfStock = 'false' } = req.query;
    const productId = req.params.id;
    console.log('fetching related products', productId)

    // First, get the current product to base recommendations on
    const currentProduct = await Product.findById(productId);
    if (!currentProduct) {
      return res.status(404).json({ success: false, error: 'Product not found' });
    }

    // Build the related products query with multiple criteria
    const relatedQuery = {
      _id: { $ne: productId }, // Exclude the current product
      isActive: true,
      $or: []
    };

    // 1. Same category (highest priority)
    if (currentProduct.category) {
      relatedQuery.$or.push({ category: currentProduct.category });
    }

    // 2. Same subcategory (high priority)
    if (currentProduct.subcategory) {
      relatedQuery.$or.push({ subcategory: currentProduct.subcategory });
    }

    // 3. Same therapeutic class (for medicines)
    if (currentProduct.therapeuticClass) {
      relatedQuery.$or.push({ therapeuticClass: currentProduct.therapeuticClass });
    }

    // 4. Same active ingredient (for medicines)
    if (currentProduct.activeIngredient) {
      relatedQuery.$or.push({ activeIngredient: currentProduct.activeIngredient });
    }

    // 5. Matching tags
    if (currentProduct.tags && currentProduct.tags.length > 0) {
      relatedQuery.$or.push({ tags: { $in: currentProduct.tags } });
    }

    // 6. Matching keywords
    if (currentProduct.keywords && currentProduct.keywords.length > 0) {
      relatedQuery.$or.push({ keywords: { $in: currentProduct.keywords } });
    }

    // 7. Same manufacturer (lower priority)
    if (currentProduct.manufacturer) {
      relatedQuery.$or.push({ manufacturer: currentProduct.manufacturer });
    }

    // 8. Same product type
    if (currentProduct.productType) {
      relatedQuery.$or.push({ productType: currentProduct.productType });
    }

    // If no criteria found, fall back to same category products
    if (relatedQuery.$or.length === 0) {
      relatedQuery.$or.push({ category: currentProduct.category || 'general' });
    }

    // Add stock filter if requested
    if (excludeOutOfStock === 'true') {
      relatedQuery.$and = [
        {
          $or: [
            { 'pharmacyStocks.inStock': true },
            { 'vendorStocks.inStock': true }
          ]
        }
      ];
    }

    // Execute the query with aggregation for better scoring
    const relatedProducts = await Product.aggregate([
      { $match: relatedQuery },
      {
        $addFields: {
          relevanceScore: {
            $add: [
              // Category match (highest score: 10)
              { $cond: [{ $eq: ['$category', currentProduct.category] }, 10, 0] },
              
              // Subcategory match (high score: 8)
              { $cond: [{ $eq: ['$subcategory', currentProduct.subcategory] }, 8, 0] },
              
              // Therapeutic class match (high score: 7)
              { $cond: [{ $eq: ['$therapeuticClass', currentProduct.therapeuticClass] }, 7, 0] },
              
              // Active ingredient match (high score: 9)
              { $cond: [{ $eq: ['$activeIngredient', currentProduct.activeIngredient] }, 9, 0] },
              
              // Tags intersection (medium score: 5 per matching tag)
              {
                $multiply: [
                  { $size: { $setIntersection: ['$tags', currentProduct.tags || []] } },
                  5
                ]
              },
              
              // Keywords intersection (medium score: 3 per matching keyword)
              {
                $multiply: [
                  { $size: { $setIntersection: ['$keywords', currentProduct.keywords || []] } },
                  3
                ]
              },
              
              // Manufacturer match (low score: 2)
              { $cond: [{ $eq: ['$manufacturer', currentProduct.manufacturer] }, 2, 0] },
              
              // Product type match (low score: 1)
              { $cond: [{ $eq: ['$productType', currentProduct.productType] }, 1, 0] },
              
              // Popularity bonus
              { $cond: ['$isPopular', 2, 0] },
              
              // Rating bonus (0-5 points based on rating)
              { $multiply: ['$rating', 1] },
              
              // Availability bonus
              {
                $cond: [
                  { $gt: ['$overallAvailabilityPercentage', 50] },
                  3,
                  { $cond: [{ $gt: ['$overallAvailabilityPercentage', 0] }, 1, 0] }
                ]
              }
            ]
          }
        }
      },
      { $sort: { relevanceScore: -1, rating: -1, reviewCount: -1 } },
      { $limit: parseInt(limit) }
    ]);

    // If we don't have enough results, get some backup products from the same category
    if (relatedProducts.length < parseInt(limit)) {
      const remainingSlots = parseInt(limit) - relatedProducts.length;
      const usedIds = relatedProducts.map(p => p._id);
      
      const backupProducts = await Product.find({
        _id: { $nin: [...usedIds, productId] },
        category: currentProduct.category,
        isActive: true
      })
      .sort({ rating: -1, reviewCount: -1, createdAt: -1 })
      .limit(remainingSlots);
      
      relatedProducts.push(...backupProducts);
    }

    // Populate pharmacy and vendor information
    const populatedProducts = await Product.populate(relatedProducts, [
      {
        path: 'pharmacyStocks.pharmacyId',
        select: 'businessName cityId phone'
      },
      {
        path: 'vendorStocks.vendorId', 
        select: 'businessName cityId phone'
      }
    ]);

    res.json({
      success: true,
      data: populatedProducts,
      total: populatedProducts.length,
      basedOn: {
        productId: currentProduct._id,
        productName: currentProduct.name,
        category: currentProduct.category,
        tags: currentProduct.tags,
        activeIngredient: currentProduct.activeIngredient,
        productType: currentProduct.productType
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Add a test route to check if multer is working for products
router.post('/test-upload', authenticateToken, upload.array('images', 5), async (req, res) => {
  console.log('=== PRODUCT TEST UPLOAD ===');
  console.log('req.files:', req.files);
  console.log('req.body:', req.body);
  console.log('Headers:', req.headers);
  
  res.json({
    success: true,
    filesReceived: req.files ? req.files.length : 0,
    files: req.files ? req.files.map(f => ({
      originalname: f.originalname,
      mimetype: f.mimetype,
      size: f.size
    })) : [],
    body: req.body
  });
});
router.get('/meta/forms', async (req, res) => {
  try {
    // Changed from 'form' to 'packSize' which exists in the model
    const forms = await Product.distinct('packSize', { isActive: true });
    
    const validForms = forms
      .filter(form => form && form.trim() !== '')
      .sort();

    res.json(validForms);
  } catch (error) {
    console.error('Error fetching forms:', error);
    res.status(500).json({ 
      message: 'Server error while fetching forms', 
      error: error.message 
    });
  }
});
router.get('/meta/categories', async (req, res) => {
  try {
    const categories = await Product.distinct('category', { isActive: true });
    
    const validCategories = categories
      .filter(cat => cat && cat.trim() !== '')
      .sort();

    res.json(validCategories);
  } catch (error) {
    console.error('Error fetching categories:', error);
    res.status(500).json({ 
      message: 'Server error while fetching categories', 
      error: error.message 
    });
  }
});
module.exports = router;