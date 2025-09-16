const mongoose = require('mongoose');
const { Governorate } = require('./models/Location');
require('dotenv').config();

// Ismailia Governorate data
const ismailiaData = {
  code: "ismailia",
  nameEn: "Ismailia",
  nameAr: "الإسماعيلية",
  coordinates: {
    lat: 30.5965,
    lng: 32.2715
  },
  boundaries: {
    north: 30.8,
    south: 30.4,
    east: 32.5,
    west: 32.0
  },
  area: 1444, // square kilometers
  capitalCity: "Ismailia",
  region: "Canal Zone",
  isEnabled: true,
  population: 1420000,
  cityCount: 8,
  pharmacyCount: 245,
  doctorCount: 89,
  vendorCount: 156,
  averageDeliveryTime: 35,
  serviceRating: 4.2,
  totalOrders: 15890,
  deliveryFeeMultiplier: 1.0,
  taxRate: 0.14,
  currency: "EGP",
  maintenanceMode: false,
  emergencyContactNumber: "+20-64-332-0000",
  description: "Ismailia Governorate, located on the Suez Canal",
  notes: "Strategic location with good transportation infrastructure"
};

async function addIsmailiaGovernorate() {
  try {
    // Connect to MongoDB
    const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/multivendor_pharmacy';
    await mongoose.connect(mongoUri, {
      useNewUrlParser: true,
      useUnifiedTopology: true
    });

    console.log('Connected to MongoDB');

    // Check if governorate already exists
    const existingGovernorate = await Governorate.findOne({ code: 'ismailia' });
    if (existingGovernorate) {
      console.log('Ismailia governorate already exists in database');
      return;
    }

    // Create new governorate
    const governorate = new Governorate(ismailiaData);
    const savedGovernorate = await governorate.save();

    console.log('Ismailia governorate added successfully:', savedGovernorate._id);

  } catch (error) {
    console.error('Error adding Ismailia governorate:', error);
  } finally {
    // Close database connection
    await mongoose.connection.close();
    console.log('Database connection closed');
  }
}

// Run the function
addIsmailiaGovernorate();
