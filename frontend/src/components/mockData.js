export const parts = [
  { partId: '1', partName: 'L Clamp', partNumber: 'LBSB6-2020-C', scalabilityType: 'Not Assigned', vendorId: '' },
  { partId: '2', partName: 'Laser cut parts for Y carriage', partNumber: 'MS-Y-01', scalabilityType: 'Not Assigned', vendorId: '' },
];

export const vendors = [
  {
    vendorId: 'VEN-001',
    companyName: 'ABC Engineering Pvt Ltd',
    cin: 'U29299PN2000PTC015',
    gstNumber: '27AADCA1234B1Z5',
    address: 'Pune, Maharashtra',
    email: 'procurement@abcengineering.com',
    whatsappNumber: '+919876543210',
    services: ['Sheetmetal laser cut', 'CNC work'],
    rating: 4.8,
    leadTime: '7-10 Days',
    capacity: 'Available',
  },
  {
    vendorId: 'VEN-002',
    companyName: 'MechTech Solutions',
    cin: 'U45200MH1998PTC115',
    gstNumber: '27ABZCM3456F2Z9',
    address: 'Mumbai, Maharashtra',
    email: 'orders@mechtechsolutions.in',
    whatsappNumber: '+919812345678',
    services: ['Sheet bending', '3D printing'],
    rating: 3.5,
    leadTime: '3-4 Weeks',
    capacity: 'High Lead Time',
  },
  {
    vendorId: 'VEN-003',
    companyName: 'Precision PCB & Sourcing',
    cin: 'U72900KA2015PTC082',
    gstNumber: '29AAACP1234E1Z3',
    address: 'Bengaluru, Karnataka',
    email: 'quotes@precisionpcb.in',
    whatsappNumber: '+919845012345',
    services: ['PCB Fabrication', 'Gerber SMT Assembly'],
    rating: 4.9,
    leadTime: '5-7 Days',
    capacity: 'Available',
  }
];

export const availableServices = [
  'Sheetmetal laser cut',
  'Sheet bending',
  'CNC work',
  '3D printing'
];
