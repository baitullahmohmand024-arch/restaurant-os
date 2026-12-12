# Database Seed Strategy

RestaurantOS separates **production clean-slate onboarding** from **optional sample catalog seeding**.

- When a business signs up through the Onboarding Wizard (`POST /api/organizations`), `seedDemoCatalog` defaults to a toggleable option (`true` for quick evaluation, `false` for clean slate).
- If `seedDemoCatalog: true` is selected, `src/server/seedDemo.ts` marks the organization with `isDemo = true` and populates realistic Pakistani culinary categories, dishes (e.g., Chicken Karahi, Seekh Platter, Saffron Biryani, Cardamom Espresso, Kunafa), unit-measured ingredients, linked recipes, tables, and sample suppliers.
- If `seedDemoCatalog: false` is selected, only the organization, primary branch, owner membership, business settings, and initial perpetual license record are created with zero dummy transactions.
- Demo records can be deleted or replaced at any time from Menu Studio, Smart Stock, and Floor Plan.
