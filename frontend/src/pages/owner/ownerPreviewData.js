// Illustrative UI records only. Never treat these as Neon or Cognito records.
export const PREVIEW_BRANCHES = Object.freeze([
  { id: "nasr", name: "Nasr City" },
  { id: "maadi", name: "Maadi" },
  { id: "new-cairo", name: "New Cairo" }
]);

export const PREVIEW_APPROVALS = Object.freeze([
  {
    id: "PR-208", title: "Household price adjustment", category: "Household",
    type: "Bulk repricing", requester: "Product Manager", submittedAt: "Today · 9:42 AM",
    status: "SUBMITTED", rationale: "Align household prices with the updated supplier costs without reducing category minimum margins.",
    note: "Two sample products are included. The backend must recheck costs, stock receipt and price versions before applying any approved changes.",
    items: [
      { sku: "HOU-005", name: "Detergent 1L", current: "42.00", proposed: "45.00", cost: "22.0000", minMargin: 20 },
      { sku: "HOU-001", name: "Shampoo 500ml", current: "60.00", proposed: "65.00", cost: "32.0000", minMargin: 20 }
    ]
  },
  {
    id: "PR-207", title: "First price for received stock", category: "Household",
    type: "Individual pricing", requester: "Product Manager", submittedAt: "Today · 8:10 AM",
    status: "SUBMITTED", rationale: "Create the first selling price after a confirmed stock receipt and a known moving-average cost.",
    note: "The initial price is only eligible when receipt, positive cost and the minimum margin are verified by the backend.",
    items: [{ sku: "HOU-004", name: "Soap", current: "0.00", proposed: "35.00", cost: "18.0000", minMargin: 20 }]
  },
  {
    id: "PR-206", title: "Beverages margin proposal", category: "Beverages",
    type: "Bulk repricing", requester: "Product Manager", submittedAt: "Yesterday · 3:24 PM",
    status: "SUBMITTED", rationale: "Increase prices for beverage products whose supplier costs have changed.",
    note: "Sample figures only; the actual margin policy and product version will be read from Neon during integration.",
    items: [{ sku: "BEV-014", name: "Cola 330ml", current: "25.00", proposed: "29.00", cost: "17.0000", minMargin: 20 }]
  },
  {
    id: "PR-205", title: "Stationery margin review", category: "Stationery",
    type: "Bulk repricing", requester: "Product Manager", submittedAt: "21 Nov · 12:15 PM",
    status: "APPROVED", rationale: "Previous margin adjustment reviewed by the Owner.",
    note: "This completed record is a demo. No price change was applied.",
    items: [{ sku: "STN-002", name: "Notebook", current: "23.00", proposed: "25.00", cost: "14.0000", minMargin: 20 }]
  },
  {
    id: "PR-204", title: "High-risk discount request", category: "Electronics",
    type: "Individual pricing", requester: "Product Manager", submittedAt: "20 Nov · 4:30 PM",
    status: "REJECTED", rationale: "Requested selling price is below the category minimum margin.",
    note: "Rejected in this sample queue to illustrate the review history.",
    items: [{ sku: "ELC-015", name: "Headphones", current: "185.00", proposed: "115.00", cost: "112.0000", minMargin: 20 }]
  }
]);

export const PREVIEW_STAFF = Object.freeze([
  { id: "U-101", name: "Mariam Hassan", email: "mariam@example.com", role: "OWNER", branchId: null, status: "ACTIVE", lastSeen: "Today" },
  { id: "U-102", name: "Nora Adel", email: "nora@example.com", role: "PRODUCT_MANAGER", branchId: null, status: "ACTIVE", lastSeen: "Today" },
  { id: "U-103", name: "Omar Farouk", email: "omar@example.com", role: "CASHIER", branchId: "nasr", status: "ACTIVE", lastSeen: "Yesterday" },
  { id: "U-104", name: "Salma Ahmed", email: "salma@example.com", role: "CASHIER", branchId: "maadi", status: "ACTIVE", lastSeen: "Yesterday" },
  { id: "U-105", name: "Youssef Ali", email: "youssef@example.com", role: "CASHIER", branchId: "new-cairo", status: "INACTIVE", lastSeen: "12 Nov" },
  { id: "U-106", name: "Rana Samir", email: "rana@example.com", role: "PRODUCT_MANAGER", branchId: null, status: "ACTIVE", lastSeen: "20 Nov" }
]);

export const PREVIEW_BUSINESS_SETTINGS = Object.freeze({
  name: "Team15 Stock", currency: "EGP", timezone: "Africa/Cairo",
  reserveMinutes: 10, salesReturnsPolicy: "Original shop only",
  damagedReturnsPolicy: "Central warehouse inspection",
  pricingApproval: "Owner approval required"
});
